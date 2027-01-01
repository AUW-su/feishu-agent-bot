# 测试与评测说明

## 1. 目录结构

```
tests/
├── .env.test                  # 单测占位环境变量（非真实凭证，不发起真实连接）
├── unit/                      # 单元测试：纯函数，不依赖 DB / Redis / 网络
│   ├── tokenize.test.js       # 分词
│   ├── ingest.test.js         # 文本切片
│   ├── bm25.test.js           # BM25 打分排序与过滤
│   ├── config.test.js         # 环境变量解析与兜底（含阈值 NaN 回归用例）
│   └── cards-util.test.js     # Markdown 转义
└── integration/               # 集成测试：连本地 PG / Redis，用例后清理测试数据
    ├── pg-repo.test.js        # 用户 / 会话 / 消息仓储读写
    └── redis-idem.test.js     # 幂等键 SET NX 去重

eval/
├── eval-set.jsonl             # 离线评测集（每条一个 JSON 对象）
└── run-eval.mjs               # 评测打分脚本
```

## 2. 命令

| 命令 | 作用 | 依赖 |
| --- | --- | --- |
| `npm run test:unit` | 跑全部单元测试 | 无（占位 env，不连外部服务） |
| `npm run test:integration` | 跑集成测试 | 本地 PG / Redis 容器在线 |
| `npm test` | 先单测后集成，串联执行 | 同上 |
| `npm run eval` | 检索层评测（Recall@k / MRR），不调模型 | PG 在线 |
| `npm run eval -- --with-llm` | 追加生成层要点覆盖 / 违规词校验 | PG + LLM 网关可用 |

测试框架：Node 内置 `node:test` + `node:assert/strict`，无额外测试依赖。

## 3. 测试分层原则

- **单元测试**只测纯函数：给定输入、断言输出，不碰数据库、网络、飞书。配置解析、分词、切片、打分、转义都属于这一层。
- **集成测试**测模块协作：仓储读写、幂等键等真实依赖；用专属测试标识（`ou_test_integration`），用例结束删除对应数据，不污染业务表。依赖不可用时自动 `skip`，不会在 CI 无数据库环境下报错。
- **端到端**（飞书真实消息 → 卡片 → 按钮回调 → 落库）仍需人工在飞书客户端实测，未纳入自动化。

## 4. 评测集格式（eval-set.jsonl）

每行一个 JSON 对象：

| 字段 | 含义 |
| --- | --- |
| `question` | 用户问题 |
| `expectedDocs` | 期望命中的文档标题片段（任一命中即算检索正确） |
| `mustContain` | 生成回答必须覆盖的要点关键词（生成层校验，可空） |
| `mustNotContain` | 回答不应出现的越界/编造词（可空） |
| `topic` | 主题分类，便于归因 |

## 5. 指标口径

**检索层**（每次评测必跑，不烧 token）：
- **Recall@k（命中率）**：期望文档是否进入 top-k 结果。
- **MRR**：第一个期望命中文档排名的倒数；排第 1 得 1，排第 2 得 0.5，未命中得 0。

**生成层**（`--with-llm` 开启）：
- **要点覆盖率**：`mustContain` 关键词被回答覆盖的比例。
- **违规词**：是否出现 `mustNotContain` 中的内容。
- 忠实度（回答是否忠于资料、有无编造）建议结合人工抽检，规则匹配只能兜底关键词。

## 6. 如何扩充

- **加单元用例**：在 `tests/unit/` 对应文件追加 `test()`；新纯函数按同名建文件。
- **加评测样本**：往 `eval-set.jsonl` 追加一行，填好 `question` 与 `expectedDocs`；需要考核回答要点再补 `mustContain`。
- **接 CI**：push / 合并前跑 `npm test`；评测集作为定期离线任务，不必进每次 CI。检索命中率低于 100% 时 `eval` 脚本以非零退出，可用于卡口。
