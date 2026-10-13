import type { Tool, ToolContext, ToolResult } from './types';

/**
 * 工具：知识库查询（Mock）
 * 演示模拟外部检索类工具——实际项目中可替换为向量数据库 / RAG 检索。
 */
const KNOWLEDGE_BASE: Record<string, string> = {
  sse: 'SSE（Server-Sent Events）是一种基于 HTTP 的服务器推送技术，允许服务器向客户端单向推送数据流。与 WebSocket 不同，SSE 基于标准 HTTP 协议，自动支持重连，适合文本流推送场景。',
  ttfb: 'TTFB（Time To First Byte）首字节时间，指从请求发出到接收到第一个数据字节的耗时。在流式对话中，TTFB 反映模型响应速度。',
  mcp: 'MCP（Model Context Protocol）是 Anthropic 提出的开放协议，用于标准化 AI 模型与外部工具、数据源之间的连接，使模型能统一调用不同提供商的工具。',
  prisma: 'Prisma 是 Node.js/TypeScript 生态的 ORM 工具，通过 Schema 定义数据模型，自动生成类型安全的查询客户端，支持 PostgreSQL、MySQL、SQLite 等数据库。',
  zustand: 'Zustand 是一个轻量级 React 状态管理库，API 极简，支持函数式更新和中间件扩展，无需 Provider 包裹。',
};

export const searchKnowledgeTool: Tool = {
  name: 'search_knowledge',
  description: '在技术知识库中检索相关概念解释。当用户询问 SSE、TTFB、MCP、Prisma、Zustand 等技术概念，或需要技术背景知识时使用。',
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: '检索关键词，例如 "SSE"、"TTFB"、"MCP 协议"',
      },
    },
    required: ['query'],
  },
  async execute(args, ctx: ToolContext): Promise<ToolResult> {
    const start = Date.now();
    try {
      const query = String(args.query ?? '').trim().toLowerCase();
      if (!query) {
        return { ok: false, error: 'query 不能为空', durationMs: Date.now() - start };
      }
      // 简单关键词匹配
      let hit: string | null = null;
      for (const [key, value] of Object.entries(KNOWLEDGE_BASE)) {
        if (query.includes(key) || key.includes(query)) {
          hit = value;
          break;
        }
      }
      // 模拟检索延迟
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 100));
      if (hit) {
        return { ok: true, content: hit, durationMs: Date.now() - start };
      }
      return {
        ok: true,
        content: `未在知识库中找到与「${args.query}」直接匹配的条目。建议尝试更具体的技术关键词。`,
        durationMs: Date.now() - start,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - start,
      };
    }
  },
};
