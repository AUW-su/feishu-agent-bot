// Redis 客户端：幂等去重键、缓存与队列底座
import Redis from 'ioredis';
import { config } from '../config.js';
import { logger } from '../logger.js';

export const redis = new Redis({
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
  db: config.redis.db,
  // 单租户小流量：关闭集群模式，保持简单
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 2000),
});

redis.on('error', (err) => logger.error({ err: err.message }, 'Redis 错误'));
redis.on('connect', () => logger.info('Redis 已连接'));

const IDEM_PREFIX = 'idem:msg:';
const IDEM_TTL_SECONDS = 24 * 3600;

/**
 * 标记消息已处理。SET NX 成功返回 true（首次），已存在返回 false（重复）。
 * @param {string} messageId
 */
export async function markProcessed(messageId) {
  const res = await redis.set(`${IDEM_PREFIX}${messageId}`, '1', 'NX', 'EX', IDEM_TTL_SECONDS);
  return res === 'OK';
}

/** 关闭 Redis 连接 */
export async function closeRedis() {
  await redis.quit();
}
