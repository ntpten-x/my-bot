import { performance } from "node:perf_hooks";
import { prisma } from "../src/lib/prisma";
import { captureText, PREFIX_DUP_MIN } from "../src/lib/pipeline/capture";

if (!(process.env.DATABASE_URL || "").includes("127.0.0.1:55440")) {
  throw new Error("Refusing non-lab DATABASE_URL");
}

const roots = await prisma.post.findMany({
  where: { duplicateOfId: null },
  orderBy: { createdAt: "desc" },
  take: 40,
  select: { id: true, sourceId: true, text: true, createdAt: true },
});
const sourceIds = [...new Set(roots.map((post) => post.sourceId))];
const times = roots.map((post) => post.createdAt.getTime());
const windowMs = 24 * 3_600_000;
const candidates = await prisma.post.findMany({
  where: {
    duplicateOfId: null,
    sourceId: { in: sourceIds },
    createdAt: { gte: new Date(Math.min(...times) - windowMs), lte: new Date(Math.max(...times) + windowMs) },
  },
  select: { id: true, sourceId: true, text: true },
  orderBy: { createdAt: "desc" },
  take: 2_000,
});

const started = performance.now();
const groups = new Map<string, { size: number; comparisons: number }>();
for (const post of candidates) {
  const text = captureText(post.text);
  if (text.length < PREFIX_DUP_MIN) continue;
  const key = `${post.sourceId}:${text.slice(0, PREFIX_DUP_MIN)}`;
  const row = groups.get(key) ?? { size: 0, comparisons: 0 };
  row.size += 1;
  groups.set(key, row);
}
const normalizedMs = +(performance.now() - started).toFixed(2);
const rootSource = roots[0]?.sourceId;
const rootKeys = new Set(roots.map((post) => `${post.sourceId}:${captureText(post.text).slice(0, PREFIX_DUP_MIN)}`));
const rootGroups = [...groups.entries()].filter(([key]) => rootKeys.has(key));
for (const [, row] of groups) row.comparisons = row.size * row.size;
const allComparisons = [...groups.values()].reduce((sum, row) => sum + row.comparisons, 0);
const rootComparisons = rootGroups.reduce((sum, [, row]) => sum + row.comparisons, 0);

console.log(JSON.stringify({
  at: new Date().toISOString(),
  roots: roots.length,
  rootSource,
  candidates: candidates.length,
  normalizedMs,
  buckets: groups.size,
  largestBuckets: [...groups.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 10).map(([key, row]) => ({ key: key.slice(-80), ...row })),
  rootGroups: rootGroups.map(([key, row]) => ({ key: key.slice(-80), ...row })),
  allComparisons,
  rootComparisons,
}, null, 2));
await prisma.$disconnect();
