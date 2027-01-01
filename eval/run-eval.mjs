// 离线评测脚本：默认只跑检索层指标（Recall@k / MRR）；加 --with-llm 追加生成层规则校验。
// 用法：
//   npm run eval                # 仅检索层，不调用模型、不烧 token
//   npm run eval -- --with-llm  # 检索 + 生成层要点覆盖 / 违规词校验
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDb, closeDb } from '../src/store/db.js';
import { retrieve, buildContext } from '../src/rag/retrieve.js';
import { callLlm } from '../src/llm.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SET_FILE = path.join(__dirname, 'eval-set.jsonl');
const WITH_LLM = process.argv.includes('--with-llm');

const rows = fs
  .readFileSync(SET_FILE, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));

function hitExpected(hits, expectedDocs) {
  return expectedDocs.some((exp) => hits.some((h) => h.title.includes(exp)));
}

function firstRank(hits, expectedDocs) {
  const idx = hits.findIndex((h) => expectedDocs.some((exp) => h.title.includes(exp)));
  return idx === -1 ? 0 : idx + 1;
}

await initDb();
const results = [];

for (const item of rows) {
  const hits = await retrieve(item.question);
  const expected = item.expectedDocs || [];
  const hit = hitExpected(hits, expected);
  const rank = firstRank(hits, expected);
  const mrr = rank ? 1 / rank : 0;

  let gen = null;
  if (WITH_LLM) {
    const context = buildContext(hits);
    const answer = await callLlm({ question: item.question, history: [], context });
    const must = item.mustContain || [];
    const covered = must.filter((k) => answer.includes(k));
    gen = {
      answer,
      coverRate: must.length ? covered.length / must.length : null,
      violated: (item.mustNotContain || []).filter((k) => answer.includes(k)),
    };
  }

  results.push({
    topic: item.topic,
    question: item.question,
    hit,
    rank,
    mrr: Number(mrr.toFixed(3)),
    top: hits[0]?.title ?? '无命中',
    gen,
  });
}

await closeDb();

// 逐条明细（检索层）
console.table(
  results.map((r) => ({
    主题: r.topic,
    问题: r.question,
    命中: r.hit ? '✅' : '❌',
    排名: r.rank || '-',
    MRR: r.mrr,
    首要来源: r.top,
  }))
);

const n = results.length;
const hitCount = results.filter((r) => r.hit).length;
const mrrAvg = results.reduce((s, r) => s + r.mrr, 0) / n;
console.log(`\n=== 检索层汇总 ===`);
console.log(`命中率 Recall@k：${hitCount}/${n} = ${((hitCount / n) * 100).toFixed(1)}%`);
console.log(`平均 MRR：${mrrAvg.toFixed(3)}`);

if (WITH_LLM) {
  const genRows = results.filter((r) => r.gen);
  const covered = genRows.filter((r) => r.gen.coverRate == null || r.gen.coverRate === 1).length;
  const violated = genRows.filter((r) => r.gen.violated.length > 0);
  const rates = genRows.map((r) => r.gen.coverRate).filter((x) => x != null);
  const avgCover = rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null;
  console.log(`\n=== 生成层汇总 ===`);
  console.log(`要点全覆盖：${covered}/${genRows.length}`);
  if (avgCover != null) console.log(`平均要点覆盖率：${(avgCover * 100).toFixed(1)}%`);
  console.log(`含违规/越界词：${violated.length} 条`);
  for (const r of violated) console.log(`  ❌ ${r.question} → ${r.gen.violated.join(', ')}`);
}

// 检索层有未命中时以非零退出，便于 CI 卡口
if (hitCount < n) process.exitCode = 1;
