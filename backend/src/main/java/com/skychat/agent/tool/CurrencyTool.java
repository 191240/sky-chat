package com.skychat.agent.tool;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.net.URI;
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
 * 工具：实时汇率换算（真实外部 HTTP 服务）。
 * 数据源 open.er-api.com，无需 API Key。
 */
@Component
public class CurrencyTool implements Tool {

    private static final String ENDPOINT = "https://open.er-api.com/v6/latest/%s";
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(6);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(15);

    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;

    public CurrencyTool(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(CONNECT_TIMEOUT)
                .build();
    }

    @Override
    public String name() {
        return "convert_currency";
    }

    @Override
    public String description() {
        return "查询实时汇率并换算货币金额，数据来自真实外部汇率服务。"
                + "当用户询问汇率、货币兑换、某币种值多少钱时调用。货币用三位代码，如 CNY、USD、EUR、JPY。";
    }

    @Override
    public Map<String, Object> parameters() {
        return Map.<String, Object>of(
                "type", "object",
                "properties", Map.<String, Object>of(
                        "amount", Map.<String, Object>of(
                                "type", "number",
                                "description", "要换算的金额，例如 100"
                        ),
                        "from", Map.<String, Object>of(
                                "type", "string",
                                "description", "源货币三位代码，例如 CNY"
                        ),
                        "to", Map.<String, Object>of(
                                "type", "string",
                                "description", "目标货币三位代码，例如 USD"
                        )
                ),
                "required", List.of("amount", "from", "to")
        );
    }

    @Override
    public ToolResult execute(Map<String, Object> arguments) {
        long start = System.currentTimeMillis();
        String from = normalizeCode(arguments.get("from"));
        String to = normalizeCode(arguments.get("to"));
        if (from.isEmpty() || to.isEmpty()) {
            return ToolResult.error("from / to 必须为三位货币代码，例如 CNY、USD",
                    System.currentTimeMillis() - start);
        }
        if (from.equals(to)) {
            return ToolResult.ok("源货币与目标货币相同，金额不变：" + from,
                    System.currentTimeMillis() - start);
        }

        double amount;
        try {
            Object rawAmount = arguments.get("amount");
            if (rawAmount instanceof Number number) {
                amount = number.doubleValue();
            } else {
                amount = Double.parseDouble(String.valueOf(rawAmount).trim());
            }
        } catch (Exception e) {
            return ToolResult.error("amount 必须是数字", System.currentTimeMillis() - start);
        }

        try {
            HttpRequest request = HttpRequest.newBuilder(
                            URI.create(String.format(ENDPOINT, from)))
                    .timeout(REQUEST_TIMEOUT)
                    .header("User-Agent", "Sky-Chat/1.0")
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(
                    request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() != 200) {
                return ToolResult.error("汇率服务返回 HTTP " + response.statusCode(),
                        System.currentTimeMillis() - start);
            }

            JsonNode root = objectMapper.readTree(response.body());
            if (!"success".equals(root.path("result").asText())) {
                return ToolResult.error("汇率服务返回异常：" + root.path("error-type").asText("unknown"),
                        System.currentTimeMillis() - start);
            }

            JsonNode rateNode = root.path("rates").path(to);
            if (rateNode.isMissingNode() || rateNode.isNull()) {
                return ToolResult.error("不支持的货币代码：" + to,
                        System.currentTimeMillis() - start);
            }

            double rate = rateNode.asDouble();
            double converted = amount * rate;

            StringBuilder text = new StringBuilder();
            text.append(String.format(Locale.ROOT, "%.2f %s ≈ %.2f %s", amount, from, converted, to));
            text.append(String.format(Locale.ROOT, "%n汇率：1 %s = %.6f %s", from, rate, to));
            text.append("\n更新时间：").append(root.path("time_last_update_utc").asText("--"));
            text.append("\n数据来源：open.er-api.com（实时查询）");

            return ToolResult.ok(text.toString(), System.currentTimeMillis() - start);
        } catch (HttpTimeoutException e) {
            return ToolResult.error(
                    "汇率服务响应超时（" + REQUEST_TIMEOUT.toSeconds() + " 秒），请稍后重试",
                    System.currentTimeMillis() - start);
        } catch (Exception e) {
            String message = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            return ToolResult.error("汇率查询失败：" + message, System.currentTimeMillis() - start);
        }
    }

    private String normalizeCode(Object value) {
        if (value == null) {
            return "";
        }
        String code = String.valueOf(value).trim().toUpperCase(Locale.ROOT);
        return code.length() == 3 ? code : "";
    }
}
