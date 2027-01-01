# 飞书知识库问答 Agent —— 生产化设计文档

> 版本：v1.0　范围：单租户内部使用　状态：已评审，进入实现

## 1. 背景与目标

在现有飞书自建机器人 Demo（长连接接入、单轮 LLM 问答、交互卡片、多维表格落库）基础上，升级为**可容器化部署、带知识库检索增强（RAG）、会话与状态持久化、异步可靠执行**的单租户飞书 Agent。

### 1.1 本次必须达成（In Scope）

- 飞书单聊 / 群 @ 机器人接入，卡片问答 + 「有用 / 换一个」按钮回调。
- 知识库文档入库、切片、检索，回答基于检索到的知识片段，并标注来源。
- 会话历史、消息、反馈、知识库全部持久化到正式数据库，重启不丢失。
- 幂等去重、异步任务队列、超时与失败兜底，回调链路 3 秒内响应。
- 提供 Dockerfile 与 docker-compose，一条命令拉起应用 + 数据库 + 缓存。

### 1.2 本期不做（Out of Scope）

- 多租户隔离、租户开通/计费/管理后台、多模型路由切换。
- PII 脱敏、合规审计、数据留存策略（暂无合规约束，预留扩展位）。
- 向量检索服务、独立知识库管理后台界面。

## 2. 已探明的关键事实（设计依据）

| 项 | 实测结论 | 来源/证据 |
|---|---|---|
| 运行时 | Node v22.23.2 / npm 10.9.8，ESM | `node -v` / `npm -v` |
| 容器 | Docker 27.3.1 + Compose v2.30.3，daemon 可启动 | `docker --version` / `docker compose version` |
| LLM 网关 | `https://api.coacode.xyz/v1`，OpenAI 兼容 `/chat/completions`；模型 `gpt-6.1-sol` | `.env`、`llm.js` |
| **Embedding 能力** | 网关模型列表共 26 个，均为对话/图像类；`/embeddings` 对 `text-embedding-3-small / ada-002 / 3-large` 均返回 **404** | 本轮探测 `/v1/models`、`/v1/embeddings` |
| 飞书 SDK | `@larksuiteoapi/node-sdk@1.79.0`，长连接 WSClient + 卡片回调已验证可用 | `package.json`、`bot.js` |
| 现状短板 | 会话/幂等存内存、重启即丢；落库写飞书多维表格；无队列、无结构化日志、无测试 | 现有源码盘点 |

## 3. 技术选型与取舍

| 分类 | 采用 | 备选 / 被否方案 | 理由与取舍 |
|---|---|---|---|
| 语言/模块 | **Node 22 ESM JavaScript** | TypeScript + 编译链 | 本期优先可直接运行、容器内零构建；保持现有 ESM 风格。类型契约以 JSDoc 注释补充，后续可渐进迁 TS |
| Web/编排 | **自研薄编排层**（事件分发 → 会话 → 检索 → 模型 → 落库） | NestJS / LangChain.js | 单租户小流量，不引入框架黑盒；工具与检索数量可控，保留后续迁移空间 |
| 飞书接入 | **长连接 WSClient**（开发与运行）；预留 Webhook 公网回调扩展位 | 纯公网回调 | 单实例小流量长连接够用；多实例时再切 Webhook 网关 |
| 关系库 | **PostgreSQL 16** | MySQL / 继续用多维表格 | 会话、消息、反馈、知识库切片均为关系型；JSONB 存来源等结构化字段；多维表格不作正式业务库 |
| 缓存/锁/队列底座 | **Redis 7** | 纯内存 | 跨请求共享幂等键、会话缓存、分布式锁，并作为 BullMQ 队列存储 |
| 异步队列 | **BullMQ**（基于 Redis） | RabbitMQ / 内联同步等待 | 支持延迟、重试策略、死信、并发控制；与 Redis 复用，Node 生态成熟 |
| 检索引擎 | **应用层 BM25 检索**（自实现分词 + 倒排打分） | 远端向量 embedding / Milvus | 网关无 embedding 接口（见 §2），不能依赖外部向量服务；BM25 零外部模型、可解释、单租户文档量够用。检索接口抽象为 `retrieve(query, k)`，后续可替换为向量实现，上层 RAG 流程不变 |
| 日志 | **pino**（结构化 JSON） | console 拼装 | 带 traceId/会话标识，便于排查单条问答；开发环境可选 pretty 输出 |
| LLM 调用 | 沿用 OpenAI 兼容 fetch 封装，单模型 | 多模型适配层 | 决策沿用现模型，不做路由与降级切换；保留超时/错误兜底 |
| 部署 | Docker 镜像 + compose（app / postgres / redis） | PM2 裸进程 / Serverless | 容器化保证环境一致；compose 一键拉起依赖，后续可上托管编排 |

## 4. 总体架构

```mermaid
graph TD
    U["飞书客户端<br/>单聊 / 群@"] -->|长连接事件| BOT["bot.js 事件编排"]
    BOT --> IDEM["Redis 幂等去重"]
    BOT --> SESS["会话/历史仓储<br/>PostgreSQL"]
    BOT --> RAG["RAG 编排"]
    RAG --> RET["BM25 检索<br/>knowledge_chunks"]
    RAG --> LLM["LLM 适配层<br/>chat/completions"]
    BOT --> Q["BullMQ 队列<br/>落库 / 卡片补丁 / 反馈"]
    Q --> W["Worker 异步消费"]
    W --> PG[("PostgreSQL<br/>users / conversations / messages<br/>knowledge_docs / knowledge_chunks / feedback")]
    BOT --> CARD["卡片 2.0 异步 patch"]
    BOT --> LOG["pino 结构化日志"]
```

### 4.1 请求时序（对话问答）

1. 长连接收到 `im.message.receive_v1`，按 `message_id` 查 Redis 幂等键，重复直接忽略。
2. 取/建会话，加载最近历史。
3. RAG：BM25 检索知识库 top-k 片段 → 组装上下文（含来源标题）。
4. 调 LLM 生成回答；超时/异常走兜底文案。
5. 发卡片（同步返回）；问答落库（`persist-conversation`）与反馈写入交 BullMQ 异步执行。
6. 卡片按钮回调 3 秒内秒回 toast；「换一个」后台异步重新检索 + 调模型，新答案经 `persist-retry` 写入同会话历史并关联 retry 反馈，再 `im.message.patch` 回写原卡片。

## 5. 数据模型（PostgreSQL）

> 命名：蛇形；主键 `id` 用 UUID 或自增；时间戳 `timestamptz` 默认 `now()`。

### 5.1 `users` 用户
| 字段 | 类型 | 说明 |
|---|---|---|
| open_id | text PK | 飞书 open_id |
| name | text | 展示名（可空） |
| first_seen | timestamptz | 首次出现 |
| last_active | timestamptz | 最近活跃 |

### 5.2 `conversations` 会话
| 字段 | 类型 | 说明 |
|---|---|---|
| id | bigserial PK | 会话内 ID |
| open_id | text | 所属用户 |
| chat_id | text | 飞书会话 ID |
| title | text | 会话标题（取首问截断） |
| created_at / updated_at | timestamptz | 时间戳 |

### 5.3 `messages` 消息
| 字段 | 类型 | 说明 |
|---|---|---|
| id | bigserial PK | 消息 ID |
| conversation_id | bigint FK→conversations.id | 所属会话 |
| open_id | text | 发言用户 |
| role | text | `user` / `assistant` |
| content | text | 消息文本 |
| sources | jsonb | 回答引用的知识来源 `[{doc_id, title, chunk_index}]`，可空 |
| created_at | timestamptz | 时间戳 |

### 5.4 `knowledge_docs` 知识文档
| 字段 | 类型 | 说明 |
|---|---|---|
| id | bigserial PK | 文档 ID |
| title | text | 文档标题 |
| source | text | 来源标识（文件名/链接） |
| created_at / updated_at | timestamptz | 时间戳 |

### 5.5 `knowledge_chunks` 知识切片
| 字段 | 类型 | 说明 |
|---|---|---|
| id | bigserial PK | 切片 ID |
| doc_id | bigint FK→knowledge_docs.id | 所属文档 |
| chunk_index | int | 片内序号 |
| content | text | 切片正文 |
| tokens | int | 长度（辅助截断） |

### 5.6 `feedback` 反馈
| 字段 | 类型 | 说明 |
|---|---|---|
| id | bigserial PK | 反馈 ID |
| message_id | bigint FK→messages.id（可空） | 关联消息 |
| open_id | text | 反馈用户 |
| kind | text | `useful` / `retry` |
| created_at | timestamptz | 时间戳 |

## 6. RAG 检索设计

### 6.1 入库（ingest）
- 读取知识库文本（Markdown / txt），按段落 + 长度阈值切片（目标 ~300 字/片，重叠 ~50 字）。
- 切片写入 `knowledge_chunks`；分词词典由检索层在查询/打分时构建，不额外持久化倒排表（文档量小，按需加载；规模扩大后再落倒排索引）。

### 6.2 分词与打分
- 分词：英文按单词、数字按词；中文按双字 gram + 单字混合，去除标点与空白。
- 打分：BM25（k1=1.5, b=0.75），对 `content` 字段打分，按文档聚合 Top-k。
- 相关度阈值：低于 `RAG_MIN_SCORE`（默认 0 不过滤）的命中视为无关并丢弃；小语料实测强相关 ≥9、无关 ≤3.7，可先取 4 左右，随语料扩大再标定。
- 检索接口固定签名：`retrieve(query: string, k?: number) -> Array<{ chunk, doc, score }>`。

### 6.3 上下文组装
- 检索片段按序拼接，每段标注来源标题；超出上下文预算时按分数降序截断。
- 系统提示明确：仅依据提供的知识库作答，知识库无依据时说明，不编造。

### 6.4 向量扩展位
- `src/rag/` 下预留 `embed` 适配器：若后续接入可用 embedding 服务，新增向量打分实现并替换 `retrieve`，不影响会话、落库、卡片链路。

## 7. 模块划分与目录

```
feishu-agent-bot/
├── src/
│   ├── config.js          # 环境变量加载、校验、默认值
│   ├── logger.js          # pino 结构化日志
│   ├── llm.js             # OpenAI 兼容调用（超时、兜底）
│   ├── cards.js           # 卡片 2.0 构造
│   ├── bot.js             # 入口：事件分发、编排串联
│   ├── store/
│   │   ├── db.js          # PG 连接池 + 建表
│   │   └── redis.js       # Redis 客户端
│   ├── repo/              # 数据访问：conversation / message / knowledge / feedback
│   ├── rag/
│   │   ├── tokenize.js    # 分词
│   │   ├── bm25.js        # BM25 打分
│   │   ├── retrieve.js     # 检索聚合
│   │   └── ingest.js       # 文档切片入库
│   └── queue/
│       ├── index.js        # 队列 producer（返回 job 句柄）
│       └── worker.js      # 异步消费：问答落库 / 重生成落库 / 反馈
├── scripts/
│   └── ingest-knowledge.mjs  # 命令行入库知识库
├── docs/design.md         # 本文档
├── Dockerfile
├── docker-compose.yml
├── .dockerignore
└── .env.example
```

## 8. 可靠性设计

| 风险 | 机制 |
|---|---|
| 重复回复 / 重复落库 | 消息 ID 幂等键存 Redis（带 TTL），先查后写；队列消费侧再做业务幂等 |
| 回调 3 秒超时 | 回调只做校验与接单，重生成/落库/卡片补丁全部异步；完成后 `im.message.patch` 回写 |
| LLM 慢/失败 | fetch 超时（AbortSignal）+ 错误兜底文案；不阻断消息接收 |
| 异步任务失败 | BullMQ 重试策略 + 死信队列，Worker 异常记录日志，不崩溃进程 |
| 重启丢状态 | 会话/消息/知识/反馈全部落 PG；Redis 仅作缓存与幂等，可重建 |
| 外部依赖不可用 | DB/Redis 连接失败启动告警；降级路径：检索为空时按普通对话回答并标注"未检索到知识库" |

## 9. 部署与容器

### 9.1 compose 服务
- `app`：从 Dockerfile 构建，依赖 `postgres`、`redis`。
- `postgres:16`：数据卷持久化，初始化建表由应用启动时执行（或 init 脚本）。
- `redis:7`：持久化可选，单租户小流量默认内存 + AOF 预留。

### 9.2 配置
- 环境变量：飞书凭证、LLM 配置、PG/Redis 连接串、日志级别；`.env` 不入库，`.env.example` 提供占位。
- 容器内通过 `env_file` 注入；密钥不进镜像与日志。

### 9.3 启动命令
- 本地：`npm install` → `docker compose up -d postgres redis` → `npm run ingest:knowledge` → `npm start`。
- 容器：`docker compose up -d --build`。

## 10. 验证方案

| 验证项 | 方法 | 预期 |
|---|---|---|
| 数据库连通与建表 | 应用启动日志 / 直连 PG 查表 | 6 张表创建成功 |
| 知识入库 | CLI 脚本写入一篇样例文档 | `knowledge_docs / chunks` 有记录 |
| 检索命中 | 脚本调用 `retrieve` | 相关片段得分高于无关片段 |
| 阈值过滤 | 注入 `RAG_MIN_SCORE=4` 跑无关问题 | 无关问题返回无命中，相关问题保留 |
| 端到端问答 | 飞书发消息 → 收卡片 | 回答含来源；消息与反馈落 PG |
| 幂等 | 同一 message_id 重放 | 不重复回复、不重复落库 |
| 卡片回调 | 点「换一个」 | 先弹 toast，后台异步 patch，不超时；新答案入历史、retry 反馈关联到新消息 |

## 11. 后续路线（本期不实现）

- 接入可用 embedding 服务，检索层升级为向量 + BM25 混合召回。
- 知识库管理入口（增删文档、重建索引）。
- 指标看板（延迟、成功率、Token 用量）与错误告警。
- 多实例部署与 Webhook 公网回调、多租户隔离预留。
