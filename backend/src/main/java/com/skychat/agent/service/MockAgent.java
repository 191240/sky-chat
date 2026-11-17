package com.skychat.agent.service;

import com.skychat.agent.dto.ChatCompletionResult.ToolCall;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Mock 模式：不配置 LLM_API_KEY 时，用规则模拟 Agent 的决策与回复。
 * 保证项目在没有任何外部依赖的情况下也能演示完整工具调用链路。
 */
@Component
public class MockAgent {

    private static final Pattern EXPRESSION_PATTERN = Pattern.compile("[\\d+\\-*/().\\s]+");
    private static final Pattern MATH_PATTERN = Pattern.compile(".*\\d\\s*[+\\-*/]\\s*\\d.*");

    public record MockToolResult(String name, boolean ok, String output, String error) {
    }

    /**
     * 规则版工具决策：检测关键词，模拟模型决定调用哪些工具。
     */
    public List<ToolCall> decideToolCalls(String prompt) {
        String lower = prompt.toLowerCase();
        List<ToolCall> calls = new ArrayList<>();

        if (containsAny(lower, "时间", "几点", "星期", "日期")) {
            calls.add(new ToolCall("mock_call_1", "get_current_time", Map.of()));
        }

        if (containsAny(prompt, "+", "-", "*", "/", "(") || prompt.matches(".*\\d.*")) {
            boolean intent = containsAny(lower, "计算", "等于", "多少") || MATH_PATTERN.matcher(prompt).matches();
            if (intent) {
                Matcher matcher = EXPRESSION_PATTERN.matcher(prompt);
                if (matcher.find()) {
                    String expression = matcher.group().trim();
                    if (!expression.isEmpty() && expression.matches(".*\\d.*")) {
                        calls.add(new ToolCall("mock_call_2", "calculator", Map.of("expression", expression)));
                    }
                }
            }
        }

        if (containsAny(lower, "什么是", "解释", "概念", "sse", "ttfb", "mcp", "spring", "jpa")) {
            String keyword = prompt
                    .replaceAll("什么是|解释|介绍|概念|一下|请问|，|。|\\?|？", "")
                    .trim();
            if (keyword.length() > 20) {
                keyword = keyword.substring(0, 20);
            }
            calls.add(new ToolCall("mock_call_3", "search_knowledge",
                    Map.of("query", keyword.isEmpty() ? "sse" : keyword)));
        }

        return calls;
    }

    /**
     * 基于工具结果生成 Mock 最终回复；没有工具调用时回退到默认回复。
     */
    public String buildResponse(String prompt, List<MockToolResult> results) {
        List<MockToolResult> success = results.stream()
                .filter(r -> r.ok() && r.output() != null)
                .toList();
        List<MockToolResult> failed = results.stream()
                .filter(r -> !r.ok())
                .toList();

        if (success.isEmpty() && failed.isEmpty()) {
            return defaultResponse(prompt);
        }

        List<String> parts = new ArrayList<>();
        for (MockToolResult result : success) {
            switch (result.name()) {
                case "get_current_time" -> parts.add(result.output());
                case "calculator" -> parts.add("计算结果：" + result.output());
                case "search_knowledge" -> parts.add(result.output());
                default -> parts.add("【" + result.name() + "】" + result.output());
            }
        }
        for (MockToolResult result : failed) {
            parts.add("工具「" + result.name() + "」调用失败："
                    + (result.error() == null ? "未知错误" : result.error()));
        }
        parts.add("（当前为 Mock 模式，配置 LLM_API_KEY 后可接入真实大模型获得更自然的回复）");
        return String.join("\n\n", parts);
    }

    /**
     * 逐字模拟流式输出。
     */
    public void streamText(String text, Consumer<String> onChar) {
        for (char c : text.toCharArray()) {
            onChar.accept(String.valueOf(c));
            try {
                Thread.sleep(20 + ThreadLocalRandom.current().nextInt(40));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return;
            }
        }
    }

    public String defaultResponse(String prompt) {
        String lower = prompt.toLowerCase();
        if (containsAny(lower, "ttfb", "sse", "流式")) {
            return "SSE（Server-Sent Events）是一种基于 HTTP 的服务器推送技术，"
                    + "服务端用 text/event-stream 响应头持续向客户端推送数据帧，"
                    + "前端用 fetch 读取流并按 data: 前缀解析，适合逐字输出的大模型对话场景。";
        }
        String shortPrompt = prompt.length() > 40 ? prompt.substring(0, 40) : prompt;
        return "我是 Sky-Chat Agent，可以调用工具帮你解决问题。"
                + "试试问我\"现在几点\"、\"计算 123*45\" 或\"什么是 SSE\"。\n\n"
                + "（关于「" + shortPrompt + "」— 当前为 Mock 模式，配置 LLM_API_KEY 后可接入真实大模型）";
    }

    private boolean containsAny(String text, String... keywords) {
        for (String keyword : keywords) {
            if (text.contains(keyword)) {
                return true;
            }
        }
        return false;
    }
}
