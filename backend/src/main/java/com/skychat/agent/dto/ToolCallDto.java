package com.skychat.agent.dto;

/**
 * 回填到 assistant 消息里的工具调用请求。
 */
public record ToolCallDto(String id, String type, Function function) {

    public record Function(String name, String arguments) {
    }

    public static ToolCallDto of(String id, String name, String argumentsJson) {
        return new ToolCallDto(id, "function", new Function(name, argumentsJson));
    }
}
