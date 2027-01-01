// 结构化日志：pino JSON 输出，支持按上下文绑定子日志
import pino from 'pino';
import { config } from './config.js';

export const logger = pino({
  level: config.logLevel,
  base: { app: 'feishu-agent-bot' },
  timestamp: pino.stdTimeFunctions.isoTime,
});

/**
 * 生成带上下文标识的子日志
 * @param {Record<string, unknown>} bindings
 */
export function childLogger(bindings) {
  return logger.child(bindings);
}
