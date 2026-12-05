import { Prisma, PrismaClient } from "@prisma/client";
import { performance } from "node:perf_hooks";
import { writeFileSync } from "node:fs";
import { buildKnownHints } from "../src/lib/scrape-hints.ts";

if (!(process.env.DATABASE_URL || "").includes("127.0.0.1:55440")) throw new Error("Refusing non-lab DATABASE_URL");
const db = new PrismaClient();
const now = new Date();
const since = new Date(now.getTime() - 24 * 3600_000);
const sources = await db.source.findMany({ where: { type: "facebook_group", enabled: true }, select: { id: true } });
const ids = sources.slice(0, 14).map((row) => row.id);
if (ids.length !== 14) throw new Error(`Need 14 lab sources, found ${ids.length}`);

async function oldRead() {
  return Promise.all(ids.map((sourceId) => db.post.findMany({
    where: { sourceId, OR: [{ postedAt: { gte: since } }, { postedAt: null, createdAt: { gte: since } }] },
    orderBy: [{ postedAt: "desc" }, { createdAt: "desc" }],
    take: 300,
    select: { sourceId: true, externalUrl: true, postedAt: true, createdAt: true, text: true },
  })));
}
async function newRead() {
  const sinceUtc = since.toISOString();
  return db.$queryRaw`
    SELECT post."sourceId", post."externalUrl", post."postedAt", post."createdAt", post."text"
    FROM unnest(ARRAY[${Prisma.join(ids)}]::text[]) WITH ORDINALITY AS due("sourceId", ordinal)
    CROSS JOIN LATERAL (
      SELECT p."sourceId", p."externalUrl", p."postedAt", p."createdAt", p."text"
      FROM "Post" p
      WHERE p."sourceId" = due."sourceId"
        AND (p."postedAt" >= ${sinceUtc}::timestamp
          OR (p."postedAt" IS NULL AND p."createdAt" >= ${sinceUtc}::timestamp))
      ORDER BY p."postedAt" DESC, p."createdAt" DESC
      LIMIT 300
    ) post
    ORDER BY due.ordinal, post."postedAt" DESC, post."createdAt" DESC
  `;
}
function percentile(values, p) {
  const sorted = values.sort((a, b) => a - b);
  return +sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)].toFixed(3);
}
function stats(values, roundTrips) {
  return { count: values.length, roundTrips, p50: percentile(values, 0.5), p95: percentile(values, 0.95), p99: percentile(values, 0.99), max: +Math.max(...values).toFixed(3), mean: +(values.reduce((a, b) => a + b, 0) / values.length).toFixed(3) };
}
async function measure(fn, roundTrips, n = 50) {
  for (let i = 0; i < 5; i++) await fn();
  const values = [];
  for (let i = 0; i < n; i++) { const start = performance.now(); await fn(); values.push(performance.now() - start); }
  return stats(values, roundTrips);
}
const oldRows = (await oldRead()).flat();
const newRows = await newRead();
const oldHints = buildKnownHints(ids, oldRows);
const newHints = buildKnownHints(ids, newRows);
const parity = ids.every((id) => JSON.stringify(oldHints.get(id)) === JSON.stringify(newHints.get(id)));
const out = {
  at: now.toISOString(), sources: ids.length,
  parity,
  rows: { old: oldRows.length, new: newRows.length },
  oldPerSourceQueries: await measure(oldRead, ids.length),
  newBatchedQuery: await measure(newRead, 1),
};
writeFileSync(`/tmp/mybot-scrape-hints-benchmark-${Date.now()}.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await db.$disconnect();
