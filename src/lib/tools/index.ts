import { registerTool, getToolDefinitions, listTools, getTool } from './registry';
import { getCurrentTimeTool } from './time';
import { calculatorTool } from './calculator';
import { searchKnowledgeTool } from './knowledge';

export { getToolDefinitions, listTools, getTool };
export type { Tool, ToolDefinition, ToolResult, ToolContext } from './types';
export { executeTool } from './executor';

/**
 * 注册所有内置工具。在服务端启动时调用一次。
 * 新增工具只需在此处 registerTool(yourTool)。
 */
export function initTools(): void {
  registerTool(getCurrentTimeTool);
  registerTool(calculatorTool);
  registerTool(searchKnowledgeTool);
}
