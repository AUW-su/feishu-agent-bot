// 队列 Worker：异步落库问答与反馈，失败重试不阻塞主链路
import { Worker } from 'bullmq';
import { config } from '../config.js';
import { logger } from '../logger.js';
import { upsertUser, getOrCreateConversation, touchConversation } from '../repo/conversation.js';
import { saveMessage } from '../repo/message.js';
import { addFeedback } from '../repo/feedback.js';

const connection = {
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
  db: config.redis.db,
};

/**
 * 持久化一轮问答（用户问 + 助手答）
 */
async function persistConversation(payload) {
  const { openId, chatId, question, answer, sources } = payload;
  await upsertUser(openId);
  const conversation = await getOrCreateConversation({
    openId,
    chatId,
    title: question.slice(0, 40),
  });

  await saveMessage({ conversationId: conversation.id, openId, role: 'user', content: question });
  const ans = await saveMessage({
    conversationId: conversation.id,
    openId,
    role: 'assistant',
    content: answer,
    sources,
  });
  await touchConversation(conversation.id, question.slice(0, 40));
  return ans.id;
}

/**
 * 持久化「换一个回答」的重生成答案：作为同会话新一条 assistant 消息，
 * 并把 retry 反馈关联到该消息，保证历史上下文与反馈可回溯。
 */
async function persistRetry(payload) {
  const { openId, chatId, question, answer, sources } = payload;
  await upsertUser(openId);
  const conversation = await getOrCreateConversation({
    openId,
    chatId,
    title: question.slice(0, 40),
  });
  const ans = await saveMessage({
    conversationId: conversation.id,
    openId,
    role: 'assistant',
    content: answer,
    sources,
  });
  await addFeedback({ messageId: ans.id, openId, kind: 'retry' });
  return ans.id;
}

/** 启动 Worker，返回实例便于关闭 */
export function startWorker() {
  const worker = new Worker(
    'agent-tasks',
    async (job) => {
      switch (job.name) {
        case 'persist-conversation':
          return persistConversation(job.data);
        case 'persist-retry':
          return persistRetry(job.data);
        case 'persist-feedback':
          return addFeedback(job.data);
        default:
          logger.warn({ jobName: job.name }, '未知队列任务');
      }
    },
    { connection, concurrency: 4 }
  );

  worker.on('completed', (job) => logger.info({ jobName: job.name, id: job.id }, '任务完成'));
  worker.on('failed', (job, err) => logger.error({ jobName: job.name, id: job.id, err: err.message }, '任务失败'));

  return worker;
}
