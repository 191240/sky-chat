package com.skychat.agent.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/**
 * POST /api/chat 的请求体。
 *
 * regenerate 为 true 时表示「重新生成上一条回答」：
 * 不新增 user 消息，删掉最后一条 assistant 消息后，用最后一条提问重跑一遍。
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ChatRequest(String prompt, String conversationId, boolean regenerate) {
}
