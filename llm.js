// LLM 调用：OpenAI 兼容的 chat/completions 接口（不依赖额外 SDK，用 Node 全局 fetch）
const BASE_URL = process.env.LLM_BASE_URL;
const API_KEY = process.env.LLM_API_KEY;
const MODEL = process.env.LLM_MODEL;

const SYSTEM_PROMPT =
  '你是飞书机器人「三顺测试应用」，面向用户做简洁中文解答。要求：口语化、条理清楚，控制在 300 字以内；不知道就直说，不编造。';

/**
 * 调用大模型生成回答
 * @param {string} userText 用户当前输入
 * @param {{history?: Array<{role:string,content:string}>}} opts 历史消息（可选）
 * @returns {Promise<string>} 模型回复文本
 */
export async function callLlm(userText, { history = [] } = {}) {
  if (!BASE_URL || !API_KEY) {
    throw new Error('未配置 LLM_BASE_URL / LLM_API_KEY，无法调用模型');
  }

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    // 只保留最近 6 条历史，避免上下文过长
    ...history.slice(-6),
    { role: 'user', content: userText },
  ];

  const resp = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      max_tokens: 600,
      temperature: 0.7,
    }),
    // 20s 超时，避免长连接回调被飞书 3s 上限卡住（这里只是后台等待，回复另走 API）
    signal: AbortSignal.timeout(20000),
  });

  if (!resp.ok) {
    const detail = (await resp.text()).slice(0, 300);
    throw new Error(`LLM HTTP ${resp.status}: ${detail}`);
  }

  const data = await resp.json();
  const content = data.choices?.[0]?.message?.content?.trim();
  return content || '（模型未返回内容，请换个问法再试试）';
}
