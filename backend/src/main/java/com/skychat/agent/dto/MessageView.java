package com.skychat.agent.dto;

/**
 * 历史消息项，用于前端切换会话时回放。
 *
 * @param id        消息 ID
 * @param role      user / assistant
 * @param content   消息正文
 * @param createdAt 创建时间
 */
public record MessageView(
        Long id,
        String role,
        String content,
        String createdAt
) {
}
