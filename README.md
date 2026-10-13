# Sky-Chat — 可观测 Agent 平台

全栈 AI Agent 平台：SSE 流式对话 + 工具调用（MCP 兼容架构）+ 前端监控 SDK，实现 Agent 执行全链路可观测。

## 项目定位

不是"AI 对话 + 监控"两个功能的堆叠，而是一条完整的因果链：

```
Agent 能力（业务主体）
  → SSE 流式对话 + 工具调用，AI 能调工具、能执行动作

工具调用 / MCP（能力扩展）
  → 模型决策 → 调工具 → 结果回填，支持真实大模型与 Mock 双模式

监控 SDK（对 Agent 的保障）
  → traceId 贯穿「提问 → 模型决策 → 工具调用 → 回复」全链路
  → 采集 Agent 执行指标：工具调用次数、单次耗时、失败率、token 消耗
```

监控解决的是生产环境 Agent 公认的痛点：**链路不可追踪、工具调用不可控**。

## 功能

- **Agent 对话** — SSE 流式输出，实时展示工具调用过程
- **工具调用** — MCP 兼容的工具定义格式，内置时间查询、计算器、知识库检索三个示例工具
- **双模式** — 真实 LLM（OpenAI / DeepSeek / 通义等）与 Mock 降级自动切换
- **全链路追踪** — traceId 贯穿用户提问 → 模型决策 → 工具调用 → 最终回复
- **Agent 可观测 Dashboard** — 工具调用次数/成功率/耗时、token 消耗、SSE 性能指标、错误列表、会话追踪

## 快速启动

```bash
cd ../sdk && npm run build
cd ../sky-chat
npm install
npm run db:push
npm run dev
```

| 页面 | 地址 |
|------|------|
| Agent 对话 | http://localhost:3002 |
| 可观测 Dashboard | http://localhost:3002/monitor |

## 试试工具调用

发送以下问题，Agent 会自动判断并调用工具：

- `现在几点？` → 调用 `get_current_time`
- `计算 123*45+67 等于多少` → 调用 `calculator`
- `什么是 SSE？` → 调用 `search_knowledge`

## 配置真实 AI

复制 `.env.example` 为 `.env`，填入：

```env
LLM_API_KEY=sk-...
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
```

DeepSeek 示例：

```env
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_MODEL=deepseek-chat
```

重启后页面右上角显示 **LLM 模式**。

## API

| 端点 | 说明 |
|------|------|
| `POST /api/chat` | Agent 对话（SSE 流，含 tool_start / tool_end / content / done 事件） |
| `GET /api/chat/mode` | 当前 llm / mock 模式 |
| `POST /api/monitor/report` | SDK 事件上报 |
| `GET /api/monitor/stats` | Dashboard 聚合统计（含 Agent 指标、工具调用统计） |
| `GET /api/monitor/sessions` | 会话列表 / 详情 |
| `GET /api/monitor/events` | 原始事件查询 |

## 架构

```
Browser                    Next.js Backend              SQLite
───────                    ───────────────              ──────
ChatPanel ──POST /api/chat──→ Agent Loop
     │                            │
     │                     模型决策（带 tools）
     │                            ↓
     │                     工具调用执行器 ──→ tool_call 事件
     │                            ↓
     │                     结果回填 → 再次决策
     │                            ↓
     │                     SSE 流式输出最终回复
     │
Monitor SDK ──POST /report────────→ prisma ──→ MonitorEvent
     │
Dashboard ──GET /stats────────────→ 聚合查询
```

### 监控事件类型

| 类型 | 说明 | traceId 关联 |
|------|------|-------------|
| `sse` | SSE 流式性能指标（TTFB/TTLB/Stall） | ✅ |
| `tool_call` | 单次工具调用（名称/入参/耗时/成功失败/输出） | ✅ |
| `agent_run` | Agent 单次执行汇总（工具数/失败数/token 消耗） | ✅ |
| `error` | 前端错误捕获 | ✅ |
| `trace` | 请求链路追踪 | ✅ |
| `session` | 会话生命周期 | - |

## 技术栈

- **前端**：Next.js 15 (App Router) / React 19 / TypeScript / Tailwind CSS / Zustand
- **后端**：Next.js API Routes / SSE 流式响应
- **AI**：OpenAI 兼容 API（function calling）/ MCP 兼容工具定义
- **数据层**：Prisma ORM / SQLite
- **监控**：自研 sky-monitor-sdk（插件化架构）

## License

MIT
