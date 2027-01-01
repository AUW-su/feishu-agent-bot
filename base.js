// 多维表格（Base）落库：把每轮问答写入一张数据表；未配置 app_token / table_id 时静默跳过
const APP_TOKEN = process.env.BASE_APP_TOKEN;
const TABLE_ID = process.env.BASE_TABLE_ID;

/**
 * 新增一条问答记录
 * @param {import('@larksuiteoapi/node-sdk').Client} client 已初始化的飞书 SDK 客户端
 * @param {{question:string, answer:string, senderId?:string, chatId?:string, createdAt:string}} record
 * @returns {Promise<string|null>} 成功返回 record_id；未配置/跳过返回 null
 */
export async function saveConversation(client, record) {
  if (!APP_TOKEN || !TABLE_ID) {
    console.log('[Base] 未配置 BASE_APP_TOKEN / BASE_TABLE_ID，跳过落库');
    return null;
  }

  const resp = await client.bitable.appTableRecord.create({
    // URL 路径占位符 :app_token / :table_id 必须放 path，不能放 params（params 是 query string）
    path: { app_token: APP_TOKEN, table_id: TABLE_ID },
    data: {
      fields: {
        问题: record.question,
        回答: record.answer,
        发送人: record.senderId ?? '',
        会话: record.chatId ?? '',
        时间: record.createdAt,
      },
    },
  });

  const recordId = resp?.data?.record?.record_id ?? resp?.data?.record_id;
  console.log('[Base] 落库成功，record_id =', recordId);
  return recordId ?? null;
}
