// 检索聚合：从知识库切片打分，返回带来源的命中片段
import { listChunksWithDoc } from '../repo/knowledge.js';
import { rankDocuments } from './bm25.js';
import { tokenize } from './tokenize.js';
import { config } from '../config.js';

/**
 * 检索知识库片段
 * @param {string} query 用户问题
 * @param {number} [k] 返回条数
 * @returns {Promise<Array<{chunkId:number, docId:number, title:string, source:string, chunkIndex:number, content:string, score:number}>>}
 */
export async function retrieve(query, k = config.rag.topK) {
  const rows = await listChunksWithDoc();
  if (!rows.length) return [];

  const docs = rows.map((row) => ({ row, tokens: tokenize(row.content) }));
  const hits = rankDocuments(docs, query, k).filter((h) => h.score >= config.rag.minScore);

  return hits.map((h) => {
    const r = h.doc.row;
    return {
      chunkId: r.chunk_id,
      docId: r.doc_id,
      title: r.title,
      source: r.source,
      chunkIndex: r.chunk_index,
      content: r.content,
      score: Number(h.score.toFixed(4)),
    };
  });
}

/**
 * 把检索结果组装为给模型的上下文文本（含来源标注）
 * @param {Array<ReturnType<typeof retrieve>[number]>} hits
 */
export function buildContext(hits) {
  if (!hits.length) return '';
  return hits
    .map((h, i) => `【资料 ${i + 1}｜来源：${h.title}】\n${h.content}`)
    .join('\n\n');
}
