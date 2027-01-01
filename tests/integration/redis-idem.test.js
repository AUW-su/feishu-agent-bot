import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { redis, markProcessed, closeRedis } from '../../src/store/redis.js';

const MSG_ID = 'om_test_integration';
const KEY = `idem:msg:${MSG_ID}`;

let connected = false;

before(async () => {
  try {
    await redis.ping();
    connected = true;
  } catch {
    connected = false;
  }
});

after(async () => {
  if (connected) await redis.del(KEY);
  await closeRedis().catch(() => {});
});

test('幂等键首次写入返回 true，重复返回 false', async (t) => {
  if (!connected) return t.skip('Redis 不可用，跳过');
  assert.equal(await markProcessed(MSG_ID), true);
  assert.equal(await markProcessed(MSG_ID), false);
});
