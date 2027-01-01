// BM25 打分：基于词频与文档长度的经典相关性排序
import { tokenize } from './tokenize.js';

const K1 = 1.5;
const B = 0.75;

/**
 * 为文档集合构建 BM25 索引
 * @param {Array<{id:unknown, tokens:string[]}>} docs
 */
export function buildIndex(docs) {
  const n = docs.length;
  const df = new Map(); // term -> 文档数
  let totalLen = 0;

  for (const doc of docs) {
    totalLen += doc.tokens.length;
    const seen = new Set(doc.tokens);
    for (const term of seen) df.set(term, (df.get(term) || 0) + 1);
  }
  const avgdl = n > 0 ? totalLen / n : 1;

  return {
    n,
    df,
    avgdl,
    /**
     * 计算单个文档对查询的相关性得分
     * @param {string[]} queryTokens
     * @param {{tokens:string[]}} doc
     */
    score(queryTokens, doc) {
      if (!queryTokens.length || !doc.tokens.length) return 0;
      const tf = new Map();
      for (const t of doc.tokens) tf.set(t, (tf.get(t) || 0) + 1);

      const dl = doc.tokens.length;
      let score = 0;
      const querySet = [...new Set(queryTokens)];

      for (const term of querySet) {
        const f = tf.get(term) || 0;
        if (f === 0) continue;
        const d = this.df.get(term) || 0;
        const idf = Math.log(1 + (this.n - d + 0.5) / (d + 0.5));
        const norm = f * (K1 + 1) / (f + K1 * (1 - B + (B * dl) / this.avgdl));
        score += idf * norm;
      }
      return score;
    },
  };
}

/**
 * 检索排序：返回 top-k 命中文档（带分数），过滤 0 分
 * @param {Array<{id:unknown, tokens:string[]}>} docs
 * @param {string} query
 * @param {number} k
 */
export function rankDocuments(docs, query, k) {
  const queryTokens = tokenize(query);
  if (!docs.length || !queryTokens.length) return [];

  const index = buildIndex(docs);
  return docs
    .map((doc) => ({ doc, score: index.score(queryTokens, doc) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
