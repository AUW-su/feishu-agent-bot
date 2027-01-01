// 知识库文档与切片数据访问
import { pool } from '../store/db.js';

/**
 * 按 source 定位文档，存在则更新，不存在则创建。返回 docId。
 * @param {{title:string, source:string}} doc
 */
export async function upsertDoc({ title, source }) {
  const existing = await pool.query('SELECT id FROM knowledge_docs WHERE source = $1', [source]);
  if (existing.rows.length) {
    const id = existing.rows[0].id;
    await pool.query('UPDATE knowledge_docs SET title = $2, updated_at = now() WHERE id = $1', [id, title]);
    return id;
  }
  const inserted = await pool.query(
    'INSERT INTO knowledge_docs (title, source) VALUES ($1, $2) RETURNING id',
    [title, source]
  );
  return inserted.rows[0].id;
}

/**
 * 替换某文档的全部切片（先删后插，保证幂等重入库）
 * @param {number} docId
 * @param {Array<{chunkIndex:number, content:string, tokens:number}>} chunks
 */
export async function replaceChunks(docId, chunks) {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM knowledge_chunks WHERE doc_id = $1', [docId]);
    for (const c of chunks) {
      await client.query(
        `INSERT INTO knowledge_chunks (doc_id, chunk_index, content, tokens)
         VALUES ($1, $2, $3, $4)`,
        [docId, c.chunkIndex, c.content, c.tokens]
      );
    }
  } finally {
    client.release();
  }
}

/** 取出全部切片并关联文档标题，供检索层打分 */
export async function listChunksWithDoc() {
  const res = await pool.query(
    `SELECT c.id AS chunk_id, c.doc_id, c.chunk_index, c.content, c.tokens,
            d.title, d.source
     FROM knowledge_chunks c JOIN knowledge_docs d ON d.id = c.doc_id`
  );
  return res.rows;
}

/** 文档清单（管理/排查用） */
export async function listDocs() {
  const res = await pool.query('SELECT id, title, source, created_at FROM knowledge_docs ORDER BY id');
  return res.rows;
}
