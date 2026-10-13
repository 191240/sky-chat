import type { Tool, ToolContext, ToolResult } from './types';

/**
 * 工具：获取当前时间
 * 演示最简单的无参工具调用。
 */
export const getCurrentTimeTool: Tool = {
  name: 'get_current_time',
  description: '获取当前服务器时间，包括日期、星期和时分秒。当用户询问时间、日期、今天星期几时使用。',
  parameters: {
    type: 'object',
    properties: {
      timezone: {
        type: 'string',
        description: '时区，如 Asia/Shanghai、America/New_York。默认 Asia/Shanghai',
      },
    },
  },
  async execute(args, ctx: ToolContext): Promise<ToolResult> {
    const start = Date.now();
    try {
      const tz = (args.timezone as string) ?? 'Asia/Shanghai';
      const now = new Date();
      const formatter = new Intl.DateTimeFormat('zh-CN', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        weekday: 'long',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });
      const content = `当前时间（${tz}）：${formatter.format(now)}`;
      return { ok: true, content, durationMs: Date.now() - start };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - start,
      };
    }
  },
};
