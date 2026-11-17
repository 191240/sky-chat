import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useChatStore } from '../store/chat';
import type { ToolCallState } from '../store/chat';
import { useChatStream } from '../hooks/useChatStream';
import { RichText } from './RichText';
import { ChatModeBadge } from './ChatModeBadge';

const TOOL_LABELS: Record<string, string> = {
  get_current_time: '获取当前时间',
  calculator: '数学计算',
  search_knowledge: '知识库检索',
  get_weather: '实时天气',
  convert_currency: '实时汇率',
};

const SUGGESTIONS = [
  '南京今天天气怎么样？',
  '100 美元等于多少人民币？',
  '计算 123*45+67',
  '什么是 SSE，和 WebSocket 有什么区别？',
];

export function ChatPanel() {
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const {
    conversationId,
    conversations,
    messages,
    loading,
    historyLoading,
    activeToolCalls,
    lastToolCalls,
    lastUsage,
    lastTraceId,
    startNewConversation,
  } = useChatStore();
  const { send, regenerate, stop, error } = useChatStream();

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading]);

  // 输入框随内容增高，最高 168px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [input]);

  let currentTitle = '新对话';
  for (const item of conversations) {
    if (item.conversationId === conversationId) {
      currentTitle = item.title;
      break;
    }
  }

  // 工具卡片挂在最后一条助手消息上
  let lastAssistantId = '';
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') {
      lastAssistantId = messages[i].id;
      break;
    }
  }

  const submit = () => {
    const text = input.trim();
    if (!text || loading) {
      return;
    }
    setInput('');
    send(text);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  const markCopied = (id: string) => {
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(''), 1600);
  };

  const copyMessage = (id: string, content: string) => {
    // 先给用户反馈，再尽力写入剪贴板；两条通道都失败时最多多提示一次
    markCopied(id);
    try {
      const holder = document.createElement('textarea');
      holder.value = content;
      holder.setAttribute('readonly', '');
      holder.style.position = 'fixed';
      holder.style.top = '-9999px';
      holder.style.opacity = '0';
      document.body.appendChild(holder);
      holder.focus();
      holder.select();
      holder.setSelectionRange(0, content.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(holder);
      if (ok) {
        return;
      }
    } catch {
      // 落到下面的 clipboard API
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(content).catch(() => undefined);
    }
  };

  return (
    <main className="flex-1 flex flex-col min-w-0 h-full">
      <header className="h-14 shrink-0 px-4 md:px-6 flex items-center justify-between gap-3 border-b border-[var(--border)]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={startNewConversation}
            className="sm:hidden w-8 h-8 rounded-lg border border-[var(--border)] text-sm"
            title="新建对话"
          >
            +
          </button>
          <div className="min-w-0">
            <div className="text-sm font-medium truncate" title={currentTitle}>
              {currentTitle}
            </div>
            <div className="text-[11px] text-[var(--muted)]">
              SSE 流式 · 工具调用 · 多轮记忆
            </div>
          </div>
        </div>
        <ChatModeBadge />
      </header>

      <section className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 md:px-6 py-6">
          {messages.length === 0 && !historyLoading && (
            <div className="pt-10 md:pt-20">
              <h1 className="text-2xl md:text-3xl font-semibold text-center">
                有什么可以帮你的？
              </h1>
              <p className="mt-2 text-sm text-[var(--muted)] text-center">
                Agent 会自己判断：该查天气、换汇率，还是直接回答
              </p>

              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto">
                {SUGGESTIONS.map((text) => (
                  <button
                    key={text}
                    type="button"
                    onClick={() => send(text)}
                    className="text-left px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] transition-colors text-sm"
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>
          )}

          {historyLoading && (
            <div className="py-16 text-center text-xs text-[var(--muted)]">
              正在加载历史消息…
            </div>
          )}

          <div className="space-y-6">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[82%] px-4 py-2.5 rounded-2xl rounded-br-md bg-[var(--accent)] text-white text-sm leading-relaxed whitespace-pre-wrap">
                    {msg.content}
                  </div>
                ) : (
                  <div className="w-full min-w-0">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="w-6 h-6 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[10px] flex items-center justify-center text-[var(--accent)]">
                        AI
                      </span>
                      <span className="text-[11px] text-[var(--muted)]">Sky-Chat Agent</span>
                    </div>

                    {msg.id === lastAssistantId && activeToolCalls.length > 0 && (
                      <div className="mb-2 space-y-1.5">
                        {activeToolCalls.map((item) => (
                          <ToolCard key={item.id} item={item} />
                        ))}
                      </div>
                    )}

                    <div className="text-sm leading-relaxed text-[var(--text)]">
                      <RichText text={msg.content} />
                      {msg.streaming && <span className="animate-pulse ml-0.5">▋</span>}
                      {msg.stopped && !msg.content && (
                        <span className="text-[var(--muted)]">已停止，未产生内容</span>
                      )}
                    </div>

                    {!msg.streaming && msg.content && (
                      <div className="mt-1 flex items-center gap-3 text-[11px] text-[var(--muted)]">
                        <button
                          type="button"
                          onClick={() => {
                            copyMessage(msg.id, msg.content);
                          }}
                          className="hover:text-[var(--accent)] transition-colors"
                        >
                          {copiedId === msg.id ? '已复制' : '复制'}
                        </button>
                        {msg.id === lastAssistantId && !loading && (
                          <button
                            type="button"
                            onClick={regenerate}
                            className="hover:text-[var(--accent)] transition-colors"
                          >
                            重新生成
                          </button>
                        )}
                        {msg.stopped && (
                          <span className="text-amber-400">已停止生成</span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div ref={bottomRef} />
        </div>
      </section>

      <div className="shrink-0 border-t border-[var(--border)]">
        <div className="max-w-3xl mx-auto px-4 md:px-6 pt-2 pb-4">
          {(lastToolCalls || lastUsage || lastTraceId) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-2 text-[11px] text-[var(--muted)]">
              {lastToolCalls && lastToolCalls.length > 0 && (
                <span>
                  工具 {lastToolCalls.length} 次
                  {lastToolCalls.filter((item) => !item.ok).length > 0 && (
                    <span className="text-red-400">
                      · 失败 {lastToolCalls.filter((item) => !item.ok).length} 次
                    </span>
                  )}
                </span>
              )}
              {lastUsage && lastUsage.totalTokens !== undefined && (
                <span>
                  Token <span className="text-cyan-400">{lastUsage.totalTokens}</span>
                </span>
              )}
              {lastTraceId && (
                <span className="font-mono truncate">
                  trace <span className="text-[var(--accent)]">{lastTraceId}</span>
                </span>
              )}
            </div>
          )}

          {error && (
            <div className="pb-2 text-[11px] text-red-400">{error}</div>
          )}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] focus-within:border-[var(--accent)] transition-colors"
          >
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              disabled={loading}
              placeholder="给 Sky-Chat 发消息…（Enter 发送，Shift+Enter 换行）"
              className="w-full bg-transparent resize-none px-4 pt-3 pb-2 text-sm leading-relaxed outline-none placeholder:text-[var(--muted)] disabled:opacity-60"
            />
            <div className="flex items-center justify-between gap-3 px-3 pb-2.5">
              <span className="text-[10px] text-[var(--muted)] truncate">
                工具：天气 · 汇率 · 时间 · 计算 · 知识库
              </span>
              {loading ? (
                <button
                  type="button"
                  onClick={stop}
                  className="w-8 h-8 shrink-0 rounded-xl border border-[var(--border)] hover:border-[var(--accent)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--accent)] transition-colors"
                  title="停止生成"
                >
                  ■
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="w-8 h-8 shrink-0 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 flex items-center justify-center text-white text-sm transition-colors"
                  title="发送"
                >
                  ↑
                </button>
              )}
            </div>
          </form>

          <div className="mt-2 text-center text-[10px] text-[var(--muted)]">
            Agent 自动决定是否调用工具 · 回答由 DeepSeek 生成 · 全链路 traceId 可追溯
          </div>
        </div>
      </div>
    </main>
  );
}

/** 单条工具调用卡片，点击可展开原始输出 */
function ToolCard({ item }: { item: ToolCallState }) {
  const [open, setOpen] = useState(false);

  const tone =
    item.status === 'running'
      ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
      : item.status === 'success'
        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
        : 'bg-red-500/10 text-red-300 border-red-500/30';

  const icon = item.status === 'running' ? '···' : item.status === 'success' ? '✓' : '✗';

  return (
    <div className={`rounded-lg border text-xs ${tone}`}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left"
      >
        <span className="w-5 text-center">{icon}</span>
        <span className="font-medium">{TOOL_LABELS[item.name] ?? item.name}</span>
        <span className="font-mono opacity-60">{item.name}</span>
        {item.status === 'running' && <span className="animate-pulse">调用中…</span>}
        {item.status !== 'running' && item.durationMs !== undefined && (
          <span className="font-mono opacity-70">{item.durationMs}ms</span>
        )}
        {item.output && <span className="ml-auto opacity-70">{open ? '收起' : '详情'}</span>}
      </button>
      {open && item.output && (
        <pre className="mx-3 mb-2 pt-2 border-t border-white/10 text-[11px] whitespace-pre-wrap opacity-80 font-mono">
          {item.output}
        </pre>
      )}
    </div>
  );
}
