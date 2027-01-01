// 消息卡片构造：AI 回答卡片 + 「有用 / 换一个」回调按钮
import { escapeMd } from './cards-util.js';

/**
 * 构造回答卡片（2.0 结构）
 * @param {{question:string, answer:string, createdAt?:string}} payload
 * @returns {object} 可直接作为 interactive 消息 content 的卡片 JSON
 */
export function buildAnswerCard({ question, answer, createdAt }) {
  return {
    schema: '2.0',
    // update_multi: true 表示共享卡片，patch 更新后对所有接收者可见
    config: { update_multi: true },
    header: {
      title: { tag: 'plain_text', content: '🤖 AI 回答' },
      subtitle: createdAt ? { tag: 'plain_text', content: createdAt } : undefined,
      template: 'blue',
    },
    body: {
      elements: [
        { tag: 'markdown', content: `**你的问题：**\n${escapeMd(question)}` },
        { tag: 'hr' },
        { tag: 'markdown', content: answer },
        {
          tag: 'column_set',
          horizontal_spacing: '8px',
          columns: [
            {
              tag: 'column',
              width: 'weighted',
              weight: 1,
              elements: [
                {
                  tag: 'button',
                  text: { tag: 'plain_text', content: '👍 有用' },
                  type: 'primary',
                  behaviors: [{ type: 'callback', value: { action: 'like', question, answer } }],
                },
              ],
            },
            {
              tag: 'column',
              width: 'weighted',
              weight: 1,
              elements: [
                {
                  tag: 'button',
                  text: { tag: 'plain_text', content: '🔄 换一个回答' },
                  type: 'default',
                  behaviors: [{ type: 'callback', value: { action: 'retry', question } }],
                },
              ],
            },
          ],
        },
      ],
    },
  };
}
