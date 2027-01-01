// PostgreSQL 连接池与建表初始化
import pg from 'pg';
import { config } from '../config.js';
import { logger } from '../logger.js';

const { Pool } = pg;

export const pool = new Pool({
  host: config.pg.host,
  port: config.pg.port,
  user: config.pg.user,
  password: config.pg.password,
  database: config.pg.database,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  open_id     text PRIMARY KEY,
  name        text,
  first_seen  timestamptz NOT NULL DEFAULT now(),
  last_active timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conversations (
  id         bigserial PRIMARY KEY,
  open_id    text NOT NULL,
  chat_id    text NOT NULL,
  title      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_conversations_open_chat ON conversations(open_id, chat_id);

CREATE TABLE IF NOT EXISTS messages (
  id              bigserial PRIMARY KEY,
  conversation_id bigint NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  open_id         text NOT NULL,
  role            text NOT NULL CHECK (role IN ('user', 'assistant')),
  content         text NOT NULL,
  sources         jsonb,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, id);

CREATE TABLE IF NOT EXISTS knowledge_docs (
  id         bigserial PRIMARY KEY,
  title      text NOT NULL,
  source     text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id          bigserial PRIMARY KEY,
  doc_id      bigint NOT NULL REFERENCES knowledge_docs(id) ON DELETE CASCADE,
  chunk_index int NOT NULL,
  content     text NOT NULL,
  tokens      int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_chunks_doc ON knowledge_chunks(doc_id);

CREATE TABLE IF NOT EXISTS feedback (
  id         bigserial PRIMARY KEY,
  message_id bigint REFERENCES messages(id) ON DELETE SET NULL,
  open_id    text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('useful', 'retry')),
  created_at timestamptz NOT NULL DEFAULT now()
);
`;

/** 初始化数据库：建表（幂等）。连接失败抛出，由上层决定降级或退出。 */
export async function initDb() {
  await pool.query(SCHEMA_SQL);
  logger.info('PostgreSQL 初始化完成，数据表已就绪');
}

/** 健康检查：执行一次 SELECT 1 */
export async function pingDb() {
  await pool.query('SELECT 1');
}

/** 关闭连接池（进程退出时调用） */
export async function closeDb() {
  await pool.end();
}
