package com.skychat.agent.tool;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 工具：实时天气查询（真实外部 HTTP 服务）。
 * 数据源 wttr.in，无需 API Key，返回 JSON。
 */
@Component
public class WeatherTool implements Tool {

    private static final String ENDPOINT = "https://wttr.in/%s?format=j1";
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(6);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(15);

    private static final Map<String, String> WEATHER_DESC_CN = Map.ofEntries(
            Map.entry("sunny", "晴"),
            Map.entry("clear", "晴"),
            Map.entry("partly cloudy", "多云"),
            Map.entry("cloudy", "多云"),
            Map.entry("overcast", "阴"),
            Map.entry("mist", "薄雾"),
            Map.entry("fog", "雾"),
            Map.entry("haze", "霾"),
            Map.entry("smoky haze", "烟霾"),
            Map.entry("light drizzle", "毛毛雨"),
            Map.entry("patchy rain nearby", "局部有雨"),
            Map.entry("patchy light rain", "零星小雨"),
            Map.entry("light rain", "小雨"),
            Map.entry("moderate rain", "中雨"),
            Map.entry("heavy rain", "大雨"),
            Map.entry("light snow", "小雪"),
            Map.entry("moderate snow", "中雪"),
            Map.entry("heavy snow", "大雪"),
            Map.entry("thundery outbreaks possible", "可能有雷阵雨")
    );

    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;

    public WeatherTool(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(CONNECT_TIMEOUT)
                .build();
    }

    @Override
    public String name() {
        return "get_weather";
    }

    @Override
    public String description() {
        return "查询指定城市的实时天气和今日温度范围，数据来自真实外部天气服务。"
                + "当用户询问天气、气温、下雨、冷热、穿衣或出行建议时调用。";
    }

    @Override
    public Map<String, Object> parameters() {
        return Map.<String, Object>of(
                "type", "object",
                "properties", Map.<String, Object>of(
                        "city", Map.<String, Object>of(
                                "type", "string",
                                "description", "城市名称，中文即可，例如 \"北京\"、\"上海\"、\"南京\""
                        )
                ),
                "required", List.of("city")
        );
    }

    @Override
    public ToolResult execute(Map<String, Object> arguments) {
        long start = System.currentTimeMillis();
        Object rawCity = arguments.get("city");
        String city = rawCity == null ? "" : String.valueOf(rawCity).trim();
        if (city.isEmpty()) {
            return ToolResult.error("city 不能为空", System.currentTimeMillis() - start);
        }

        try {
            String url = String.format(ENDPOINT, URLEncoder.encode(city, StandardCharsets.UTF_8));
            HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                    .timeout(REQUEST_TIMEOUT)
                    .header("User-Agent", "Sky-Chat/1.0")
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(
                    request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));

            if (response.statusCode() != 200) {
                return ToolResult.error(
                        "天气服务返回 HTTP " + response.statusCode() + "，请稍后重试",
                        System.currentTimeMillis() - start);
            }

            JsonNode root = objectMapper.readTree(response.body());
            JsonNode conditions = root.path("current_condition");
            if (!conditions.isArray() || conditions.isEmpty()) {
                return ToolResult.error(
                        "未查询到「" + city + "」的天气数据，请确认城市名称",
                        System.currentTimeMillis() - start);
            }

            JsonNode now = conditions.path(0);
            String area = resolveArea(root);
            JsonNode today = root.path("weather").path(0);

            StringBuilder text = new StringBuilder();
            text.append("城市：").append(city);
            if (!area.isBlank() && !area.equalsIgnoreCase(city)) {
                text.append("（").append(area).append("）");
            }
            text.append("\n当前气温：").append(now.path("temp_C").asText("--"))
                    .append("°C，体感 ").append(now.path("FeelsLikeC").asText("--")).append("°C");
            text.append("\n天气：").append(toChinese(now.path("weatherDesc").path(0).path("value").asText("")));
            text.append("\n湿度：").append(now.path("humidity").asText("--"))
                    .append("%，风速 ").append(now.path("windspeedKmph").asText("--"))
                    .append(" km/h ").append(now.path("winddir16Point").asText(""));
            text.append("\n今日温度：最高 ").append(today.path("maxtempC").asText("--"))
                    .append("°C / 最低 ").append(today.path("mintempC").asText("--")).append("°C");
            text.append("\n观测时间：").append(now.path("observation_time").asText("--"));
            text.append("\n数据来源：wttr.in（实时查询）");

            return ToolResult.ok(text.toString(), System.currentTimeMillis() - start);
        } catch (HttpTimeoutException e) {
            return ToolResult.error(
                    "天气服务响应超时（" + REQUEST_TIMEOUT.toSeconds() + " 秒），请稍后重试",
                    System.currentTimeMillis() - start);
        } catch (Exception e) {
            String message = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            return ToolResult.error(
                    "天气查询失败：" + message,
                    System.currentTimeMillis() - start);
        }
    }

    private String resolveArea(JsonNode root) {
        JsonNode areaNode = root.path("nearest_area").path(0);
        JsonNode nameNode = areaNode.path("areaName").path(0).path("value");
        String area = nameNode.asText("");
        String country = areaNode.path("country").path(0).path("value").asText("");
        if (area.isBlank()) {
            return "";
        }
        return country.isBlank() ? area : area + ", " + country;
    }

    private String toChinese(String description) {
        if (description == null || description.isBlank()) {
            return "未知";
        }
        String key = description.trim().toLowerCase(Locale.ROOT);
        String translated = WEATHER_DESC_CN.get(key);
        return translated == null ? description : translated + "（" + description + "）";
    }
}
