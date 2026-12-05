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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return +sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)].toFixed(3);
};
const stats = (values, roundTrips) => ({
  count: values.length,
  roundTrips,
  p50: percentile(values, 0.5),
  p95: percentile(values, 0.95),
  p99: percentile(values, 0.99),
  max: +Math.max(...values).toFixed(3),
  mean: +(values.reduce((a, b) => a + b, 0) / values.length).toFixed(3),
});

async function oldRead(rttMs) {
  let cursor = 0;
  const rows = [];
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (cursor < ids.length) {
      const sourceId = ids[cursor++];
      if (rttMs) await sleep(rttMs);
      rows.push(...await db.post.findMany({
        where: { sourceId, OR: [{ postedAt: { gte: since } }, { postedAt: null, createdAt: { gte: since } }] },
        orderBy: [{ postedAt: "desc" }, { createdAt: "desc" }],
        take: 300,
        select: { sourceId: true, externalUrl: true, postedAt: true, createdAt: true, text: true },
      }));
    }
  }));
  return rows;
}

async function newRead(rttMs) {
  if (rttMs) await sleep(rttMs);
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

async function measure(fn, rttMs, roundTrips, n = 15) {
  for (let i = 0; i < 2; i++) await fn(rttMs);
  const values = [];
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    await fn(rttMs);
    values.push(performance.now() - start);
  }
  return stats(values, roundTrips);
}

const oldRows = await oldRead(0);
const newRows = await newRead(0);
const oldHints = buildKnownHints(ids, oldRows);
const newHints = buildKnownHints(ids, newRows);
const parity = ids.every((id) => JSON.stringify(oldHints.get(id)) === JSON.stringify(newHints.get(id)));
const scenarios = [];
for (const rttMs of [0, 172, 317]) {
  scenarios.push({ rttMs, old: await measure(oldRead, rttMs, ids.length), batched: await measure(newRead, rttMs, 1) });
}
const out = { at: now.toISOString(), sources: ids.length, parity, method: "query-boundary RTT simulation against the same lab rows", scenarios };
writeFileSync(`/tmp/mybot-scrape-hints-latency-${Date.now()}.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await db.$disconnect();
