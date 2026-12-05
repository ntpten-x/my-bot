import { performance } from "node:perf_hooks";
import { writeFileSync } from "node:fs";
import { prisma } from "../src/lib/prisma";
import { getSettings } from "../src/lib/settings";
import { maybeSendScheduledSummary } from "../src/lib/smart/daily";
import { maybeBackupDatabase } from "../src/lib/backup";
import { maybeRunRetention } from "../src/lib/retention";
import { backfillProducts } from "../src/lib/products";
import { processFollowUps } from "../src/lib/automation";
import { maybeBuildScheduledReplyQueue } from "../src/lib/reply-queue";
import { runWatchdog } from "../src/lib/watchdog";

if (!(process.env.DATABASE_URL || "").includes("127.0.0.1:55440")) throw new Error("Refusing non-lab DATABASE_URL");

async function counters() {
  const [row] = await prisma.$queryRaw<Array<{ xact: bigint; commits: bigint; rollbacks: bigint }>>`
    SELECT xact_commit AS xact, xact_commit AS commits, xact_rollback AS rollbacks FROM pg_stat_database WHERE datname=current_database()
  `;
  return { xact: Number(row.xact), rollbacks: Number(row.rollbacks) };
}
function percentile(values: number[], p: number) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? +sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)].toFixed(2) : null;
}
function stats(values: number[]) {
  return { count: values.length, p50: percentile(values, 0.5), p95: percentile(values, 0.95), p99: percentile(values, 0.99), max: values.length ? +Math.max(...values).toFixed(2) : null };
}
async function measure(name: string, fn: () => Promise<unknown>, iterations = 30) {
  const times: number[] = [];
  let tx = 0;
  for (let i = 0; i < iterations; i++) {
    const before = await counters();
    const start = performance.now();
    await fn();
    times.push(performance.now() - start);
    const after = await counters();
    tx += Math.max(0, after.xact - before.xact - 2);
  }
  return { name, ...stats(times), dbTransactions: +(tx / Math.max(1, iterations)).toFixed(2) };
}

await getSettings();
const rows = [];
rows.push(await measure("getSettings", () => getSettings()));
rows.push(await measure("source_list", () => prisma.source.findMany({ where: { enabled: true, type: { in: ["rss", "web_board"] } } })));
rows.push(await measure("maybeSendScheduledSummary", () => maybeSendScheduledSummary()));
rows.push(await measure("maybeBackupDatabase", () => maybeBackupDatabase()));
rows.push(await measure("maybeRunRetention", () => maybeRunRetention()));
rows.push(await measure("backfillProducts", () => backfillProducts()));
rows.push(await measure("processFollowUps", () => processFollowUps()));
rows.push(await measure("maybeBuildScheduledReplyQueue", () => maybeBuildScheduledReplyQueue()));
rows.push(await measure("runWatchdog_first_call", () => runWatchdog(), 1));
rows.push(await measure("runWatchdog_throttled", () => runWatchdog(), 10));
const out = { at: new Date().toISOString(), rows };
writeFileSync(`/tmp/mybot-tick-profile-${Date.now()}.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await prisma.$disconnect();
