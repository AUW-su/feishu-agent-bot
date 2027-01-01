import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { intEnv, floatEnv } from '../../src/config.js';

const KEYS = ['TEST_INT', 'TEST_FLOAT'];

afterEach(() => {
  for (const k of KEYS) delete process.env[k];
});

test('intEnv：正常值解析为整数', () => {
  process.env.TEST_INT = '12';
  assert.equal(intEnv('TEST_INT', 4), 12);
});

test('intEnv：非法值与未设置回退默认值', () => {
  assert.equal(intEnv('TEST_INT', 4), 4);
  process.env.TEST_INT = 'abc';
  assert.equal(intEnv('TEST_INT', 4), 4);
});

test('floatEnv：未设置回退默认值，不产生 NaN（回归本次阈值 bug）', () => {
  assert.equal(floatEnv('TEST_FLOAT', 0), 0);
});

test('floatEnv：非法值回退默认值', () => {
  process.env.TEST_FLOAT = 'abc';
  assert.equal(floatEnv('TEST_FLOAT', 4), 4);
});

test('floatEnv：正常浮点解析', () => {
  process.env.TEST_FLOAT = '3.5';
  assert.equal(floatEnv('TEST_FLOAT', 0), 3.5);
});
