package com.skychat.agent.service;

import com.skychat.agent.dto.ConversationView;
import com.skychat.agent.dto.MessageView;
import com.skychat.agent.entity.ChatMessageEntity;
import com.skychat.agent.repository.ChatMessageRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 会话的读取、重命名与删除。
 * 只做会话级操作，不参与 Agent 决策循环。
 */
@Service
public class ConversationService {

    private static final DateTimeFormatter TIME_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final int TITLE_MAX_LENGTH = 24;
    private static final int CUSTOM_TITLE_MAX_LENGTH = 40;

    private final ChatMessageRepository messageRepository;

    public ConversationService(ChatMessageRepository messageRepository) {
        this.messageRepository = messageRepository;
    }

    public List<ConversationView> listConversations(int limit) {
        int safeLimit = limit <= 0 ? 30 : Math.min(limit, 100);

        // 一次查出所有会话的首条用户消息，避免逐个会话查询
        Map<String, String> firstMessages = messageRepository.findFirstUserMessages().stream()
                .collect(Collectors.toMap(
                        ChatMessageEntity::getConversationId,
                        message -> message.getContent() == null ? "" : message.getContent(),
                        (a, b) -> a));

        return messageRepository.summarizeConversations().stream()
                .limit(safeLimit)
                .map(item -> new ConversationView(
                        item.getConversationId(),
                        resolveTitle(item.getCustomTitle(), firstMessages.get(item.getConversationId())),
                        item.getMessageCount() == null ? 0L : item.getMessageCount(),
                        format(item.getUpdatedAt())))
                .toList();
    }

    public List<MessageView> listMessages(String conversationId) {
        return messageRepository.findByConversationIdOrderByCreatedAtAsc(conversationId).stream()
                .map(message -> new MessageView(
                        message.getId(),
                        message.getRole(),
                        message.getContent(),
                        format(message.getCreatedAt())))
                .toList();
    }

    /** 重命名会话；会话不存在返回 404，标题为空返回 400 */
    public void rename(String conversationId, String rawTitle) {
        requireConversation(conversationId);

        String title = rawTitle == null ? "" : rawTitle.replaceAll("\\s+", " ").trim();
        if (title.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "title is required");
        }
        if (title.length() > CUSTOM_TITLE_MAX_LENGTH) {
            title = title.substring(0, CUSTOM_TITLE_MAX_LENGTH);
        }

        messageRepository.updateCustomTitle(conversationId, title);
    }

    /** 删除会话；会话不存在返回 404 */
    public void delete(String conversationId) {
        requireConversation(conversationId);
        messageRepository.deleteByConversationId(conversationId);
    }

    /** 首条提问生成的默认标题，落库时用，避免每次列表都重新算 */
    public static String defaultTitle(String firstUserMessage) {
        if (firstUserMessage == null || firstUserMessage.isBlank()) {
            return "未命名对话";
        }
        String text = firstUserMessage.replaceAll("\\s+", " ").trim();
        return text.length() <= TITLE_MAX_LENGTH ? text : text.substring(0, TITLE_MAX_LENGTH) + "…";
    }

    private String resolveTitle(String customTitle, String firstUserMessage) {
        if (customTitle != null && !customTitle.isBlank()) {
            return customTitle;
        }
        return defaultTitle(firstUserMessage);
    }

    private void requireConversation(String conversationId) {
        if (conversationId == null || conversationId.isBlank()
                || messageRepository.countByConversationId(conversationId) == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "conversation not found");
        }
    }

    private String format(LocalDateTime time) {
        return time == null ? "" : time.format(TIME_FORMAT);
    }
}
