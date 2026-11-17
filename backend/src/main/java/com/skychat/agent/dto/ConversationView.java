package com.skychat.agent.dto;

/**
 * 会话列表项。
 *
 * @param conversationId 会话 ID
 * @param title          标题（取该会话第一条用户提问）
 * @param messageCount   消息条数
 * @param updatedAt      最后活跃时间
 */
public record ConversationView(
        String conversationId,
        String title,
        long messageCount,
        String updatedAt
) {
}
