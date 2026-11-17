package com.skychat.agent.tool;

import org.springframework.stereotype.Component;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Map;

/**
 * 工具：获取当前时间。
 * 演示最简单的无参（可选参）工具调用。
 */
@Component
public class CurrentTimeTool implements Tool {

    private static final DateTimeFormatter FORMATTER =
            DateTimeFormatter.ofPattern("yyyy/MM/dd EEEE HH:mm:ss", Locale.CHINA);

    @Override
    public String name() {
        return "get_current_time";
    }

    @Override
    public String description() {
        return "获取当前服务器时间，包括日期、星期和时分秒。当用户询问时间、日期、今天星期几时使用。";
    }

    @Override
    public Map<String, Object> parameters() {
        return Map.<String, Object>of(
                "type", "object",
                "properties", Map.<String, Object>of(
                        "timezone", Map.<String, Object>of(
                                "type", "string",
                                "description", "时区，如 Asia/Shanghai、America/New_York。默认 Asia/Shanghai"
                        )
                )
        );
    }

    @Override
    public ToolResult execute(Map<String, Object> arguments) {
        long start = System.currentTimeMillis();
        try {
            Object raw = arguments.get("timezone");
            String timezone = raw == null ? "Asia/Shanghai" : String.valueOf(raw).trim();
            if (timezone.isEmpty()) {
                timezone = "Asia/Shanghai";
            }

            ZoneId zone = ZoneId.of(timezone);
            ZonedDateTime now = ZonedDateTime.now(zone);
            String content = "当前时间（" + timezone + "）：" + now.format(FORMATTER);
            return ToolResult.ok(content, System.currentTimeMillis() - start);
        } catch (Exception e) {
            String message = e.getMessage() == null ? "时区格式不正确" : e.getMessage();
            return ToolResult.error(message, System.currentTimeMillis() - start);
        }
    }
}
