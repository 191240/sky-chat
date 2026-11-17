package com.skychat.agent.dto;

import java.util.Map;

/**
 * 发给大模型的工具定义（OpenAI function calling / MCP 兼容格式）。
 */
public record ToolDef(String type, FunctionDef function) {

    public record FunctionDef(String name, String description, Map<String, Object> parameters) {
    }

    public static ToolDef of(String name, String description, Map<String, Object> parameters) {
        return new ToolDef("function", new FunctionDef(name, description, parameters));
    }
}
