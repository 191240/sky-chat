package com.skychat.agent.tool;

import org.springframework.stereotype.Component;

import java.util.Map;

/**
 * 工具：数学计算。
 * 使用自写的递归下降解析器求值，只允许数字、四则运算符、括号和小数点。
 */
@Component
public class CalculatorTool implements Tool {

    private static final String ALLOWED = "[\\d+\\-*/().\\s]+";

    @Override
    public String name() {
        return "calculator";
    }

    @Override
    public String description() {
        return "执行数学计算。当用户需要计算表达式、加减乘除、单位换算等数学问题时使用。支持 + - * / 和括号。";
    }

    @Override
    public Map<String, Object> parameters() {
        return Map.<String, Object>of(
                "type", "object",
                "properties", Map.<String, Object>of(
                        "expression", Map.<String, Object>of(
                                "type", "string",
                                "description", "要计算的数学表达式，例如 \"123 * 45 + 67\" 或 \"(100 - 30) / 2\""
                        )
                ),
                "required", java.util.List.of("expression")
        );
    }

    @Override
    public ToolResult execute(Map<String, Object> arguments) {
        long start = System.currentTimeMillis();
        try {
            Object raw = arguments.get("expression");
            String expr = raw == null ? "" : String.valueOf(raw).trim();
            if (expr.isEmpty()) {
                return ToolResult.error("expression 不能为空", System.currentTimeMillis() - start);
            }
            if (!expr.matches(ALLOWED)) {
                return ToolResult.error("表达式包含非法字符", System.currentTimeMillis() - start);
            }

            double value = Calculator.evaluate(expr);
            if (Double.isNaN(value) || Double.isInfinite(value)) {
                return ToolResult.error("计算结果无效", System.currentTimeMillis() - start);
            }

            return ToolResult.ok(expr + " = " + format(value), System.currentTimeMillis() - start);
        } catch (Exception e) {
            String message = e.getMessage() == null ? "计算失败" : e.getMessage();
            return ToolResult.error(message, System.currentTimeMillis() - start);
        }
    }

    /** 整数结果去掉 ".0"，与前端预期保持一致 */
    private String format(double value) {
        if (Math.abs(value - Math.rint(value)) < 1e-9 && Math.abs(value) < Long.MAX_VALUE) {
            return String.valueOf((long) Math.rint(value));
        }
        return String.valueOf(value);
    }
}
