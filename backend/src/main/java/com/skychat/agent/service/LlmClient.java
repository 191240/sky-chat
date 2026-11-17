package com.skychat.agent.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.skychat.agent.config.LlmProperties;
import com.skychat.agent.dto.ChatCompletionResult;
import com.skychat.agent.dto.ChatCompletionResult.ToolCall;
import com.skychat.agent.dto.ChatCompletionResult.Usage;
import com.skychat.agent.dto.ChatMessageDto;
import com.skychat.agent.dto.ToolDef;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.stream.Stream;

/**
 * DeepSeek / OpenAI 兼容 API 客户端。
 * 非流式用于 Agent 决策（判断是否调用工具），流式用于最终回答。
 */
@Component
public class LlmClient {

    private final LlmProperties properties;
    private final ObjectMapper objectMapper;
    private final RestClient restClient;
    private final HttpClient httpClient;

    public LlmClient(LlmProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.restClient = RestClient.builder()
                .baseUrl(properties.getBaseUrl())
                .build();
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    /**
     * 非流式 Chat Completion，支持 tools 参数。
     */
    public ChatCompletionResult createChatCompletion(List<ChatMessageDto> messages, List<ToolDef> tools) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", properties.getModel());
        body.put("stream", false);
        body.put("messages", messages);
        if (tools != null && !tools.isEmpty()) {
            body.put("tools", tools);
            body.put("tool_choice", "auto");
        }

        String response;
        try {
            response = restClient.post()
                    .uri("/chat/completions")
                    .header("Authorization", "Bearer " + properties.getApiKey())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(String.class);
        } catch (RestClientResponseException e) {
            throw new IllegalStateException(
                    "LLM API " + e.getStatusCode().value() + ": " + truncate(e.getResponseBodyAsString()), e);
        } catch (Exception e) {
            throw new IllegalStateException("LLM API 调用失败: " + e.getMessage(), e);
        }

        return parseCompletion(response);
    }

    /**
     * 流式 Chat Completion，每收到一段文本就回调 onDelta，返回完整回答。
     */
    public String streamChatCompletion(List<ChatMessageDto> messages, Consumer<String> onDelta) {
        return streamChatCompletion(messages, onDelta, () -> false);
    }

    /**
     * 可中断版本：cancelled 返回 true 时停止读取，已生成的内容由调用方决定是否保留。
     * 用户点「停止生成」后，SSE 连接断开，cancelled 被置位，这里会直接跳出读取循环，
     * 避免前端已经停了、后端还在从模型那边拉 token。
     */
    public String streamChatCompletion(
            List<ChatMessageDto> messages,
            Consumer<String> onDelta,
            BooleanSupplier cancelled) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", properties.getModel());
        body.put("stream", true);
        body.put("messages", messages);

        String requestBody;
        try {
            requestBody = objectMapper.writeValueAsString(body);
        } catch (Exception e) {
            throw new IllegalStateException("序列化 LLM 请求失败", e);
        }

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(properties.getBaseUrl() + "/chat/completions"))
                .timeout(Duration.ofSeconds(120))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + properties.getApiKey())
                .POST(HttpRequest.BodyPublishers.ofString(requestBody, StandardCharsets.UTF_8))
                .build();

        StringBuilder fullText = new StringBuilder();

        try {
            HttpResponse<Stream<String>> response = httpClient.send(request, HttpResponse.BodyHandlers.ofLines());

            if (response.statusCode() != 200) {
                String errorBody = response.body().limit(3).reduce("", (a, b) -> a + b);
                throw new IllegalStateException(
                        "LLM API " + response.statusCode() + ": " + truncate(errorBody));
            }

            try (Stream<String> lines = response.body()) {
                Iterator<String> iterator = lines.iterator();
                while (iterator.hasNext()) {
                    if (cancelled.getAsBoolean()) {
                        break;
                    }
                    handleStreamLine(iterator.next(), fullText, onDelta);
                }
            }
        } catch (IOException e) {
            throw new IllegalStateException("读取 LLM 流式响应失败: " + e.getMessage(), e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("LLM 流式请求被中断", e);
        }

        return fullText.toString();
    }

    private void handleStreamLine(String line, StringBuilder fullText, Consumer<String> onDelta) {
        String trimmed = line.trim();
        if (!trimmed.startsWith("data:")) {
            return;
        }
        String data = trimmed.substring(5).trim();
        if (data.isEmpty() || "[DONE]".equals(data)) {
            return;
        }

        try {
            JsonNode root = objectMapper.readTree(data);
            JsonNode delta = root.path("choices").path(0).path("delta").path("content");
            if (delta.isTextual()) {
                String chunk = delta.asText();
                if (!chunk.isEmpty()) {
                    fullText.append(chunk);
                    onDelta.accept(chunk);
                }
            }
        } catch (Exception ignored) {
            // 跳过无法解析的 chunk，不影响整体流
        }
    }

    private ChatCompletionResult parseCompletion(String json) {
        try {
            JsonNode root = objectMapper.readTree(json);
            JsonNode choice = root.path("choices").path(0);
            JsonNode message = choice.path("message");

            String content = message.hasNonNull("content") ? message.get("content").asText() : null;

            List<ToolCall> toolCalls = new ArrayList<>();
            JsonNode calls = message.path("tool_calls");
            if (calls.isArray()) {
                for (JsonNode call : calls) {
                    String id = call.path("id").asText();
                    JsonNode function = call.path("function");
                    String name = function.path("name").asText();
                    if (name.isEmpty()) {
                        continue;
                    }
                    String argumentsText = function.path("arguments").asText();
                    toolCalls.add(new ToolCall(id, name, parseArguments(argumentsText)));
                }
            }

            Usage usage = null;
            JsonNode usageNode = root.path("usage");
            if (usageNode.isObject()) {
                usage = new Usage(
                        usageNode.path("prompt_tokens").asInt(0),
                        usageNode.path("completion_tokens").asInt(0),
                        usageNode.path("total_tokens").asInt(0)
                );
            }

            return new ChatCompletionResult(
                    content,
                    toolCalls,
                    usage,
                    choice.path("finish_reason").asText("unknown")
            );
        } catch (Exception e) {
            throw new IllegalStateException("解析 LLM 响应失败: " + e.getMessage(), e);
        }
    }

    private Map<String, Object> parseArguments(String argumentsText) {
        if (argumentsText == null || argumentsText.isBlank()) {
            return Map.of();
        }
        try {
            return objectMapper.readValue(argumentsText, new TypeReference<Map<String, Object>>() {
            });
        } catch (Exception e) {
            return Map.of("raw", argumentsText);
        }
    }

    private String truncate(String text) {
        if (text == null) {
            return "";
        }
        return text.length() <= 200 ? text : text.substring(0, 200);
    }
}
