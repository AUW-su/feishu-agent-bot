// 消息数据访问
import { pool } from '../store/db.js';

/**
 * 保存一条消息
 * @param {{conversationId:number, openId:string, role:'user'|'assistant', content:string, sources?:unknown}} msg
 * @returns {Promise<{id:number, created_at:string}>}
 */
export async function saveMessage({ conversationId, openId, role, content, sources }) {
  const res = await pool.query(
    `INSERT INTO messages (conversation_id, open_id, role, content, sources)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at`,
    [conversationId, openId, role, content, sources ? JSON.stringify(sources) : null]
  );
  return res.rows[0];
}

/**
 * 取会话最近 N 条历史（按时间升序返回，供模型上下文组装）
 * @param {number} conversationId
 * @param {number} limit
 */
export async function listHistory(conversationId, limit) {
  const res = await pool.query(
    `SELECT role, content, created_at FROM messages
     WHERE conversation_id = $1 ORDER BY id DESC LIMIT $2`,
    [conversationId, limit]
  );
  return res.rows.reverse();
}
