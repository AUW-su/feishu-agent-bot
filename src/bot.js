// 入口：飞书长连接事件编排（消息问答 + 卡片回调），串联 RAG、落库队列与卡片
import * as Lark from '@larksuiteoapi/node-sdk';
import { config } from './config.js';
import { logger } from './logger.js';
import { callLlm } from './llm.js';
import { buildAnswerCard } from './cards.js';
import { initDb, closeDb } from './store/db.js';
import { markProcessed, closeRedis } from './store/redis.js';
import { upsertUser, getOrCreateConversation } from './repo/conversation.js';
import { listHistory } from './repo/message.js';
import { retrieve, buildContext } from './rag/retrieve.js';
import { enqueue, taskQueue } from './queue/index.js';
import { startWorker } from './queue/worker.js';

const client = new Lark.Client({ appId: config.feishu.appId, appSecret: config.feishu.appSecret });

function getSenderId(sender) {
  return sender?.sender_id?.open_id ?? sender?.sender_id?.union_id ?? sender?.sender_id?.user_id ?? 'unknown';
}

function nowText() {
  return new Date().toLocaleString('zh-CN', { hour12: false });
}

/** 解析消息文本；非文本返回空串 */
function parseText(message) {
  try {
    const parsed = JSON.parse(message.content);
    return parsed.text ?? '';
  } catch {
    return '';
  }
}

/** 把检索命中整理为落库来源结构 */
function toSources(hits) {
  return hits.map((h) => ({ docId: h.docId, title: h.title, chunkIndex: h.chunkIndex }));
}

const eventDispatcher = new Lark.EventDispatcher({}).register({
  // 接收消息：单聊 / 群 @机器人
  'im.message.receive_v1': async (data) => {
    const { message, sender } = data;
    const chatId = message.chat_id;
    const messageId = message.message_id;
    const openId = getSenderId(sender);

    // 幂等去重：重复事件直接忽略
    const first = await markProcessed(messageId);
    if (!first) {
      logger.warn({ messageId }, '[重复事件，忽略]');
      return;
    }

    const text = parseText(message);
    logger.info({ messageId, chatId, openId, text }, '[收到消息]');

    if (!text) {
      await client.im.message.create({
        params: { receive_id_type: 'chat_id' },
        data: {
          receive_id: chatId,
          msg_type: 'text',
          content: JSON.stringify({ text: '目前只支持文字消息，发个文字试试～' }),
        },
      });
      return;
    }

    // 会话与历史
    await upsertUser(openId);
    const conversation = await getOrCreateConversation({ openId, chatId, title: text.slice(0, 40) });
    const history = await listHistory(conversation.id, config.rag.historyLimit);

    // RAG 检索 + 上下文组装
    let hits = [];
    let context = '';
    try {
      hits = await retrieve(text);
      context = buildContext(hits);
    } catch (err) {
      logger.error({ err: err.message }, '知识库检索失败，按普通对话继续');
    }

    let answer;
    try {
      answer = await callLlm({ question: text, history, context });
    } catch (err) {
      logger.error({ err: err.message }, '模型调用失败');
      await client.im.message.create({
        params: { receive_id_type: 'chat_id' },
        data: {
          receive_id: chatId,
          msg_type: 'text',
          content: JSON.stringify({ text: `模型调用失败：${err.message}` }),
        },
      });
      return;
    }

    // 回复卡片
    const card = buildAnswerCard({ question: text, answer, createdAt: nowText() });
    await client.im.message.create({
      params: { receive_id_type: 'chat_id' },
      data: { receive_id: chatId, msg_type: 'interactive', content: JSON.stringify(card) },
    });
    logger.info({ messageId }, '[已回复卡片]');

    // 异步落库问答（失败不影响主流程）
    await enqueue('persist-conversation', {
      openId,
      chatId,
      question: text,
      answer,
      sources: toSources(hits),
    });
  },

  // 卡片按钮回调：3 秒内必须响应，重生成走后台异步
  'card.action.trigger': async (data) => {
    const action = data?.action?.value?.action;
    const question = data?.action?.value?.question ?? '';
    const messageId = data?.context?.open_message_id ?? data?.context?.message_id ?? '';
    const openId = data?.operator?.open_id ?? '';
    const chatId = data?.context?.open_chat_id ?? '';

    if (action === 'like') {
      await enqueue('persist-feedback', { messageId: null, openId, kind: 'useful' });
      return { toast: { type: 'success', content: '已记录，感谢反馈 👍' } };
    }

    if (action === 'retry') {
      // 后台异步：检索 → 重生成 → 落库新答案 → patch 原卡片
      void (async () => {
        try {
          const hits = await retrieve(question).catch(() => []);
          const context = buildContext(hits);
          const answer = await callLlm({ question, context });
          const sources = toSources(hits);
          const card = buildAnswerCard({ question, answer, createdAt: nowText() });

          // 新答案入历史并记录 retry 反馈（关联到新消息）
          await enqueue('persist-retry', { openId, chatId, question, answer, sources });

          if (messageId) {
            await client.im.message.patch({
              path: { message_id: messageId },
              data: { content: JSON.stringify(card) },
            });
            logger.info({ messageId }, '[换一个] 卡片已更新');
          } else {
            logger.warn('未取到 message_id，跳过 patch');
          }
        } catch (err) {
          logger.error({ err: err.message }, '[换一个失败]');
        }
      })();

      return { toast: { type: 'info', content: '正在重新生成…' } };
    }

    return { toast: { type: 'info', content: '未知操作' } };
  },
});

let worker = null;
let wsClient = null;

async function main() {
  await initDb();
  worker = startWorker();

  wsClient = new Lark.WSClient({
    appId: config.feishu.appId,
    appSecret: config.feishu.appSecret,
    loggerLevel: Lark.LoggerLevel.info,
  });

  wsClient.start({ eventDispatcher });
  logger.info('长连接启动中，等待飞书事件推送…');
}

main().catch((err) => {
  logger.error({ err: err.message, stack: err.stack }, '启动失败');
  process.exit(1);
});

// 优雅退出：依次关闭 Worker、队列、Redis、PG，避免连接泄漏
async function shutdown() {
  logger.info('收到退出信号，清理资源…');
  try {
    await worker?.close();
    await taskQueue.close();
    await closeRedis();
    await closeDb();
  } catch (err) {
    logger.error({ err: err.message }, '退出清理异常');
  } finally {
    process.exit(0);
  }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
