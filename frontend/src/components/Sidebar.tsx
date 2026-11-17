import { useEffect, useRef, useState } from 'react';
import { useChatStore } from '../store/chat';
import type { ConversationMeta } from '../store/chat';

/** 左侧会话栏：搜索、新建、切换、重命名、删除 */
export function Sidebar() {
  const { conversations, conversationId, loadConversations, startNewConversation } =
    useChatStore();
  const [query, setQuery] = useState('');

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const keyword = query.trim().toLowerCase();
  const filtered = keyword
    ? conversations.filter(
        (item) =>
          item.title.toLowerCase().includes(keyword)
          || item.conversationId.toLowerCase().includes(keyword),
      )
    : conversations;

  return (
    <aside className="hidden sm:flex w-60 shrink-0 flex-col border-r border-[var(--border)] bg-[#0d1526]">
      <div className="px-3 pt-4 pb-2 space-y-3">
        <div className="flex items-center gap-2 px-1">
          <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-white text-xs font-bold flex items-center justify-center">
            SC
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold leading-tight">Sky-Chat</div>
            <div className="text-[11px] text-[var(--muted)] leading-tight">可观测 Agent</div>
          </div>
        </div>

        <button
          type="button"
          onClick={startNewConversation}
          className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors py-2 text-xs font-medium"
        >
          <span className="text-base leading-none">+</span>
          新建对话
        </button>

        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索对话"
          className="w-full rounded-lg border border-[var(--border)] bg-[#0a1220] px-3 py-1.5 text-xs outline-none focus:border-[var(--accent)] placeholder:text-[var(--muted)]"
        />
      </div>

      <div className="px-3 pb-2 pt-1 text-[11px] uppercase tracking-wide text-[var(--muted)]">
        历史对话{keyword ? ` · ${filtered.length}` : ''}
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1">
        {conversations.length === 0 && (
          <div className="px-3 py-6 text-xs text-[var(--muted)] leading-relaxed">
            还没有历史对话。
            <br />
            发一条消息就会出现在这里。
          </div>
        )}

        {conversations.length > 0 && filtered.length === 0 && (
          <div className="px-3 py-6 text-xs text-[var(--muted)]">
            没有匹配「{query.trim()}」的对话。
          </div>
        )}

        {filtered.map((item) => (
          <ConversationItem
            key={item.conversationId}
            item={item}
            active={item.conversationId === conversationId}
          />
        ))}
      </div>

      <div className="px-3 py-3 border-t border-[var(--border)] text-[10px] text-[var(--muted)] leading-relaxed">
        Spring Boot · React · DeepSeek
        <br />
        SSE · Function Calling · traceId
      </div>
    </aside>
  );
}

/** 单个会话项：点击切换，右侧「⋯」打开重命名 / 删除菜单 */
function ConversationItem({ item, active }: { item: ConversationMeta; active: boolean }) {
  const { selectConversation, renameConversation, deleteConversation } = useChatStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.title);
  const [confirming, setConfirming] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  /** 标记本次退出编辑是「取消」，避免 blur 把取消当成保存 */
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  // 点空白处收起菜单
  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const handler = (event: MouseEvent) => {
      if (wrapRef.current && wrapRef.current.contains(event.target as Node)) {
        return;
      }
      setMenuOpen(false);
      setConfirming(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const startEditing = () => {
    cancelledRef.current = false;
    setDraft(item.title);
    setEditing(true);
    setMenuOpen(false);
    setConfirming(false);
  };

  const submitRename = () => {
    if (cancelledRef.current) {
      cancelledRef.current = false;
      return;
    }
    const next = draft.trim();
    setEditing(false);
    if (next && next !== item.title) {
      void renameConversation(item.conversationId, next);
    }
  };

  if (editing) {
    return (
      <div className="px-2 py-2 rounded-lg border border-[var(--accent)] bg-[var(--surface)]">
        <input
          ref={inputRef}
          value={draft}
          maxLength={40}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              cancelledRef.current = false;
              submitRename();
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              cancelledRef.current = true;
              setEditing(false);
            }
          }}
          onBlur={submitRename}
          className="w-full bg-transparent text-xs outline-none text-[var(--text)]"
        />
        <div className="mt-1 text-[10px] text-[var(--muted)]">Enter 保存 · Esc 取消</div>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="relative">
      <div
        className={`group flex items-center rounded-lg border transition-colors ${
          active
            ? 'bg-[var(--surface)] border-[var(--accent)]/50'
            : 'border-transparent hover:bg-[var(--surface)]'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            void selectConversation(item.conversationId);
          }}
          className="flex-1 min-w-0 text-left px-3 py-2"
        >
          <div
            className={`text-xs truncate ${active ? 'text-[var(--text)]' : 'text-[var(--muted)]'}`}
            title={item.title}
          >
            {item.title}
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--muted)]">
            <span>{item.messageCount} 条</span>
            <span className="font-mono">{formatTime(item.updatedAt)}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setMenuOpen(!menuOpen);
            setConfirming(false);
          }}
          title="更多操作"
          className={`shrink-0 w-7 h-7 mr-1 rounded-md text-[13px] leading-none text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/5 transition-opacity ${
            active || menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          ⋯
        </button>
      </div>

      {menuOpen && (
        <div className="absolute right-1 top-[calc(100%+4px)] z-30 w-32 rounded-lg border border-[var(--border)] bg-[#101a2e] shadow-xl p-1">
          {confirming ? (
            <div className="p-1.5">
              <div className="text-[10px] text-[var(--muted)] mb-2 leading-relaxed">
                删除后不可恢复
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => {
                    void deleteConversation(item.conversationId);
                    setMenuOpen(false);
                    setConfirming(false);
                  }}
                  className="flex-1 rounded bg-red-500/20 text-red-300 hover:bg-red-500/30 py-1 text-[11px] transition-colors"
                >
                  删除
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="flex-1 rounded bg-[var(--surface)] hover:bg-white/5 py-1 text-[11px] transition-colors"
                >
                  取消
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={startEditing}
                className="w-full text-left px-2 py-1.5 rounded hover:bg-[var(--surface)] text-[11px] transition-colors"
              >
                重命名
              </button>
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="w-full text-left px-2 py-1.5 rounded hover:bg-red-500/10 text-red-300 text-[11px] transition-colors"
              >
                删除对话
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** 把 "2026-11-17 16:09:35" 简化成 "11-17 16:09" */
function formatTime(value: string): string {
  if (!value || value.length < 16) {
    return value;
  }
  return value.slice(5, 16);
}
