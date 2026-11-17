package com.skychat.agent.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.skychat.agent.config.LlmProperties;
import com.skychat.agent.config.TraceIdFilter;
import com.skychat.agent.dto.ChatCompletionResult;
import com.skychat.agent.dto.ChatCompletionResult.ToolCall;
import com.skychat.agent.dto.ChatMessageDto;
import com.skychat.agent.dto.ChatRequest;
import com.skychat.agent.dto.ToolCallDto;
import com.skychat.agent.dto.ToolDef;
import com.skychat.agent.entity.ChatMessageEntity;
import com.skychat.agent.repository.ChatMessageRepository;
import com.skychat.agent.tool.ToolExecutor;
import com.skychat.agent.tool.ToolRegistry;
import com.skychat.agent.tool.ToolResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.MediaType;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Agent 决策循环 + SSE 推送。
 *
 * 流程：想（模型决策）→ 判（是否调工具）→ 查（执行工具）→ 记（结果回填）
 *      → 再想（下一轮决策）→ 念（流式输出最终回答）
 */
@Service
public class AgentChatService {

    private static final Logger log = LoggerFactory.getLogger(AgentChatService.class);
    private static final int MAX_TOOL_ROUNDS = 5;
    /** 拼进上下文的历史消息上限，避免长会话把 token 撑爆 */
    private static final int MAX_HISTORY_MESSAGES = 20;

    private static final String SYSTEM_PROMPT =
            "你是 Sky-Chat Agent，一个可调用工具的 AI 助手。简洁友好地用中文回答。"
                    + "当用户问题需要实时信息、计算或外部知识时，主动调用对应工具。"
                    + "调用工具后根据返回结果给出最终回答。";

    private final LlmProperties llmProperties;
    private final LlmClient llmClient;
    private final MockAgent mockAgent;
    private final ToolExecutor toolExecutor;
    private final ToolRegistry toolRegistry;
    private final ChatMessageRepository messageRepository;
    private final ThreadPoolTaskExecutor agentExecutor;
    private final ObjectMapper objectMapper;
    private final ConversationService conversationService;

    public AgentChatService(
            LlmProperties llmProperties,
            LlmClient llmClient,
            MockAgent mockAgent,
            ToolExecutor toolExecutor,
            ToolRegistry toolRegistry,
            ChatMessageRepository messageRepository,
            @Qualifier("agentExecutor") ThreadPoolTaskExecutor agentExecutor,
            ObjectMapper objectMapper,
            ConversationService conversationService) {
        this.llmProperties = llmProperties;
        this.llmClient = llmClient;
        this.mockAgent = mockAgent;
        this.toolExecutor = toolExecutor;
        this.toolRegistry = toolRegistry;
        this.messageRepository = messageRepository;
        this.agentExecutor = agentExecutor;
        this.objectMapper = objectMapper;
        this.conversationService = conversationService;
    }

    /** 正在执行的对话，供前端「停止生成」打取消标记 */
    private static final Map<String, RunningTask> RUNNING = new ConcurrentHashMap<>();

    /** 一次正在执行的对话：属于哪个会话、能否被取消 */
    private record RunningTask(String conversationId, AtomicBoolean cancelled) {}

    /**
     * 前端点「停止生成」时调用。优先按 traceId 精确取消；
     * 停止发生时 done 事件还没到，前端通常只拿得到 conversationId，
     * 所以也支持按会话取消。
     */
    public void stop(String traceId, String conversationId) {
        boolean hit = false;
        if (traceId != null && !traceId.isBlank()) {
            RunningTask task = RUNNING.get(traceId);
            if (task != null) {
                task.cancelled().set(true);
                hit = true;
            }
        }
        if (!hit && conversationId != null && !conversationId.isBlank()) {
            for (RunningTask task : RUNNING.values()) {
                if (conversationId.equals(task.conversationId())) {
                    task.cancelled().set(true);
                    hit = true;
                }
            }
        }
        if (hit) {
            log.info("agent stop requested traceId={} conversation={}", traceId, conversationId);
        } else {
            log.info("agent stop ignored (no running task) traceId={} conversation={}", traceId, conversationId);
        }
    }

    public SseEmitter chat(ChatRequest request, String traceId) {
        // 0L 表示连接不设超时
        SseEmitter emitter = new SseEmitter(0L);
        // 用户点「停止生成」时前端 abort，SSE 连接结束，这里拿到取消信号
        AtomicBoolean cancelled = new AtomicBoolean(false);
        emitter.onCompletion(() -> cancelled.set(true));
        emitter.onError(e -> cancelled.set(true));
        emitter.onTimeout(() -> cancelled.set(true));
        String convId = (request.conversationId() == null || request.conversationId().isBlank())
                ? "default"
                : request.conversationId();
        RUNNING.put(traceId, new RunningTask(convId, cancelled));

        // 心跳：客户端断开后，只有下一次写才会暴露断连。
        // 每 5 秒写一个 SSE 注释行，既保活，又能让 cancelled 及时置位，
        // 避免「用户已经点了停止，后端还在从模型拉 token」。
        ScheduledExecutorService heartbeat = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread thread = new Thread(r, "sse-heartbeat");
            thread.setDaemon(true);
            return thread;
        });
        ScheduledFuture<?> heartbeatTask = heartbeat.scheduleAtFixedRate(() -> {
            if (cancelled.get()) {
                return;
            }
            try {
                emitter.send(SseEmitter.event().comment("ping"));
            } catch (Exception e) {
                cancelled.set(true);
            }
        }, 5, 5, TimeUnit.SECONDS);

        // MDC 基于 ThreadLocal，线程池中的任务不会自动继承，必须在任务入口手动注入
        agentExecutor.execute(() -> {
            MDC.put(TraceIdFilter.MDC_KEY, traceId);
            try {
                runAgent(request, emitter, traceId, cancelled);
            } finally {
                MDC.remove(TraceIdFilter.MDC_KEY);
                RUNNING.remove(traceId);
                heartbeatTask.cancel(false);
                heartbeat.shutdown();
            }
        });
        return emitter;
    }

    private void runAgent(
            ChatRequest request, SseEmitter emitter, String traceId, AtomicBoolean cancelled) {
        String conversationId = (request.conversationId() == null || request.conversationId().isBlank())
                ? "default"
                : request.conversationId();
        String mode = llmProperties.isEnabled() ? "llm" : "mock";

        List<ToolCallInfo> toolCalls = new ArrayList<>();
        int totalPromptTokens = 0;
        int totalCompletionTokens = 0;
        StringBuilder answer = new StringBuilder();
        boolean assistantSaved = false;
        String prompt;
        List<ChatMessageEntity> history;

        try {
            log.info("agent start mode={} conversation={} regenerate={}",
                    mode, conversationId, request.regenerate());

            if (request.regenerate()) {
                // 重新生成：删掉最后一条回答，复用最后一条提问，不再新增 user 消息
                List<ChatMessageEntity> all = new ArrayList<>(
                        messageRepository.findByConversationIdOrderByCreatedAtAsc(conversationId));
                while (!all.isEmpty() && "assistant".equals(all.get(all.size() - 1).getRole())) {
                    ChatMessageEntity last = all.remove(all.size() - 1);
                    messageRepository.deleteById(last.getId());
                }
                if (all.isEmpty() || !"user".equals(all.get(all.size() - 1).getRole())) {
                    throw new IllegalStateException("没有可以重新生成的提问");
                }
                prompt = all.remove(all.size() - 1).getContent();
                history = all;
            } else {
                prompt = request.prompt();
                // 先读历史、再落库，避免本次提问在上下文里出现两次。
                // 历史只重放 user / assistant 的文本，不重放旧的 tool_calls，
                // 防止上一轮的 tool_call_id 混进新请求让模型行为异常。
                history = llmProperties.isEnabled()
                        ? messageRepository.findByConversationIdOrderByCreatedAtAsc(conversationId)
                        : List.of();
                // 会话的第一条提问顺便落一个默认标题，之后用户改名会覆盖它
                int existingCount = (int) messageRepository.countByConversationId(conversationId);
                String title = existingCount == 0 ? ConversationService.defaultTitle(prompt) : null;
                messageRepository.save(new ChatMessageEntity(conversationId, "user", prompt, title));
            }

            if (llmProperties.isEnabled()) {
                int from = Math.max(0, history.size() - MAX_HISTORY_MESSAGES);
                List<ChatMessageDto> messages = new ArrayList<>();
                messages.add(ChatMessageDto.system(SYSTEM_PROMPT));
                for (int i = from; i < history.size(); i++) {
                    ChatMessageEntity item = history.get(i);
                    if ("user".equals(item.getRole())) {
                        messages.add(ChatMessageDto.user(item.getContent()));
                    } else if ("assistant".equals(item.getRole())) {
                        messages.add(ChatMessageDto.assistant(item.getContent()));
                    }
                }
                messages.add(ChatMessageDto.user(prompt));
                List<ToolDef> toolDefs = toolRegistry.definitions();

                for (int round = 0; round < MAX_TOOL_ROUNDS; round++) {
                    // 每轮决策前先看客户端是否还连着，断了就不再烧 token
                    if (cancelled.get()) {
                        log.info("agent cancelled before round={}", round + 1);
                        break;
                    }
                    // 1. 模型决策
                    log.info("agent decision round={}", round + 1);
                    ChatCompletionResult decision = llmClient.createChatCompletion(messages, toolDefs);
                    if (decision.usage() != null) {
                        totalPromptTokens += decision.usage().promptTokens();
                        totalCompletionTokens += decision.usage().completionTokens();
                    }

                    // 2. 模型要求调用工具
                    if (decision.hasToolCalls()) {
                        List<ToolCallDto> dtoCalls = new ArrayList<>();
                        for (ToolCall call : decision.toolCalls()) {
                            dtoCalls.add(ToolCallDto.of(
                                    call.id(), call.name(), writeJson(call.arguments())));
                        }
                        messages.add(ChatMessageDto.assistantWithTools(decision.content(), dtoCalls));

                        // 3. 逐个执行工具并回填结果
                        for (ToolCall call : decision.toolCalls()) {
                            if (cancelled.get()) {
                                break;
                            }
                            sendToolStart(emitter, call.name(), call.arguments(), traceId);
                            log.info("tool start name={} args={}", call.name(), call.arguments());

                            ToolResult result = toolExecutor.execute(call.name(), call.arguments());
                            ToolCallInfo info = new ToolCallInfo(
                                    call.name(),
                                    result.ok(),
                                    result.durationMs(),
                                    result.ok() ? result.content() : result.error()
                            );
                            toolCalls.add(info);

                            log.info("tool end name={} ok={} cost={}ms",
                                    call.name(), result.ok(), result.durationMs());
                            if (!cancelled.get()) {
                                sendToolEnd(emitter, call.name(), result, traceId);
                            }
                            messages.add(ChatMessageDto.tool(
                                    call.id(),
                                    result.ok() ? nullSafe(result.content()) : "Error: " + result.error()
                            ));
                        }
                        if (cancelled.get()) {
                            break;
                        }
                        continue;
                    }

                    // 4. 模型返回最终文本 → 流式输出
                    if (decision.content() != null && !decision.content().isBlank()) {
                        llmClient.streamChatCompletion(messages, delta -> {
                            answer.append(delta);
                            if (!cancelled.get()) {
                                send(emitter, contentEvent(delta));
                            }
                        }, cancelled::get);
                        break;
                    }

                    // 既没有工具调用也没有文本，直接结束
                    break;
                }
            } else {
                // ===== Mock 模式 =====
                List<ToolCall> mockCalls = mockAgent.decideToolCalls(prompt);
                List<MockAgent.MockToolResult> mockResults = new ArrayList<>();

                for (ToolCall call : mockCalls) {
                    if (cancelled.get()) {
                        break;
                    }
                    sendToolStart(emitter, call.name(), call.arguments(), traceId);
                    log.info("tool start name={} args={} (mock)", call.name(), call.arguments());

                    ToolResult result = toolExecutor.execute(call.name(), call.arguments());
                    ToolCallInfo info = new ToolCallInfo(
                            call.name(),
                            result.ok(),
                            result.durationMs(),
                            result.ok() ? result.content() : result.error()
                    );
                    toolCalls.add(info);
                    mockResults.add(new MockAgent.MockToolResult(
                            call.name(), result.ok(), result.content(), result.error()));

                    log.info("tool end name={} ok={} cost={}ms (mock)",
                            call.name(), result.ok(), result.durationMs());
                    if (!cancelled.get()) {
                        sendToolEnd(emitter, call.name(), result, traceId);
                    }
                }

                if (!cancelled.get()) {
                    String mockText = mockAgent.buildResponse(prompt, mockResults);
                    mockAgent.streamText(mockText, chunk -> {
                        answer.append(chunk);
                        if (!cancelled.get()) {
                            send(emitter, contentEvent(chunk));
                        }
                    });
                }
            }

            // 中断时也把已生成的部分落库，和 DeepSeek 的「停止后保留已输出内容」一致
            if (answer.length() > 0) {
                messageRepository.save(
                        new ChatMessageEntity(conversationId, "assistant", answer.toString()));
                assistantSaved = true;
            }

            if (cancelled.get()) {
                log.info("agent stopped by client tools={} answerChars={}",
                        toolCalls.size(), answer.length());
                safeComplete(emitter);
                return;
            }

            log.info("agent done tools={} promptTokens={} completionTokens={}",
                    toolCalls.size(), totalPromptTokens, totalCompletionTokens);
            sendDone(emitter, mode, toolCalls, totalPromptTokens, totalCompletionTokens, traceId, false);
            safeComplete(emitter);
        } catch (Exception e) {
            // 连接断开导致的异常不再写错误事件；已生成的内容依然保留
            if (!assistantSaved && answer.length() > 0) {
                try {
                    messageRepository.save(
                            new ChatMessageEntity(conversationId, "assistant", answer.toString()));
                } catch (Exception ignored) {
                    // 落库失败不影响连接收尾
                }
            }

            if (cancelled.get() || isClientGone(e)) {
                log.info("agent aborted: {}", e.getMessage());
                safeComplete(emitter);
                return;
            }

            log.error("agent failed", e);
            try {
                Map<String, Object> error = new LinkedHashMap<>();
                error.put("type", "error");
                error.put("traceId", traceId);
                error.put("error", e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
                send(emitter, error);
            } catch (Exception ignored) {
                // 客户端已断开，无需再推送
            }
            safeComplete(emitter);
        }
    }

    /** 连接被前端 abort / 关闭时，写事件会失败，这类异常不需要再回错误 */
    private boolean isClientGone(Exception e) {
        return e instanceof IllegalStateException
                && e.getMessage() != null
                && e.getMessage().contains("SSE");
    }

    private void safeComplete(SseEmitter emitter) {
        try {
            emitter.complete();
        } catch (Exception ignored) {
            // 已经完成或已断开的连接再 complete 会抛异常，忽略即可
        }
    }

    private void sendToolStart(
            SseEmitter emitter, String toolName, Map<String, Object> args, String traceId) {
        Map<String, Object> event = new LinkedHashMap<>();
        event.put("type", "tool_start");
        event.put("traceId", traceId);
        event.put("toolName", toolName);
        event.put("args", args == null ? Map.of() : args);
        send(emitter, event);
    }

    private void sendToolEnd(
            SseEmitter emitter, String toolName, ToolResult result, String traceId) {
        Map<String, Object> event = new LinkedHashMap<>();
        event.put("type", "tool_end");
        event.put("traceId", traceId);
        event.put("toolName", toolName);
        event.put("ok", result.ok());
        event.put("durationMs", result.durationMs());
        event.put("output", result.ok() ? nullSafe(result.content()) : nullSafe(result.error()));
        send(emitter, event);
    }

    private Map<String, Object> contentEvent(String chunk) {
        Map<String, Object> event = new LinkedHashMap<>();
        event.put("type", "content");
        event.put("content", chunk);
        return event;
    }

    private void sendDone(
            SseEmitter emitter,
            String mode,
            List<ToolCallInfo> toolCalls,
            int promptTokens,
            int completionTokens,
            String traceId,
            boolean cancelled) {
        Map<String, Object> event = new LinkedHashMap<>();
        event.put("type", "done");
        event.put("traceId", traceId);
        event.put("mode", mode);
        event.put("cancelled", cancelled);

        List<Map<String, Object>> summary = new ArrayList<>();
        for (ToolCallInfo info : toolCalls) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("name", info.name());
            item.put("ok", info.ok());
            item.put("durationMs", info.durationMs());
            summary.add(item);
        }
        event.put("toolCalls", summary);

        if (promptTokens > 0 || completionTokens > 0) {
            Map<String, Object> usage = new LinkedHashMap<>();
            usage.put("promptTokens", promptTokens);
            usage.put("completionTokens", completionTokens);
            usage.put("totalTokens", promptTokens + completionTokens);
            event.put("usage", usage);
        }

        send(emitter, event);
    }

    private void send(SseEmitter emitter, Map<String, Object> payload) {
        try {
            emitter.send(SseEmitter.event().data(payload, MediaType.APPLICATION_JSON));
        } catch (IOException e) {
            throw new IllegalStateException("SSE 连接已关闭", e);
        }
    }

    private String writeJson(Map<String, Object> value) {
        try {
            return objectMapper.writeValueAsString(value == null ? Map.of() : value);
        } catch (Exception e) {
            return "{}";
        }
    }

    private String nullSafe(String value) {
        return value == null ? "" : value;
    }

    private record ToolCallInfo(String name, boolean ok, long durationMs, String output) {
    }
}
