import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankDocuments } from '../../src/rag/bm25.js';

const docs = [
  { id: 1, tokens: ['托福', '雅思', '课程'] },
  { id: 2, tokens: ['菜谱', '做饭'] },
  { id: 3, tokens: ['托福', '口语', '听力'] },
];

test('不含查询词的文档得 0 分被过滤', () => {
  const hits = rankDocuments(docs, '托福', 5);
  const ids = hits.map((h) => h.doc.id);
  assert.ok(!ids.includes(2));
  assert.ok(ids.includes(1));
  assert.ok(ids.includes(3));
});

test('结果按分数降序排列', () => {
  const hits = rankDocuments(docs, '托福', 5);
  for (let i = 1; i < hits.length; i += 1) {
    assert.ok(hits[i - 1].score >= hits[i].score);
  }
});

test('按 k 截断返回条数', () => {
  const hits = rankDocuments(docs, '托福', 1);
  assert.equal(hits.length, 1);
});

test('查询为空时返回空', () => {
  assert.deepEqual(rankDocuments(docs, '', 5), []);
});
