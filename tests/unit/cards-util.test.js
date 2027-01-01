import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeMd } from '../../src/cards-util.js';

test('转义 & < > 特殊字符', () => {
  assert.equal(escapeMd('A & B < C > D'), 'A &amp; B &lt; C &gt; D');
});

test('去除首尾空白', () => {
  assert.equal(escapeMd('  你好  '), '你好');
});

test('空输入返回空串', () => {
  assert.equal(escapeMd(), '');
  assert.equal(escapeMd(null), 'null');
});
