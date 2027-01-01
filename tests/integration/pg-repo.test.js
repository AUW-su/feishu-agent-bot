import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool, initDb, closeDb } from '../../src/store/db.js';
import { upsertUser, getOrCreateConversation } from '../../src/repo/conversation.js';
import { saveMessage, listHistory } from '../../src/repo/message.js';

const OPEN_ID = 'ou_test_integration';
const CHAT_ID = 'oc_test_integration';

let connected = false;

before(async () => {
  try {
    await initDb();
    await pool.query('SELECT 1');
    connected = true;
  } catch (err) {
    connected = false;
  }
});

after(async () => {
  if (connected) {
    await pool.query('DELETE FROM messages WHERE open_id = $1', [OPEN_ID]);
    await pool.query('DELETE FROM conversations WHERE open_id = $1', [OPEN_ID]);
    await pool.query('DELETE FROM users WHERE open_id = $1', [OPEN_ID]);
  }
  await closeDb().catch(() => {});
});

test('用户/会话/消息写入后，历史按时间升序读取', async (t) => {
  if (!connected) return t.skip('PostgreSQL 不可用，跳过');

  await upsertUser(OPEN_ID);
  const conv = await getOrCreateConversation({ openId: OPEN_ID, chatId: CHAT_ID, title: '集成测试' });
  await saveMessage({ conversationId: conv.id, openId: OPEN_ID, role: 'user', content: '问题 A' });
  await saveMessage({ conversationId: conv.id, openId: OPEN_ID, role: 'assistant', content: '回答 A' });

  const history = await listHistory(conv.id, 10);
  assert.equal(history.length, 2);
  assert.equal(history[0].role, 'user');
  assert.equal(history[0].content, '问题 A');
  assert.equal(history[1].role, 'assistant');
  assert.equal(history[1].content, '回答 A');
});

test('重复取会话返回同一会话', async (t) => {
  if (!connected) return t.skip('PostgreSQL 不可用，跳过');
  const c1 = await getOrCreateConversation({ openId: OPEN_ID, chatId: CHAT_ID });
  const c2 = await getOrCreateConversation({ openId: OPEN_ID, chatId: CHAT_ID });
  assert.equal(c1.id, c2.id);
});
