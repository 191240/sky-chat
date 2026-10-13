import type { Tool, ToolContext, ToolResult } from './types';

/**
 * 工具：计算器
 * 演示带参数解析、运算逻辑的工具调用。
 * 支持 + - * / 和括号，用 Function 安全求值（限定字符集）。
 */
export const calculatorTool: Tool = {
  name: 'calculator',
  description: '执行数学计算。当用户需要计算表达式、加减乘除、单位换算等数学问题时使用。支持 + - * / 和括号。',
  parameters: {
    type: 'object',
    properties: {
      expression: {
        type: 'string',
        description: '要计算的数学表达式，例如 "123 * 45 + 67" 或 "(100 - 30) / 2"',
      },
    },
    required: ['expression'],
  },
  async execute(args, ctx: ToolContext): Promise<ToolResult> {
    const start = Date.now();
    try {
      const expr = String(args.expression ?? '').trim();
      if (!expr) {
        return { ok: false, error: 'expression 不能为空', durationMs: Date.now() - start };
      }
      // 安全校验：只允许数字、运算符、括号、小数点、空格
      if (!/^[\d+\-*/().\s]+$/.test(expr)) {
        return { ok: false, error: '表达式包含非法字符', durationMs: Date.now() - start };
      }
      // eslint-disable-next-line no-new-func
      const result = Function(`"use strict"; return (${expr})`)();
      if (typeof result !== 'number' || !isFinite(result)) {
        return { ok: false, error: '计算结果无效', durationMs: Date.now() - start };
      }
      return {
        ok: true,
        content: `${expr} = ${result}`,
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
