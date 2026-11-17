package com.skychat.agent.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 大模型配置。当 api-key 为空时，Agent 自动降级为 Mock 模式。
 */
@ConfigurationProperties(prefix = "llm")
public class LlmProperties {

    private String apiKey = "";
    private String baseUrl = "https://api.deepseek.com/v1";
    private String model = "deepseek-chat";

    public boolean isEnabled() {
        return apiKey != null && !apiKey.isBlank();
    }

    public String getApiKey() {
        return apiKey;
    }

    public void setApiKey(String apiKey) {
        this.apiKey = apiKey;
    }

    public String getBaseUrl() {
        return baseUrl;
    }

    public void setBaseUrl(String baseUrl) {
        this.baseUrl = baseUrl;
    }

    public String getModel() {
        return model;
    }

    public void setModel(String model) {
        this.model = model;
    }
}
