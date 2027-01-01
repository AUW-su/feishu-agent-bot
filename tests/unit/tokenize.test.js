import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize } from '../../src/rag/tokenize.js';

test('英文/数字按词切分并转小写', () => {
  assert.deepEqual(tokenize('Hello World 123'), ['hello', 'world', '123']);
});

test('中文生成单字 + 二元 gram', () => {
  const tokens = tokenize('托福');
  assert.ok(tokens.includes('托'));
  assert.ok(tokens.includes('福'));
  assert.ok(tokens.includes('托福'));
});

test('标点与空白被去除', () => {
  const tokens = tokenize('你好，世界！ 测试');
  assert.ok(!tokens.includes('，'));
  assert.ok(!tokens.includes('！'));
  assert.ok(tokens.includes('你好'));
});

test('空串返回空数组', () => {
  assert.deepEqual(tokenize(''), []);
  assert.deepEqual(tokenize(undefined), []);
});
