import * as Lark from '@larksuiteoapi/node-sdk';
import { callLlm } from './llm.js';
import { buildAnswerCard } from './cards.js';
import { saveConversation } from './base.js';

// 凭证从环境变量读取（见 .env.example），不要硬编码进代码
const client = new Lark.Client({
  appId: process.env.APP_ID,
  appSecret: process.env.APP_SECRET,
});

// 极简多轮上下文：按会话缓存最近消息（进程重启即清空，练习 Demo 用）
const historyMap = new Map(); // chatId -> Array<{role, content}>
// 幂等：记录已处理的 message_id，应对平台超时重推
const processedIds = new Set();

function getSenderId(sender) {
  return sender?.sender_id?.open_id ?? sender?.sender_id?.union_id ?? sender?.sender_id?.user_id ?? 'unknown';
}

function nowText() {
  return new Date().toLocaleString('zh-CN', { hour12: false });
}

const eventDispatcher = new Lark.EventDispatcher({}).register({
  // 接收消息 v2.0：单聊 / 群里 @机器人 都会触发
  'im.message.receive_v1': async (data) => {
    console.log('[事件入站]', JSON.stringify(data).slice(0, 2000));

    try {
      const { message, sender } = data;
      const chatId = message.chat_id;
      const messageId = message.message_id;

      // 幂等去重
      if (processedIds.has(messageId)) {
        console.log('[重复事件，忽略]', messageId);
        return;
      }
      processedIds.add(messageId);

      // content 是 JSON 字符串，需解析；按 msg_type 取文本
      let text = '';
      try {
        const parsed = JSON.parse(message.content);
        text = parsed.text ?? '';
      } catch {
        // 非文本消息（图片/卡片等）可在此按需忽略或另行处理
      }

      console.log('[收到消息]', {
        message_id: messageId,
        msg_type: message.message_type,
        chat_id: chatId,
        sender: getSenderId(sender),
        text,
      });

      if (!text) {
        await client.im.message.create({
          params: { receive_id_type: 'chat_id' },
          data: {
            receive_id: chatId,
            msg_type: 'text',
            content: JSON.stringify({ text: '目前只支持文字消息，发个文字试试～' }),
          },
        });
        return;
      }

      const history = historyMap.get(chatId) ?? [];
      let answer;
      try {
        answer = await callLlm(text, { history });
      } catch (err) {
        console.error('[模型调用失败]', err);
        await client.im.message.create({
          params: { receive_id_type: 'chat_id' },
          data: {
            receive_id: chatId,
            msg_type: 'text',
            content: JSON.stringify({ text: `模型调用失败：${err.message}` }),
          },
        });
        return;
      }

      // 以卡片形式回复（带「有用 / 换一个」按钮）
      const card = buildAnswerCard({ question: text, answer, createdAt: nowText() });
      await client.im.message.create({
        params: { receive_id_type: 'chat_id' },
        data: {
          receive_id: chatId,
          msg_type: 'interactive',
          content: JSON.stringify(card),
        },
      });
      console.log('[已回复卡片]', messageId);

      // 更新本地上下文
      history.push({ role: 'user', content: text });
      history.push({ role: 'assistant', content: answer });
      historyMap.set(chatId, history);

      // 落库到多维表格（失败不影响主流程）
      try {
        await saveConversation(client, {
          question: text,
          answer,
          senderId: getSenderId(sender),
          chatId,
          createdAt: nowText(),
        });
      } catch (err) {
        console.error('[Base 落库失败]', err);
      }
    } catch (err) {
      console.error('[处理消息失败]', err);
    }
  },

  // 卡片按钮回传交互（新版 card.action.trigger，长连接支持）
  'card.action.trigger': async (data) => {
    console.log('[卡片交互]', JSON.stringify(data).slice(0, 2000));

    const action = data?.action?.value?.action;
    const question = data?.action?.value?.question ?? '';

    // 点「有用」：仅弹 toast，不改动卡片
    if (action === 'like') {
      return {
        toast: { type: 'success', content: '已记录，感谢反馈 👍' },
      };
    }

    // 点「换一个回答」：重新调用模型，返回新卡片直接更新原消息卡片
    if (action === 'retry') {
      try {
        const answer = await callLlm(question, { history: [] });
        const card = buildAnswerCard({ question, answer, createdAt: nowText() });

        // 换出来的新回答同样落库（失败不影响卡片更新）
        const senderId = data?.operator?.open_id ?? '';
        const chatId = data?.context?.open_chat_id ?? '';
        try {
          await saveConversation(client, {
            question,
            answer,
            senderId,
            chatId,
            createdAt: nowText(),
          });
        } catch (err) {
          console.error('[Base 落库失败]', err);
        }

        // 卡片 2.0 回调更新原卡片：必须包裹在 { card: { type:'raw', data } } 里
        return { card: { type: 'raw', data: card } };
      } catch (err) {
        console.error('[换一个失败]', err);
        return { toast: { type: 'error', content: `生成失败：${err.message}` } };
      }
    }

    return { toast: { type: 'info', content: '未知操作' } };
  },
});

// 启动自检：打印进程号与配置就绪情况（不打印密钥），便于确认当前加载的是哪份环境
console.log('[启动] 进程 PID =', process.pid);
console.log('[启动] LLM 配置:', process.env.LLM_BASE_URL && process.env.LLM_API_KEY ? '就绪' : '缺失');
console.log('[启动] Base 配置:', process.env.BASE_APP_TOKEN && process.env.BASE_TABLE_ID ? '就绪' : '缺失（不落库）');

// 长连接客户端：与开放平台建立 WebSocket 通道，本地开发无需公网回调地址
const wsClient = new Lark.WSClient({
  appId: process.env.APP_ID,
  appSecret: process.env.APP_SECRET,
  loggerLevel: Lark.LoggerLevel.debug,
});

wsClient.start({ eventDispatcher });
console.log('长连接启动中，等待飞书事件推送…');
