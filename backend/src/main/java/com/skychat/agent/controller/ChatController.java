package com.skychat.agent.controller;

import com.skychat.agent.config.LlmProperties;
import com.skychat.agent.config.TraceIdFilter;
import com.skychat.agent.dto.ChatRequest;
import com.skychat.agent.dto.ConversationView;
import com.skychat.agent.dto.MessageView;
import com.skychat.agent.dto.RenameConversationRequest;
import com.skychat.agent.service.AgentChatService;
import com.skychat.agent.service.ConversationService;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/chat")
public class ChatController {

    private final AgentChatService agentChatService;
    private final ConversationService conversationService;
    private final LlmProperties llmProperties;

    public ChatController(
            AgentChatService agentChatService,
            ConversationService conversationService,
            LlmProperties llmProperties) {
        this.agentChatService = agentChatService;
        this.conversationService = conversationService;
        this.llmProperties = llmProperties;
    }

    /**
     * SSE 流式对话入口。
     * 响应事件：tool_start / tool_end / content / done / error
     * 每个事件带 traceId，用于串联「提问 → 决策 → 工具调用 → 回复」。
     */
    @PostMapping
    public ResponseEntity<SseEmitter> chat(
            @RequestBody ChatRequest request, HttpServletRequest httpRequest) {
        // 重新生成复用最后一条提问，请求体里本来就没有 prompt
        if (!request.regenerate()
                && (request.prompt() == null || request.prompt().isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "prompt is required");
        }

        String traceId = MDC.get(TraceIdFilter.MDC_KEY);
        if (traceId == null || traceId.isBlank()) {
            traceId = httpRequest.getHeader(TraceIdFilter.HEADER);
        }
        if (traceId == null || traceId.isBlank()) {
            traceId = TraceIdFilter.newTraceId();
        }

        SseEmitter emitter = agentChatService.chat(request, traceId);
        // traceId 已由 TraceIdFilter 写入响应头，这里不再重复设置（重复会让浏览器读到 "a, a"）
        return ResponseEntity.ok()
                .header("X-Chat-Mode", llmProperties.isEnabled() ? "llm" : "mock")
                .header("Cache-Control", "no-cache, no-transform")
                .contentType(MediaType.TEXT_EVENT_STREAM)
                .body(emitter);
    }

    /**
     * 停止生成：客户端显式打取消标记，后端在下个检查点退出，不再继续拉模型。
     * 优先用 traceId 精确定位；前端停止时通常只有 conversationId，也支持按会话取消。
     */
    @PostMapping("/stop")
    public ResponseEntity<Void> stop(
            @RequestParam(name = "traceId", required = false) String traceId,
            @RequestParam(name = "conversationId", required = false) String conversationId) {
        agentChatService.stop(traceId, conversationId);
        return ResponseEntity.noContent().build();
    }

    /**
     * 当前运行模式：llm（已配置 API Key）或 mock。
     */
    @GetMapping("/mode")
    public Map<String, String> mode() {
        return Map.of("mode", llmProperties.isEnabled() ? "llm" : "mock");
    }

    /**
     * 会话列表：按最后活跃时间倒序，标题取每个会话的第一条用户提问。
     */
    @GetMapping("/conversations")
    public List<ConversationView> conversations(
            @RequestParam(name = "limit", defaultValue = "30") int limit) {
        return conversationService.listConversations(limit);
    }

    /**
     * 某个会话的全部历史消息，前端切换会话时回放。
     */
    @GetMapping("/conversations/{conversationId}/messages")
    public List<MessageView> conversationMessages(@PathVariable String conversationId) {
        return conversationService.listMessages(conversationId);
    }

    /**
     * 重命名会话，请求体 {"title": "新标题"}。
     * 标题会写进该会话的消息行，列表接口优先读它。
     */
    @PatchMapping("/conversations/{conversationId}")
    public ResponseEntity<Void> renameConversation(
            @PathVariable String conversationId,
            @RequestBody RenameConversationRequest request) {
        conversationService.rename(conversationId, request.title());
        return ResponseEntity.noContent().build();
    }

    /**
     * 删除会话及其全部消息。
     */
    @DeleteMapping("/conversations/{conversationId}")
    public ResponseEntity<Void> deleteConversation(@PathVariable String conversationId) {
        conversationService.delete(conversationId);
        return ResponseEntity.noContent().build();
    }
}
