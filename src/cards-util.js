/** 极简 Markdown 转义：避免用户输入破坏卡片排版 */
export function escapeMd(text = '') {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .trim();
}
