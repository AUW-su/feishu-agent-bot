// 分词：英文/数字按词，中文按单字 + 二元 gram；统一小写、去标点空白
const EN_WORD = /[a-z0-9_]+/g;
const CN_SEGMENT = /[\u4e00-\u9fa5]+/g;

/**
 * 把文本切分为检索 token 数组
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  const lower = String(text ?? '').toLowerCase();
  const tokens = [];

  const en = lower.match(EN_WORD) || [];
  tokens.push(...en);

  const cnSegments = lower.match(CN_SEGMENT) || [];
  for (const seg of cnSegments) {
    for (let i = 0; i < seg.length; i += 1) {
      tokens.push(seg[i]);
      if (i + 1 < seg.length) tokens.push(seg.slice(i, i + 2));
    }
  }

  return tokens.filter(Boolean);
}
