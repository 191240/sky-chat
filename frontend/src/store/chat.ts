import { create } from 'zustand';

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
  /** 用户主动停止生成，内容可能不完整 */
  stopped?: boolean;
  createdAt?: string;
}

/** 当前轮次的工具调用状态 */
export interface ToolCallState {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'running' | 'success' | 'error';
  durationMs?: number;
  output?: string;
}

export interface ToolCallSummary {
  name: string;
  ok: boolean;
  durationMs?: number;
}

export interface UsageView {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

/** 左侧会话列表项，与后端 ConversationView 对应 */
export interface ConversationMeta {
  conversationId: string;
  title: string;
  messageCount: number;
  updatedAt: string;
}

interface ChatState {
  conversationId: string;
  conversations: ConversationMeta[];
  messages: Message[];
  loading: boolean;
  historyLoading: boolean;
  activeToolCalls: ToolCallState[];
  lastToolCalls: ToolCallSummary[] | null;
  lastUsage: UsageView | null;
  lastTraceId: string | null;

  addMessage: (msg: Message) => void;
  updateLastAssistant: (content: string, streaming?: boolean) => void;
  setLoading: (loading: boolean) => void;
  addToolCall: (toolCall: ToolCallState) => void;
  updateToolCall: (id: string, patch: Partial<ToolCallState>) => void;
  clearToolCalls: () => void;
  setLastToolCalls: (calls: ToolCallSummary[] | null) => void;
  setLastUsage: (usage: UsageView | null) => void;
  setLastTraceId: (traceId: string | null) => void;

  /** 新建一个空会话，不请求后端 */
  startNewConversation: () => void;
  /** 切换到某个历史会话，并拉取它的消息 */
  selectConversation: (id: string) => Promise<void>;
  /** 刷新左侧会话列表 */
  loadConversations: () => Promise<void>;
  /** 重命名会话，成功后同步更新本地列表 */
  renameConversation: (id: string, title: string) => Promise<void>;
  /** 删除会话；如果删的是当前会话，自动切到一个新会话 */
  deleteConversation: (id: string) => Promise<void>;
  /** 用户停止生成：把最后一条助手消息定稿并标记中断 */
  markLastAssistantStopped: () => void;
  /** 重新生成前把最后一条回答清空成流式占位，返回是否允许重新生成 */
  prepareRegenerate: () => boolean;
}

function createConversationId(): string {
  return `conv_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const emptyRound = {
  activeToolCalls: [] as ToolCallState[],
  lastToolCalls: null as ToolCallSummary[] | null,
  lastUsage: null as UsageView | null,
  lastTraceId: null as string | null,
};

export const useChatStore = create<ChatState>((set, get) => ({
  conversationId: createConversationId(),
  conversations: [],
  messages: [],
  loading: false,
  historyLoading: false,
  activeToolCalls: [],
  lastToolCalls: null,
  lastUsage: null,
  lastTraceId: null,

  addMessage: (msg) => set((state) => ({ messages: [...state.messages, msg] })),

  updateLastAssistant: (content, streaming = false) =>
    set((state) => {
      const messages = [...state.messages];
      const last = messages[messages.length - 1];
      if (last && last.role === 'assistant') {
        messages[messages.length - 1] = { ...last, content, streaming };
      }
      return { messages };
    }),

  setLoading: (loading) => set({ loading }),

  addToolCall: (toolCall) =>
    set((state) => ({ activeToolCalls: [...state.activeToolCalls, toolCall] })),

  updateToolCall: (id, patch) =>
    set((state) => ({
      activeToolCalls: state.activeToolCalls.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    })),

  clearToolCalls: () => set({ activeToolCalls: [] }),
  setLastToolCalls: (lastToolCalls) => set({ lastToolCalls }),
  setLastUsage: (lastUsage) => set({ lastUsage }),
  setLastTraceId: (lastTraceId) => set({ lastTraceId }),

  startNewConversation: () =>
    set({
      conversationId: createConversationId(),
      messages: [],
      ...emptyRound,
    }),

  selectConversation: async (id) => {
    // 已经停留在这个会话且已有消息，不重复拉取
    if (get().conversationId === id && get().messages.length > 0) {
      return;
    }
    set({
      conversationId: id,
      messages: [],
      historyLoading: true,
      ...emptyRound,
    });

    try {
      const response = await fetch(
        `/api/chat/conversations/${encodeURIComponent(id)}/messages`,
        { headers: { Accept: 'application/json' } },
      );
      if (!response.ok) {
        throw new Error(`加载历史失败: ${response.status}`);
      }
      const data = (await response.json()) as Array<{
        id: number;
        role: string;
        content: string;
        createdAt: string;
      }>;

      set({
        messages: data.map((item) => ({
          id: `m_${item.id}`,
          role: item.role === 'user' ? 'user' : 'assistant',
          content: item.content,
          createdAt: item.createdAt,
        })),
        historyLoading: false,
      });
    } catch {
      set({ historyLoading: false });
    }
  },

  loadConversations: async () => {
    try {
      const response = await fetch('/api/chat/conversations?limit=30', {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        return;
      }
      const data = (await response.json()) as ConversationMeta[];
      set({ conversations: data });
    } catch {
      // 会话列表刷新失败不影响当前对话
    }
  },

  renameConversation: async (id, title) => {
    const trimmed = title.trim();
    if (!trimmed) {
      return;
    }
    try {
      const response = await fetch(`/api/chat/conversations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: trimmed }),
      });
      if (!response.ok) {
        return;
      }
      set((state) => ({
        conversations: state.conversations.map((item) =>
          item.conversationId === id ? { ...item, title: trimmed } : item,
        ),
      }));
    } catch {
      // 改名失败保留原名，不打断使用
    }
  },

  deleteConversation: async (id) => {
    try {
      const response = await fetch(`/api/chat/conversations/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!response.ok && response.status !== 404) {
        return;
      }
      set((state) => ({
        conversations: state.conversations.filter((item) => item.conversationId !== id),
      }));
      if (get().conversationId === id) {
        get().startNewConversation();
      }
    } catch {
      // 删除失败保留列表，交给用户重试
    }
  },

  markLastAssistantStopped: () =>
    set((state) => {
      const messages = [...state.messages];
      const last = messages[messages.length - 1];
      if (last && last.role === 'assistant') {
        messages[messages.length - 1] = { ...last, streaming: false, stopped: true };
      }
      return { messages };
    }),

  prepareRegenerate: () => {
    const messages = get().messages;
    const last = messages[messages.length - 1];
    // 没有回答、或最后一条不是回答时不允许重新生成
    if (!last || last.role !== 'assistant') {
      return false;
    }
    set({
      messages: [...messages.slice(0, -1), { ...last, content: '', streaming: true, stopped: false }],
      ...emptyRound,
    });
    return true;
  },
}));
