// 反馈数据访问
import { pool } from '../store/db.js';

/**
 * 记录反馈
 * @param {{messageId?:number|null, openId:string, kind:'useful'|'retry'}} fb
 */
export async function addFeedback({ messageId, openId, kind }) {
  await pool.query(
    `INSERT INTO feedback (message_id, open_id, kind) VALUES ($1, $2, $3)`,
    [messageId ?? null, openId, kind]
  );
}
