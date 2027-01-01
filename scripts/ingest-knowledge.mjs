// 命令行知识库入库：node --env-file=.env scripts/ingest-knowledge.mjs [文件或目录]
// 默认读取 ./knowledge 目录，支持 .md / .txt
import fs from 'node:fs';
import path from 'node:path';
import { initDb } from '../src/store/db.js';
import { ingestDocument } from '../src/rag/ingest.js';
import { listDocs } from '../src/repo/knowledge.js';
import { logger } from '../src/logger.js';

const ROOT = process.argv[2] || './knowledge';
const EXT = ['.md', '.txt'];

function collectFiles(target) {
  const stat = fs.statSync(target);
  if (stat.isFile()) return [target];
  const out = [];
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(full));
    else if (EXT.includes(path.extname(entry.name).toLowerCase())) out.push(full);
  }
  return out;
}

async function main() {
  await initDb();

  if (!fs.existsSync(ROOT)) {
    logger.warn({ ROOT }, '入库目标不存在，跳过');
    return;
  }

  const files = collectFiles(ROOT);
  logger.info({ count: files.length }, '待入库文档');

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const title = path.basename(file, path.extname(file));
    const { docId, chunkCount } = await ingestDocument({ title, source: file, content });
    logger.info({ docId, title, chunkCount }, '入库完成');
  }

  const docs = await listDocs();
  logger.info({ totalDocs: docs.length }, '当前知识库文档清单');
  console.table(docs.map((d) => ({ id: d.id, title: d.title, source: d.source })));
}

main().catch((err) => {
  logger.error({ err: err.message, stack: err.stack }, '入库失败');
  process.exit(1);
});
