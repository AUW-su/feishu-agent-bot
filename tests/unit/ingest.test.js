import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitChunks } from '../../src/rag/ingest.js';

test('空串返回空切片', () => {
  assert.deepEqual(splitChunks(''), []);
});

test('按固定窗口切片，序号连续且带重叠', () => {
  // size=4, overlap=2 → step=2
  const chunks = splitChunks('abcdefghij', 4, 2);
  assert.equal(chunks.length, 5);
  assert.equal(chunks[0].content, 'abcd');
  assert.equal(chunks[1].content, 'cdef');
  assert.deepEqual(chunks.map((c) => c.chunkIndex), [0, 1, 2, 3, 4]);
});

test('短文本只生成一片', () => {
  const chunks = splitChunks('短文本', 300, 50);
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].content, '短文本');
});
