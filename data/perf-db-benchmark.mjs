import { PrismaClient } from "@prisma/client";
import { performance } from "node:perf_hooks";
import { writeFileSync } from "node:fs";

const url = process.env.DATABASE_URL || "";
if (!url.includes("127.0.0.1:55440")) throw new Error("Refusing non-lab DATABASE_URL");
const db = new PrismaClient();
const iterations = Number(process.env.PERF_DB_N || 200);

function percentile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? +sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)].toFixed(3) : null;
}
function stats(values, errors = 0) {
  return {
    count: values.length, errors,
    p50: percentile(values, 0.5), p95: percentile(values, 0.95), p99: percentile(values, 0.99),
    max: values.length ? +Math.max(...values).toFixed(3) : null,
    mean: values.length ? +(values.reduce((a, b) => a + b, 0) / values.length).toFixed(3) : null,
  };
}
async function measure(fn) {
  const start = performance.now();
  await fn();
  return performance.now() - start;
}
async function sequential(name, fn, n = iterations) {
  for (let i = 0; i < 20; i++) await fn();
  const values = [];
  let errors = 0;
  for (let i = 0; i < n; i++) {
    try { values.push(await measure(fn)); } catch { errors++; }
  }
  return { name, ...stats(values, errors) };
}
async function concurrent(name, fn, concurrency, total) {
  let index = 0; const values = []; let errors = 0;
  async function worker() {
    while (index < total) {
      index++;
      try { values.push(await measure(fn)); } catch { errors++; }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return { name, concurrency, ...stats(values, errors) };
}
async function explain(name, sql) {
  const [row] = await db.$queryRawUnsafe(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`);
  const plan = row["QUERY PLAN"][0];
  return { name, planningMs: plan["Planning Time"], executionMs: plan["Execution Time"], plan: plan.Plan["Node Type"], rows: plan.Plan["Actual Rows"], loops: plan.Plan["Actual Loops"] };
}

const feedSql = `SELECT id,text FROM "Post" WHERE "isAd"=false AND "forbiddenHit"=false AND dismissed=false AND "duplicateOfId" IS NULL ORDER BY "sortAt" DESC NULLS LAST,"createdAt" DESC,id ASC LIMIT 30`;
const searchSql = `SELECT id FROM "Post" WHERE "isAd"=false AND "forbiddenHit"=false AND dismissed=false AND "duplicateOfId" IS NULL AND (text ILIKE '%JBL%' OR "normalizedText" ILIKE '%jbl%' OR "authorName" ILIKE '%jbl%') ORDER BY "isAd" ASC,score DESC,"createdAt" DESC,id ASC LIMIT 30`;
const countSql = `SELECT count(*) FROM "Post" WHERE "isAd"=false AND "forbiddenHit"=false AND dismissed=false AND "duplicateOfId" IS NULL AND (text ILIKE '%JBL%' OR "normalizedText" ILIKE '%jbl%' OR "authorName" ILIKE '%jbl%')`;
const activeFeedSql = `SELECT p.id,p.text FROM "Post" p JOIN "Source" s ON s.id=p."sourceId" WHERE s.enabled=true AND p."isAd"=false AND p."forbiddenHit"=false AND p.dismissed=false AND p."duplicateOfId" IS NULL ORDER BY p."sortAt" DESC NULLS LAST,p."createdAt" DESC,p.id ASC LIMIT 30`;

const rows = [];
rows.push(await sequential("prisma_feed_page", () => db.post.findMany({ where: { isAd: false, forbiddenHit: false, dismissed: false, duplicateOfId: null }, orderBy: [{ sortAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }, { id: "asc" }], take: 30, select: { id: true, text: true, score: true } })));
rows.push(await sequential("raw_active_feed_page", () => db.$queryRawUnsafe(activeFeedSql)));
rows.push(await sequential("raw_keyword_search_count", () => db.$queryRawUnsafe(countSql)));
rows.push(await sequential("raw_keyword_search_page", () => db.$queryRawUnsafe(searchSql)));
rows.push(await sequential("stats_single_count", () => db.post.count({ where: { isRead: false, isAd: false, forbiddenHit: false } })));
rows.push(await sequential("settings_read_map", () => db.setting.findMany()));
rows.push(await sequential("source_list", () => db.source.findMany({ where: { enabled: true } })));

let maxConnections = 0;
let maxActive = 0;
const sampler = setInterval(async () => {
  try {
    const [row] = await db.$queryRawUnsafe(`SELECT count(*)::int AS connections, count(*) FILTER (WHERE state='active')::int AS active FROM pg_stat_activity WHERE datname=current_database()`);
    maxConnections = Math.max(maxConnections, row.connections);
    maxActive = Math.max(maxActive, row.active);
  } catch {}
}, 25);

const pool = [];
for (const concurrency of [1, 5, 10, 20]) {
  pool.push(await concurrent("feed_page", () => db.post.findMany({ where: { isAd: false, forbiddenHit: false, dismissed: false, duplicateOfId: null }, orderBy: [{ sortAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }, { id: "asc" }], take: 30, select: { id: true, text: true, score: true } }), concurrency, concurrency === 1 ? 50 : 100));
}

const explained = [];
for (const [name, sql] of [["feed", feedSql], ["active_feed", activeFeedSql], ["search_count", countSql], ["search_page", searchSql]]) {
  try { explained.push(await explain(name, sql)); } catch (error) { explained.push({ name, error: String(error).slice(0, 200) }); }
}
clearInterval(sampler);

const out = { at: new Date().toISOString(), iterations, sequential: rows, concurrency: pool, pgStatActivity: { maxConnections, maxActive }, explain: explained };
writeFileSync(`/tmp/mybot-db-benchmark-${Date.now()}.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await db.$disconnect();
