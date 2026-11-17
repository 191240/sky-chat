package com.skychat.agent.tool;

/**
 * 工具执行结果。
 *
 * @param ok         是否成功
 * @param content    成功时的结果文本（回填给模型）
 * @param error      失败时的错误信息
 * @param durationMs 执行耗时（毫秒）
 */
public record ToolResult(boolean ok, String content, String error, long durationMs) {

    public static ToolResult ok(String content, long durationMs) {
        return new ToolResult(true, content, null, durationMs);
    }

    public static ToolResult error(String error, long durationMs) {
        return new ToolResult(false, null, error, durationMs);
    }
}
