# Sky-Chat Agent

全栈 AI Agent 演示项目：**Java / Spring Boot 后端 + React 19 前端**，彻底前后端分离。

核心功能只有 Agent 一条主线：**SSE 流式对话 + Function Calling 工具调用 + 真实大模型 / Mock 双模式**。

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | React 19 · Vite 6 · TypeScript 5 · Tailwind CSS 3 · Zustand 5 |
| 后端 | Java 21 · Spring Boot 3.5 · Spring MVC（SseEmitter）· Spring Data JPA |
| 数据库 | MySQL 8.4 |
| LLM | OpenAI 兼容接口（默认 DeepSeek `deepseek-chat`） |

## 目录结构

```
sky-chat/
├── backend/                      Spring Boot 后端
│   ├── src/main/java/com/skychat/agent/
│   │   ├── AgentApplication.java     启动类
│   │   ├── config/                   线程池、CORS、LLM 配置、traceId 过滤器
│   │   ├── controller/               ChatController（SSE 入口）
│   │   ├── dto/                      请求 / 消息 / 工具调用 DTO
│   │   ├── entity/ repository/       chat_message 表与 JPA 仓储
│   │   ├── service/                  LlmClient、AgentChatService、MockAgent
│   │   └── tool/                     Tool 接口、注册中心、三个工具
│   ├── src/main/resources/application.yml
│   ├── .env                          本地密钥（已 gitignore）
│   └── .env.example
├── frontend/                     React 独立前端
│   ├── src/
│   │   ├── App.tsx                   页面布局
│   │   ├── store/chat.ts             Zustand 状态（消息 / 工具卡片 / token）
│   │   ├── hooks/useChatStream.ts    SSE 解析
│   │   └── components/               ChatPanel、ChatModeBadge
│   └── vite.config.ts                /api 代理到后端
└── README.md
```

## 快速启动

### 1. 建库

```sql
CREATE DATABASE IF NOT EXISTS sky_chat
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

表结构由 Hibernate `ddl-auto=update` 自动创建，无需手写 DDL。

### 2. 后端

```bash
cd backend
copy .env.example .env     # 填入 MySQL 密码与 LLM_API_KEY
mvn spring-boot:run        # http://localhost:8080
```

`.env` 通过 `spring.config.import: optional:file:./.env[.properties]` 读取，不写入代码。

### 3. 前端

```bash
cd frontend
npm install
npm run dev                # http://localhost:5173
```

前端通过 Vite 代理把 `/api` 转发到 `http://localhost:8080`。后端端口被占用时，可用环境变量覆盖：

```bash
# PowerShell
$env:SKY_CHAT_API = "http://localhost:8081"; npm run dev
```

## API

| 端点 | 说明 |
|---|---|
| `POST /api/chat` | Agent 对话，`Content-Type: text/event-stream` |
| `GET /api/chat/mode` | 返回 `{"mode":"llm"}` 或 `{"mode":"mock"}` |
| `GET /api/chat/conversations` | 会话列表，按最后活跃时间倒序，支持 `?limit=30` |
| `GET /api/chat/conversations/{id}/messages` | 某个会话的历史消息，供前端切换会话时回放 |
| `PATCH /api/chat/conversations/{id}` | 重命名会话，body `{"title":"新标题"}`，成功 204，标题空 400，会话不存在 404 |
| `DELETE /api/chat/conversations/{id}` | 删除会话及其全部消息，成功 204，会话不存在 404 |
| `POST /api/chat/stop` | 停止生成，`?conversationId=` 或 `?traceId=`，成功 204 |

请求体有两种：

```json
{ "prompt": "现在几点", "conversationId": "conv_xxx" }
```

```json
{ "regenerate": true, "conversationId": "conv_xxx" }
```

`regenerate=true` 时不再新增用户消息：后端删除该会话末尾的 assistant 消息、复用最后一条提问重跑，历史取这条提问之前的内容，所以请求体里不需要 prompt；没有可复用的提问时走 `error` 事件。

空 prompt（且非 regenerate）返回 400。

会话标题不单独建表：`chat_message` 上有一列 `custom_title`，第一条 user 消息落库时写入默认标题（原提问截断 24 字），重命名按 `conversationId` 批量更新该会话的所有消息行，列表查询用 `max(customTitle)` 取回。这样历史会话无需回填即兼容，代价是标题在会话内冗余存储。

## SSE 事件

每帧格式为 `data:{json}`，帧间空行分隔：

| type | 字段 | 说明 |
|---|---|---|
| `tool_start` | toolName / args | 模型决定调用工具 |
| `tool_end` | toolName / ok / durationMs / output | 工具执行完成 |
| `content` | content | 最终回复的增量文本 |
| `done` | mode / toolCalls / usage / cancelled | 本轮结束，附工具汇总、token 消耗与是否被停止 |
| `error` | error | 执行失败 |

除 `content` 外的所有事件都携带 `traceId`。

## 停止生成与重新生成

- 前端点「停止生成」时先 `POST /api/chat/stop` 打取消标记，再 abort 掉 fetch；
- 只靠断连不可靠：Tomcat 的写缓冲可能继续吞下数据，后端感知不到客户端已经离开，所以必须有显式通知；
- 后端在每个决策轮次前、每个工具执行前后、每个流式 delta 回调里检查 `cancelled`，置位后立刻跳出，不再从模型拉 token；
- 中断时已收到的部分回答照样落库（只有 `answer.length() > 0` 才写 assistant 消息），与 DeepSeek「停止后保留已输出内容」一致；
- `done` 事件带 `cancelled: true` 表示本轮是中断结束；
- 「重新生成」复用最后一条用户提问，不新增 user 消息，前端把最后一条回答清空成流式占位后重新请求。

## 链路追踪

每个 `/api/chat` 请求都会分配一个 traceId：

- 请求头带 `X-Trace-Id` 时沿用，没有则生成 `tr_` + 16 位随机串；
- 通过响应头 `X-Trace-Id` 返回，前端显示在对话底部；
- 写入 SLF4J MDC，日志每行都带 `[traceId]`；
- `tool_start` / `tool_end` / `done` / `error` 事件带同一个 traceId。

一次请求的日志示例：

```
[tr_9f3c1a8b2d4e6f70] AgentChatService : agent start mode=llm conversation=conv_x
[tr_9f3c1a8b2d4e6f70] AgentChatService : agent decision round=1
[tr_9f3c1a8b2d4e6f70] AgentChatService : tool start name=get_current_time
[tr_9f3c1a8b2d4e6f70] AgentChatService : tool end name=get_current_time ok=true cost=15ms
[tr_9f3c1a8b2d4e6f70] AgentChatService : agent done tools=1 promptTokens=1200 completionTokens=79
```

注意：MDC 基于 ThreadLocal，而 SSE 在自定义线程池执行，不会自动继承父线程的 MDC，所以 `AgentChatService` 在异步任务入口显式注入并清理 traceId。

## 内置工具

| 工具 | 能力 |
|---|---|
| `get_current_time` | 按时区返回当前时间，默认 `Asia/Shanghai` |
| `calculator` | 递归下降解析四则运算，支持括号，字符白名单校验 |
| `search_knowledge` | 内置 SSE / TTFB / MCP / Spring / JPA 五条知识的模拟检索 |
| `get_weather` | 调用 wttr.in 查询城市实时天气，真实外部 HTTP，15 秒超时 |
| `convert_currency` | 调用 open.er-api.com 做实时汇率换算，真实外部 HTTP |

新增工具只需实现 `Tool` 接口并标注 `@Component`，由 `ToolRegistry` 自动注入。
两个外部工具都做了连接超时、请求超时与失败兜底，失败时返回 `ToolResult.error`，不会让整轮对话崩掉。

## 多轮上下文

每次请求先把该 `conversationId` 的历史消息读出来，按时间正序拼进 messages，再追加本次提问：

- 先查历史、再落库，避免本次提问在上下文里出现两次；
- 最多回放最近 `MAX_HISTORY_MESSAGES = 20` 条，防止长会话撑爆 token；
- 历史只重放 user / assistant 的文本，不重放旧的 `tool_calls`，避免上一轮的 `tool_call_id` 混进新请求让模型行为异常；
- Mock 模式下不读历史，保持离线演示的确定性。

实现位置：`ChatMessageRepository.findByConversationIdOrderByCreatedAtAsc` 提供查询，`AgentChatService` 在 LLM 分支拼装 messages。

## Agent 决策循环

```
用户提问
  → 模型决策（带 tools，非流式）
  → 有 tool_calls：逐个执行、SSE 推送 tool_start/tool_end、结果回填
  → 再次决策（最多 MAX_TOOL_ROUNDS = 5 轮）
  → 无 tool_calls：流式输出最终回复
```

SSE 在自定义线程池 `agentExecutor` 中执行，不占用 Tomcat 请求线程。

## 双模式

- **LLM 模式**：配置 `LLM_API_KEY` 后启用，走真实 Function Calling。
- **Mock 模式**：无 key 时自动降级，规则匹配决定工具调用，基于工具结果拼装回复并逐字流式输出，便于离线演示。

## 已验证

- `mvn -DskipTests compile` / `package` 通过（29 个 Java 源文件）。
- 真实 DeepSeek 模式下五个工具全部可触发，SSE 的 `tool_start` / `tool_end` / `content` / `done` 完整。
- traceId 在响应头、SSE 事件与日志中保持一致，工具调用可按 traceId 回溯。
- 多轮上下文：同一 `conversationId` 下先问「我叫小明」，再问「我叫什么名字」，回答「小明」。
- 真实外部工具：`get_weather` 约 1.25 秒返回南京实时天气；`convert_currency` 约 710 毫秒返回 100 USD ≈ 667.93 CNY。
- 会话接口：`/api/chat/conversations` 返回标题、消息条数与最后活跃时间，切换会话可回放历史。
- 前端 `tsc --noEmit` 与 `vite build` 通过，左侧会话列表 + 右侧对话区的多会话布局浏览器端到端正常。

## License

MIT
