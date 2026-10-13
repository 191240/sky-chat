import type { Tool } from './types';

/**
 * 工具注册表 —— 所有可被 Agent 调用的工具在此注册。
 * 新增工具：实现 Tool 接口后 push 进数组即可。
 */
const registry: Tool[] = [];

export function registerTool(tool: Tool): void {
  if (registry.some((t) => t.name === tool.name)) {
    throw new Error(`Tool "${tool.name}" already registered`);
  }
  registry.push(tool);
}

export function getTool(name: string): Tool | undefined {
  return registry.find((t) => t.name === name);
}

export function listTools(): Tool[] {
  return [...registry];
}

/** 导出为 OpenAI / MCP 兼容的 tools 数组（仅定义，不含 execute） */
export function getToolDefinitions() {
  return registry.map(({ name, description, parameters }) => ({
    type: 'function' as const,
    function: { name, description, parameters },
  }));
}
