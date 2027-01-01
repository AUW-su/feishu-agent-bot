// LLM 调用：OpenAI 兼容 chat/completions，超时控制与错误兜底
import { config } from './config.js';
import { logger } from './logger.js';

const BASE_SYSTEM_PROMPT =
  '你是教育培训机构的课程咨询助手，面向学员与家长做简洁中文解答。要求：口语化、条理清楚，控制在 300 字以内；' +
  '优先依据下方提供的课程、报名缴费、退费转班、师资班型等参考资料作答；资料不足时明确说明，' +
  '不要编造价格、优惠承诺或政策条款；可在结尾标注引用的资料来源。';

/**
 * 调用大模型生成回答
 * @param {{question:string, history?:Array<{role:string,content:string}>, context?:string}} param
 * @returns {Promise<string>}
 */
export async function callLlm({ question, history = [], context = '' }) {
  const messages = [{ role: 'system', content: BASE_SYSTEM_PROMPT }];

  if (context) {
    messages.push({ role: 'system', content: `参考资料：\n${context}` });
  }

  // 只保留最近若干条历史，避免上下文过长
  messages.push(...history.slice(-config.rag.historyLimit));
  messages.push({ role: 'user', content: question });

  let resp;
  try {
    resp = await fetch(`${config.llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.llm.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.llm.model,
        messages,
        max_tokens: config.llm.maxTokens,
        temperature: 0.7,
      }),
      signal: AbortSignal.timeout(config.llm.timeoutMs),
    });
  } catch (err) {
    logger.error({ err: err.message }, 'LLM 请求异常');
    throw new Error(`模型请求失败：${err.message}`);
  }

  if (!resp.ok) {
    const detail = (await resp.text()).slice(0, 300);
    throw new Error(`LLM HTTP ${resp.status}: ${detail}`);
  }

  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content?.trim();
  return content || '（模型未返回内容，请换个问法再试试）';
}
