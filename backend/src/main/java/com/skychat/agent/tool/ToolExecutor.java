package com.skychat.agent.tool;

import org.springframework.stereotype.Component;

import java.util.Map;

/**
 * 工具执行器：统一入口，负责查找工具、执行并计时。
 */
@Component
public class ToolExecutor {

    private final ToolRegistry registry;

    public ToolExecutor(ToolRegistry registry) {
        this.registry = registry;
    }

    public ToolResult execute(String name, Map<String, Object> arguments) {
        long start = System.currentTimeMillis();
        Tool tool = registry.find(name).orElse(null);
        if (tool == null) {
            return new ToolResult(false, null, "工具 \"" + name + "\" 不存在", 0);
        }

        try {
            ToolResult result = tool.execute(arguments == null ? Map.of() : arguments);
            return new ToolResult(
                    result.ok(),
                    result.content(),
                    result.error(),
                    System.currentTimeMillis() - start
            );
        } catch (Exception e) {
            String message = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            return new ToolResult(false, null, message, System.currentTimeMillis() - start);
        }
    }
}
