package com.skychat.agent.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

/**
 * 发给大模型的一条消息，兼容 OpenAI / DeepSeek 的消息格式。
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ChatMessageDto(
        String role,
        String content,
        @JsonProperty("tool_calls") List<ToolCallDto> toolCalls,
        @JsonProperty("tool_call_id") String toolCallId
) {

    public static ChatMessageDto system(String content) {
        return new ChatMessageDto("system", content, null, null);
    }

    public static ChatMessageDto user(String content) {
        return new ChatMessageDto("user", content, null, null);
    }

    public static ChatMessageDto assistant(String content) {
        return new ChatMessageDto("assistant", content, null, null);
    }

    public static ChatMessageDto assistantWithTools(String content, List<ToolCallDto> toolCalls) {
        return new ChatMessageDto("assistant", content, toolCalls, null);
    }

    public static ChatMessageDto tool(String toolCallId, String content) {
        return new ChatMessageDto("tool", content, null, toolCallId);
    }
}
