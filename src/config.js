// 配置加载与校验：从环境变量读取，集中给出默认值与缺失提示
// 环境变量说明见 .env.example

function required(name) {
  const v = process.env[name];
  if (!v || !String(v).trim()) {
    throw new Error(`缺少必填环境变量 ${name}，请在 .env 中配置（参考 .env.example）`);
  }
  return String(v).trim();
}

export function intEnv(name, fallback) {
  const v = process.env[name];
  const n = v ? Number.parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

export function floatEnv(name, fallback) {
  const n = Number.parseFloat(process.env[name] || '');
  return Number.isFinite(n) ? n : fallback;
}

function buildConfig() {
  return {
    feishu: {
      appId: required('APP_ID'),
      appSecret: required('APP_SECRET'),
    },
    llm: {
      baseUrl: required('LLM_BASE_URL'),
      apiKey: required('LLM_API_KEY'),
      model: required('LLM_MODEL'),
      timeoutMs: intEnv('LLM_TIMEOUT_MS', 20000),
      maxTokens: intEnv('LLM_MAX_TOKENS', 600),
    },
    pg: {
      host: process.env.PG_HOST || 'localhost',
      port: intEnv('PG_PORT', 5432),
      user: process.env.PG_USER || 'feishu_bot',
      password: process.env.PG_PASSWORD || 'feishu_bot',
      database: process.env.PG_DATABASE || 'feishu_bot',
    },
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: intEnv('REDIS_PORT', 6379),
      password: process.env.REDIS_PASSWORD || undefined,
      db: intEnv('REDIS_DB', 0),
    },
    rag: {
      topK: intEnv('RAG_TOP_K', 4),
      historyLimit: intEnv('HISTORY_LIMIT', 6),
      chunkSize: intEnv('CHUNK_SIZE', 300),
      chunkOverlap: intEnv('CHUNK_OVERLAP', 50),
      minScore: floatEnv('RAG_MIN_SCORE', 0),
    },
    logLevel: process.env.LOG_LEVEL || 'info',
  };
}

// 懒加载：import 模块时不立即校验必填项，首次访问 config.xxx 才构造，便于对纯解析函数做单测。
let _config;
export const config = new Proxy({}, {
  get(target, prop) {
    if (!_config) _config = buildConfig();
    return _config[prop];
  },
});

// PG 连接串（按需调用）
export function pgConnectionString() {
  const c = buildConfig();
  return `postgresql://${encodeURIComponent(c.pg.user)}:${encodeURIComponent(
    c.pg.password
  )}@${c.pg.host}:${c.pg.port}/${c.pg.database}`;
}
