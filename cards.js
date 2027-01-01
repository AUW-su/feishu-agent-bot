// 消息卡片构造：把 AI 回答以卡片形式发出，卡片内按钮通过 callback 回传交互（card.action.trigger）

/** 极简 Markdown 转义：避免用户输入破坏卡片排版 */
function escapeMd(text = '') {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .trim();
}

/**
 * 构造回答卡片
 * @param {{question:string, answer:string, createdAt?:string}} payload
 * @returns {object} 卡片 JSON（可直接作为 interactive 消息的 content）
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
        {
          tag: 'markdown',
          content: `**你的问题：**\n${escapeMd(question)}`,
        },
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
                  behaviors: [
                    { type: 'callback', value: { action: 'like', question, answer } },
                  ],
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
                  behaviors: [
                    { type: 'callback', value: { action: 'retry', question } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  };
}
