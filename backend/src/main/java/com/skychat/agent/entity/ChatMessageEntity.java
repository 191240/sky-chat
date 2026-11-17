package com.skychat.agent.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.time.LocalDateTime;

/**
 * 一条聊天记录（用户或助手）。
 * 用 JPA 映射到 MySQL 的 chat_message 表，由 Hibernate 自动建表。
 *
 * customTitle 用来存会话的自定义标题：会话没有独立表，
 * 所以把标题冗余挂在同一会话每条消息上，重命名时整会话一起更新，
 * 列表查询取 max(customTitle) 即可拿到。
 */
@Entity
@Table(name = "chat_message", indexes = {
        @Index(name = "idx_conversation_id", columnList = "conversation_id")
})
public class ChatMessageEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "conversation_id", nullable = false, length = 64)
    private String conversationId;

    /** user / assistant */
    @Column(nullable = false, length = 16)
    private String role;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String content;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    /** 用户自定义的会话标题；为空表示还没改过名，列表回退到首条提问 */
    @Column(name = "custom_title", length = 64)
    private String customTitle;

    public ChatMessageEntity() {
    }

    public ChatMessageEntity(String conversationId, String role, String content) {
        this(conversationId, role, content, null);
    }

    public ChatMessageEntity(String conversationId, String role, String content, String customTitle) {
        this.conversationId = conversationId;
        this.role = role;
        this.content = content;
        this.createdAt = LocalDateTime.now();
        this.customTitle = customTitle;
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getConversationId() {
        return conversationId;
    }

    public void setConversationId(String conversationId) {
        this.conversationId = conversationId;
    }

    public String getRole() {
        return role;
    }

    public void setRole(String role) {
        this.role = role;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(LocalDateTime createdAt) {
        this.createdAt = createdAt;
    }

    public String getCustomTitle() {
        return customTitle;
    }

    public void setCustomTitle(String customTitle) {
        this.customTitle = customTitle;
    }
}
