import { performance } from "node:perf_hooks";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { prisma } from "../src/lib/prisma";
import { ingestPosts } from "../src/lib/ingest";
import { getSettings } from "../src/lib/settings";
import { collapseIdenticalTexts, collapseTruncatedCapturesForPosts, enrichPosts } from "../src/lib/smart/enrich";
import { syncDuplicateLabels } from "../src/lib/smart/duplicate-labels";
import { assignProducts } from "../src/lib/products";
import { applyAutomationRules } from "../src/lib/automation";

if (!(process.env.DATABASE_URL || "").includes("127.0.0.1:55440")) throw new Error("Refusing non-lab DATABASE_URL");

const sourceUrl = "https://www.facebook.com/groups/perf-1";
const runTag = `finalize-${randomUUID()}`;
const times: Record<string, number> = {};

async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const started = performance.now();
  const value = await fn();
  times[name] = +(performance.now() - started).toFixed(2);
  return value;
}

const posts = Array.from({ length: 40 }, (_, index) => ({
  itemId: randomUUID(),
  url: `${sourceUrl}/posts/${runTag}-${index}`,
  authorName: "Synthetic Finalize",
  text: `ต้องการซื้อลำโพงบลูทูธ JBL รุ่นวัดเวลา ${runTag} ลำดับ ${index} งบประมาณ 2500 บาท`,
  postedAt: new Date(Date.now() - 60_000).toISOString(),
}));

const core = await step("ingest_store", () => ingestPosts({ sourceUrl, posts, actor: "extension" }, { deferFinalize: true }));
if (!core.ok) throw new Error("ingest did not create posts");
const rows = await prisma.post.findMany({ where: { externalUrl: { in: posts.map((post) => post.url) } }, select: { id: true, sourceId: true } });
const createdIds = rows.map((row) => row.id);
if (!createdIds.length || !rows[0].sourceId) throw new Error("ingest did not persist posts");
const sourceId = rows[0].sourceId;
const settings = await getSettings();

const normalized = await step("read_normalized", () => prisma.post.findMany({ where: { id: { in: createdIds } }, select: { normalizedText: true } }));
await step("collapseIdenticalTexts", () => collapseIdenticalTexts(normalized.map((row) => row.normalizedText)));
await step("assignProducts", () => assignProducts(createdIds));
await step("collapseTruncatedCapturesForPosts", () => collapseTruncatedCapturesForPosts(createdIds));
await step("syncDuplicateLabels", () => syncDuplicateLabels(createdIds));
const uniqueIds = await step("read_uniqueIds", () => prisma.post.findMany({ where: { id: { in: createdIds }, duplicateOfId: null }, select: { id: true } }).then((rows) => rows.map((row) => row.id)));
await step("enrichPosts", () => enrichPosts(uniqueIds, [], settings, { embed: false }));
await step("fetchLog", () => prisma.fetchLog.create({ data: { sourceId, status: "ok", message: "finalize breakdown", postsFound: uniqueIds.length } }));
await step("applyAutomationRules", () => applyAutomationRules(uniqueIds));
const ready = await step("read_ready", () => prisma.post.findMany({ where: { id: { in: uniqueIds }, duplicateOfId: null, dismissed: false }, include: { category: true, subcategory: true, source: true } }));
void ready;
await step("markDone", () => prisma.post.updateMany({ where: { id: { in: createdIds } }, data: { processingState: "done", processingToken: null, processingError: "" } }));

const out = { at: new Date().toISOString(), sourceUrl, posts: createdIds.length, uniqueIds: uniqueIds.length, times, total: +Object.values(times).reduce((sum, value) => sum + value, 0).toFixed(2) };
writeFileSync(`/tmp/mybot-finalize-breakdown-${Date.now()}.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await prisma.$disconnect();
