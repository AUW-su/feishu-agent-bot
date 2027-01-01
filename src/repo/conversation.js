// 会话与用户数据访问
import { pool } from '../store/db.js';

/**
 * 登记/更新用户活跃时间
 * @param {string} openId
 * @param {string} [name]
 */
export async function upsertUser(openId, name) {
  await pool.query(
    `INSERT INTO users (open_id, name)
     VALUES ($1, $2)
     ON CONFLICT (open_id) DO UPDATE SET name = COALESCE($2, users.name), last_active = now()`,
    [openId, name || null]
  );
}

/**
 * 取最近会话；不存在则创建。按 open_id + chat_id 定位。
 * @param {{openId:string, chatId:string, title?:string}} param
 */
export async function getOrCreateConversation({ openId, chatId, title }) {
  const found = await pool.query(
    'SELECT * FROM conversations WHERE open_id = $1 AND chat_id = $2 ORDER BY updated_at DESC LIMIT 1',
    [openId, chatId]
  );
  if (found.rows.length) return found.rows[0];

  const inserted = await pool.query(
    `INSERT INTO conversations (open_id, chat_id, title)
     VALUES ($1, $2, $3) RETURNING *`,
    [openId, chatId, title || null]
  );
  return inserted.rows[0];
}

/** 更新会话标题与最后活跃时间 */
export async function touchConversation(conversationId, title) {
  await pool.query(
    `UPDATE conversations SET title = COALESCE($2, title), updated_at = now() WHERE id = $1`,
    [conversationId, title || null]
  );
}
