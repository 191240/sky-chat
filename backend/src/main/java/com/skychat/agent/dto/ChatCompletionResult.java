package com.skychat.agent.dto;

import java.util.List;
import java.util.Map;

/**
 * 非流式 Chat Completion 的解析结果。
 */
public record ChatCompletionResult(
        String content,
        List<ToolCall> toolCalls,
        Usage usage,
        String finishReason
) {
    public boolean hasToolCalls() {
        return toolCalls != null && !toolCalls.isEmpty();
    }

    public record ToolCall(String id, String name, Map<String, Object> arguments) {
    }

    public record Usage(int promptTokens, int completionTokens, int totalTokens) {
    }
}
