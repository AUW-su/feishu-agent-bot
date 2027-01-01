// 知识库入库：文本切片 + 写库（幂等，按 source 覆盖旧切片）
import { upsertDoc, replaceChunks } from '../repo/knowledge.js';
import { config } from '../config.js';

/**
 * 按长度阈值滑窗切片，保留重叠字符
 * @param {string} text
 * @param {number} size
 * @param {number} overlap
 */
export function splitChunks(text, size = config.rag.chunkSize, overlap = config.rag.chunkOverlap) {
  const clean = String(text ?? '').replace(/\r/g, '').trim();
  if (!clean) return [];

  const step = Math.max(1, size - overlap);
  const chunks = [];
  let i = 0;
  while (i < clean.length) {
    const slice = clean.slice(i, i + size).trim();
    if (slice) chunks.push({ chunkIndex: chunks.length, content: slice, tokens: slice.length });
    i += step;
  }
  return chunks;
}

/**
 * 入库一篇文档
 * @param {{title:string, source:string, content:string}} doc
 * @returns {Promise<{docId:number, chunkCount:number}>}
 */
export async function ingestDocument({ title, source, content }) {
  const chunks = splitChunks(content);
  const docId = await upsertDoc({ title, source });
  await replaceChunks(docId, chunks);
  return { docId, chunkCount: chunks.length };
}
