// 异步队列 producer：落库、反馈等慢任务不阻塞回调链路
import { Queue } from 'bullmq';
import { config } from '../config.js';

const connection = {
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
  db: config.redis.db,
};

export const TASK_QUEUE = 'agent-tasks';

export const taskQueue = new Queue(TASK_QUEUE, { connection });

/**
 * 入队任务
 * @param {string} jobName
 * @param {unknown} payload
 * @param {import('bullmq').JobsOptions} [opts]
 */
export async function enqueue(jobName, payload, opts) {
  return taskQueue.add(jobName, payload, {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: true,
    removeOnFail: 50,
    ...opts,
  });
}
