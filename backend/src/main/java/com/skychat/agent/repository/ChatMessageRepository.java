package com.skychat.agent.repository;

import com.skychat.agent.entity.ChatMessageEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

public interface ChatMessageRepository extends JpaRepository<ChatMessageEntity, Long> {

    /** 按时间正序取出某个会话的全部消息，供多轮上下文拼装使用 */
    List<ChatMessageEntity> findByConversationIdOrderByCreatedAtAsc(String conversationId);

    /** 判断会话是否存在（消息数为 0 即视为不存在） */
    long countByConversationId(String conversationId);

    /**
     * 每个会话的第一条用户消息。
     * 用 min(id) 近似“最早一条”，一次查询拿到所有会话标题，避免会话列表的 N+1 查询。
     */
    @Query("""
            select m from ChatMessageEntity m
            where m.role = 'user'
              and m.id in (
                  select min(m2.id) from ChatMessageEntity m2
                  where m2.role = 'user'
                  group by m2.conversationId
              )
            """)
    List<ChatMessageEntity> findFirstUserMessages();

    /** 会话列表：按最后活跃时间倒序，带消息条数，并带上自定义标题 */
    @Query("""
            select m.conversationId as conversationId,
                   count(m) as messageCount,
                   max(m.createdAt) as updatedAt,
                   max(m.customTitle) as customTitle
            from ChatMessageEntity m
            group by m.conversationId
            order by max(m.createdAt) desc
            """)
    List<ConversationSummary> summarizeConversations();

    /** 重命名：整个会话的消息一起更新，保证列表查询取得到 */
    @Modifying
    @Transactional
    @Query("""
            update ChatMessageEntity m
               set m.customTitle = :title
             where m.conversationId = :conversationId
            """)
    int updateCustomTitle(
            @Param("conversationId") String conversationId,
            @Param("title") String title);

    /** 删除会话：按 conversationId 清掉该会话的所有消息 */
    @Modifying
    @Transactional
    @Query("delete from ChatMessageEntity m where m.conversationId = :conversationId")
    int deleteByConversationId(@Param("conversationId") String conversationId);

    /** 会话汇总的投影接口，字段名与 JPQL 的别名一一对应 */
    interface ConversationSummary {

        String getConversationId();

        Long getMessageCount();

        LocalDateTime getUpdatedAt();

        String getCustomTitle();
    }
}
