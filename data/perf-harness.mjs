import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { writeFileSync } from "node:fs";

const base = process.env.PERF_BASE || "http://127.0.0.1:8101";
const dbUrl = process.env.DATABASE_URL || "";
if (base !== "http://127.0.0.1:8101") throw new Error("Refusing non-lab base URL");
if (!dbUrl.includes("127.0.0.1:55440")) throw new Error("Refusing non-lab DATABASE_URL");

const mode = process.argv[2] || "smoke";
const password = process.env.PERF_PASSWORD || "Perf-Lab-Owner-Only-2026";
const bootstrapToken = process.env.PERF_BOOTSTRAP_TOKEN || "perf-lab-bootstrap-token-0123456789abcdef";
const extensionToken = process.env.PERF_EXTENSION_TOKEN || "perf-extension-token-0123456789abcdef";
const db = new PrismaClient();
const sourceUrls = Array.from({ length: 14 }, (_, i) => `https://www.facebook.com/groups/perf-${i + 1}`);
const runTag = `${mode}-${Date.now().toString(36)}`;
const requestTimeoutMs = Number(process.env.PERF_REQUEST_TIMEOUT_MS || 120_000);
const results = { mode, runTag, base, startedAt: new Date().toISOString(), phases: {}, integrity: null, worker: null };

function percentile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  return +sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)].toFixed(2);
}
function stats(values) {
  const sorted = values.filter(Number.isFinite);
  return {
    count: sorted.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: sorted.length ? +Math.max(...sorted).toFixed(2) : null,
    mean: sorted.length ? +(sorted.reduce((a, b) => a + b, 0) / sorted.length).toFixed(2) : null,
  };
}
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
async function timed(name, fn) {
  const start = performance.now();
  try { return { ok: true, value: await fn(), ms: performance.now() - start }; }
  catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error), ms: performance.now() - start }; }
}
async function pool(tasks, concurrency) {
  let index = 0;
  const rows = [];
  async function worker() {
    while (index < tasks.length) {
      const current = index++;
      rows[current] = await tasks[current]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
  return rows;
}
function cookieFrom(response) {
  const values = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  return values.map((value) => value.split(";")[0]).filter((value) => !value.endsWith("=")).join("; ");
}

let cookie = "";
async function authenticate() {
  const headers = { "content-type": "application/json", origin: base };
  let response = await fetch(`${base}/api/auth/setup`, {
    method: "POST", headers,
    body: JSON.stringify({ username: "perf", password, confirm: password, bootstrapToken }),
  });
  if (response.status === 409) {
    response = await fetch(`${base}/api/auth/login`, {
      method: "POST", headers,
      body: JSON.stringify({ username: "perf", password }),
    });
  }
  const text = await response.text();
  if (!response.ok) throw new Error(`auth ${response.status}: ${text.slice(0, 200)}`);
  cookie = cookieFrom(response);
  if (!cookie) throw new Error("auth returned no session cookie");
}

async function api(path, options = {}) {
  const start = performance.now();
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: { origin: base, ...(cookie ? { cookie } : {}), ...(options.headers || {}) },
  });
  const body = await response.text();
  const ms = performance.now() - start;
  if (!response.ok) throw new Error(`${path} ${response.status}: ${body.slice(0, 200)}`);
  return { ms, status: response.status, body };
}

function makeBatch(sourceIndex, batchIndex, marker = "", duplicateOf = null) {
  const batchId = duplicateOf?.batchId || randomUUID();
  const posts = (duplicateOf?.posts || Array.from({ length: 40 }, (_, i) => ({
    itemId: randomUUID(),
    url: `https://www.facebook.com/groups/perf-${sourceIndex + 1}/posts/${runTag}-${sourceIndex}-${batchIndex}-${i}`,
    authorName: `Synthetic Perf ${sourceIndex + 1}`,
    text: `ต้องการซื้อลำโพงบลูทูธ JBL รุ่นทดสอบ ${runTag} ${marker} ลำดับ ${sourceIndex}-${batchIndex}-${i} งบประมาณ 2500 บาท ติดต่อได้ครับ`,
    postedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    observedAt: Date.now() - 2000,
  })));
  return {
    batchId,
    sourceUrl: sourceUrls[sourceIndex],
    posts,
    fbUserId: "100000000000001",
  };
}

async function ingest(payload) {
  const start = performance.now();
  try {
    const response = await fetch(`${base}/api/v1/ingest`, {
      method: "POST",
      headers: {
        origin: base, authorization: `Bearer ${extensionToken}`,
        "content-type": "application/json", "x-extension-version": "1.11.35",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { ms: performance.now() - start, status: response.status, ok: response.ok, json, text: text.slice(0, 300) };
  } catch (error) {
    return { ms: performance.now() - start, status: 0, ok: false, json: null, text: String(error).slice(0, 300) };
  }
}

async function heartbeat() {
  return api("/api/v1/extension/heartbeat", {
    method: "POST",
    headers: { authorization: `Bearer ${extensionToken}`, "content-type": "application/json", "x-extension-version": "1.11.35" },
    body: JSON.stringify({
      installId: "perf-lab-extension-1", version: "1.11.35", browser: "Chrome synthetic",
      profileLabel: "lab", enabled: true,
      fb: { loggedIn: true, id: "100000000000001", name: "Synthetic Owner", checkedAt: Date.now() },
      tabs: sourceUrls.slice(0, 14).map((url, i) => ({ title: `Perf Group ${i + 1}`, url })),
      lastPostAt: Date.now(), postsSent: 0, outboxSize: 0,
      runtime: { build: "lab", quietReason: "", commentsEnabled: false, commentPending: false,
        tabs: { activeReaders: 2, activeComments: 0, parkedReaders: 0, closing: 0, idleReaders: 0, released: 0, retryAt: 0 } },
    }),
  });
}

async function sseOpen() {
  const controller = new AbortController();
  const started = performance.now();
  const response = await fetch(`${base}/api/v1/stream`, { headers: { cookie }, signal: controller.signal });
  if (!response.ok) throw new Error(`SSE ${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const opened = { response, reader, controller, helloMs: null, events: [] };
  let buffer = "";
  opened.readerTask = (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        for (;;) {
          const end = buffer.indexOf("\n\n");
          if (end < 0) break;
          const frame = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const line = frame.split("\n").find((row) => row.startsWith("data: "));
          if (!line) continue;
          let payload = null;
          try { payload = JSON.parse(line.slice(6)); } catch { continue; }
          if (payload?.type === "hello") opened.helloMs = performance.now() - started;
          opened.events.push({ at: Date.now(), payload });
        }
      }
    } catch {}
  })();
  return opened;
}
function closeSse(stream) {
  stream.controller.abort();
  void stream.reader.cancel().catch(() => undefined);
}
async function waitForEvent(stream, predicate, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = stream.events.find(predicate);
    if (found) return found;
    await sleep(50);
  }
  throw new Error("SSE event timeout");
}

async function queueSnapshot() {
  const [grouped, total, oldest] = await Promise.all([
    db.post.groupBy({ by: ["processingState"], _count: { _all: true } }),
    db.post.count(),
    db.post.findFirst({ where: { processingState: { in: ["pending_new", "pending_edit"] } }, orderBy: { processingQueuedAt: "asc" }, select: { processingQueuedAt: true } }),
  ]);
  return { total, states: Object.fromEntries(grouped.map((row) => [row.processingState, row._count._all])), oldestPendingAt: oldest?.processingQueuedAt?.toISOString() ?? null };
}
async function waitDrain(timeoutMs = 15 * 60_000) {
  const start = Date.now();
  let peakPending = 0;
  let last = null;
  for (;;) {
    last = await queueSnapshot();
    const pending = last.states.pending_new || 0;
    peakPending = Math.max(peakPending, pending);
    if (!(last.states.pending_new || last.states.pending_edit || last.states.processing)) break;
    if (Date.now() - start > timeoutMs) break;
    await sleep(1000);
  }
  return { ...last, queueDrainMs: Date.now() - start, peakPending };
}

async function runIngestProfile({ sourceCount, batchesPerSource, concurrency, label }) {
  const tasks = [];
  let batchNo = 0;
  for (let batch = 0; batch < batchesPerSource; batch++) {
    for (let source = 0; source < sourceCount; source++) {
      const payload = makeBatch(source, batchNo++);
      tasks.push(async () => {
        const startedAt = Date.now();
        const response = await ingest(payload);
        return { ...response, source: source + 1, posts: payload.posts.length, startedAt, finishedAt: Date.now() };
      });
    }
  }
  const started = Date.now();
  const rows = await pool(tasks, concurrency);
  const elapsedMs = Date.now() - started;
  const latencies = rows.map((row) => row.ms);
  const acceptedPosts = rows.reduce((sum, row) => sum + (row.ok ? Number(row.json?.inserted || 0) : 0), 0);
  const phase = {
    label, requests: rows.length, concurrency, requestedPosts: rows.length * 40,
    elapsedMs, throughputReqPerSec: +(rows.length / (elapsedMs / 1000)).toFixed(2),
    throughputPostsPerSec: +(acceptedPosts / (elapsedMs / 1000)).toFixed(2),
    errors: rows.filter((row) => !row.ok).length,
    errorSamples: rows.filter((row) => !row.ok).slice(0, 3).map((row) => `${row.status}:${row.text}`),
    latency: stats(latencies),
    latencies: latencies.map((ms) => +ms.toFixed(2)),
    slowest: [...rows].sort((a, b) => b.ms - a.ms).slice(0, 10).map((row) => ({ ms: +row.ms.toFixed(2), status: row.status, source: row.source, inserted: row.json?.inserted ?? null, startedAt: row.startedAt, finishedAt: row.finishedAt })),
  };
  results.phases[label] = phase;
  const drain = await waitDrain();
  results.phases[`${label}_drain`] = drain;
  return { rows, phase, drain };
}

async function testDuplicateBatch() {
  const payload = makeBatch(0, 10_000);
  const first = await ingest(payload);
  const second = await ingest(payload);
  const urls = payload.posts.map((post) => post.url);
  const count = await db.post.count({ where: { externalUrl: { in: urls } } });
  const receipts = await db.ingestReceipt.count({ where: { batchId: payload.batchId } });
  const phase = {
    first: { status: first.status, inserted: first.json?.inserted, duplicates: first.json?.duplicates },
    second: { status: second.status, inserted: second.json?.inserted, duplicates: second.json?.duplicates },
    storedRowsForBatch: count, expectedRows: payload.posts.length, receipts,
    idempotent: count === payload.posts.length && receipts === payload.posts.length,
  };
  results.phases.duplicate_batch = phase;
  await waitDrain(120_000);
}

async function testSseAndReads() {
  const sse = await sseOpen();
  await waitForEvent(sse, (event) => event.payload?.type === "hello", 10_000);
  const marker = `sse-${randomUUID()}`;
  const payload = makeBatch(1, 20_000, marker);
  const sentAt = Date.now();
  const response = await ingest(payload);
  let postEvent = null;
  let postLatencyMs = null;
  try {
    postEvent = await waitForEvent(sse, (event) => event.payload?.type === "posts" && event.payload?.posts?.some?.((post) => String(post.text || "").includes(marker)), 30_000);
    postLatencyMs = postEvent.at - sentAt;
  } catch {}
  closeSse(sse);
  const readLatencies = { posts: [], stats: [], overview: [] };
  for (let i = 0; i < 10; i++) {
    const reads = await Promise.all([
      timed("posts", () => api("/api/posts?pageSize=30")),
      timed("stats", () => api("/api/stats")),
      timed("overview", () => api("/api/system/overview")),
    ]);
    readLatencies.posts.push(reads[0].ms);
    readLatencies.stats.push(reads[1].ms);
    readLatencies.overview.push(reads[2].ms);
  }
  const streams = [];
  for (let i = 0; i < 10; i++) streams.push(await sseOpen());
  await Promise.all(streams.map((stream) => waitForEvent(stream, (event) => event.payload?.type === "hello", 15_000)));
  const helloValues = streams.map((stream) => stream.helloMs).filter(Number.isFinite);
  streams.forEach(closeSse);
  const reconnects = [];
  for (let i = 0; i < 20; i++) {
    const stream = await sseOpen();
    await waitForEvent(stream, (event) => event.payload?.type === "hello", 10_000);
    reconnects.push(stream.helloMs);
    closeSse(stream);
  }
  results.phases.sse_and_reads = {
    ingestStatus: response.status,
    firstPostEventMsFromSend: postLatencyMs,
    postEventPosts: postEvent?.payload?.posts?.length ?? 0,
    singleHelloMs: sse.helloMs,
    tenTabHelloMs: stats(helloValues),
    reconnectHelloMs: stats(reconnects),
    reconnectErrors: 20 - reconnects.length,
    apiReads: Object.fromEntries(Object.entries(readLatencies).map(([key, values]) => [key, stats(values)])),
  };
  await waitDrain(120_000);
}

async function testConcurrentEdits() {
  const originals = Array.from({ length: 14 }, (_, source) => makeBatch(source, 30_000, "edit-original"));
  const initial = await pool(originals.map((payload) => async () => ingest(payload)), 14);
  await waitDrain(180_000);
  const editPayloads = originals.map((payload) => ({
    ...payload,
    batchId: randomUUID(),
    posts: payload.posts.map((post) => ({
      ...post,
      itemId: randomUUID(),
      text: `${post.text} ข้อความแก้ไข ${randomUUID()}`,
    })),
  }));
  const freshPayloads = Array.from({ length: 14 }, (_, source) => makeBatch(source, 31_000, "edit-fresh"));
  const started = Date.now();
  const concurrent = await pool([
    ...editPayloads.map((payload) => async () => ({ kind: "edit", response: await ingest(payload) })),
    ...freshPayloads.map((payload) => async () => ({ kind: "fresh", response: await ingest(payload) })),
  ], 28);
  const drain = await waitDrain(10 * 60_000);
  const editedUrls = editPayloads.flatMap((payload) => payload.posts.map((post) => post.url));
  const freshUrls = freshPayloads.flatMap((payload) => payload.posts.map((post) => post.url));
  const [editedRows, freshRows, revisedRows] = await Promise.all([
    db.post.count({ where: { externalUrl: { in: editedUrls } } }),
    db.post.count({ where: { externalUrl: { in: freshUrls } } }),
    db.post.count({ where: { externalUrl: { in: editedUrls }, textRevision: { gt: 0 } } }),
  ]);
  results.phases.concurrent_edits = {
    elapsedMs: Date.now() - started,
    initialErrors: initial.filter((row) => !row.ok).length,
    errors: concurrent.filter((row) => !row.response.ok).length,
    editResponses: concurrent.filter((row) => row.kind === "edit").map((row) => ({ status: row.response.status, inserted: row.response.json?.inserted, revised: row.response.json?.revised, duplicates: row.response.json?.duplicates })),
    freshResponses: concurrent.filter((row) => row.kind === "fresh").map((row) => ({ status: row.response.status, inserted: row.response.json?.inserted, duplicates: row.response.json?.duplicates })),
    editedRows, expectedEditedRows: editedUrls.length,
    freshRows, expectedFreshRows: freshUrls.length,
    revisedRows, expectedRevisedRows: editedUrls.length,
    drain,
  };
}

async function integrity() {
  const [total, distinct, duplicateRows, receiptRows, nullUrls, receipts] = await Promise.all([
    db.post.count(),
    db.$queryRawUnsafe(`SELECT COUNT(DISTINCT "externalUrl")::int AS n FROM "Post"`),
    db.post.count({ where: { duplicateOfId: { not: null } } }),
    db.ingestReceipt.count(),
    db.$queryRawUnsafe(`SELECT COUNT(*)::int AS n FROM "Post" WHERE "externalUrl" IS NULL OR "externalUrl"=''`),
    db.ingestReceipt.groupBy({ by: ["outcome"], _count: { _all: true } }),
  ]);
  results.integrity = {
    posts: total,
    distinctExternalUrls: distinct[0]?.n ?? null,
    duplicateUrls: total - (distinct[0]?.n ?? 0),
    duplicateOfRows: duplicateRows,
    nullUrls: nullUrls[0]?.n ?? null,
    ingestReceipts: receiptRows,
    receiptOutcomes: Object.fromEntries(receipts.map((row) => [row.outcome, row._count._all])),
    queue: await queueSnapshot(),
  };
}

async function workerMetrics() {
  const [setting, lease] = await Promise.all([
    db.setting.findUnique({ where: { key: "worker_perf" }, select: { value: true } }),
    db.lease.findMany({ select: { name: true, holder: true, expiresAt: true } }),
  ]);
  let perf = null;
  try { perf = JSON.parse(setting?.value || "null"); } catch {}
  results.worker = { perf, leases: lease.map((row) => ({ ...row, expiresAt: row.expiresAt.toISOString(), active: row.expiresAt.getTime() > Date.now() })) };
}

async function soak() {
  const minutes = Number(process.env.SOAK_MINUTES || 60);
  const intervalMs = Number(process.env.SOAK_INTERVAL_MS || 60_000);
  const durationMs = minutes * 60_000;
  const started = Date.now();
  const windows = [];
  const allLatencies = [];
  let cycle = 0;
  while (Date.now() - started < durationMs) {
    const cycleStart = Date.now();
    const rows = await pool(Array.from({ length: 14 }, (_, source) => async () => ingest(makeBatch(source, 50_000 + cycle))), 14);
    const phase = {
      at: new Date().toISOString(), cycle, requests: rows.length,
      errors: rows.filter((row) => !row.ok).length,
      latency: stats(rows.map((row) => row.ms)),
      queue: await queueSnapshot(),
      elapsedMs: Date.now() - cycleStart,
    };
    windows.push(phase);
    allLatencies.push(...rows.map((row) => row.ms));
    cycle++;
    const remaining = intervalMs - (Date.now() - cycleStart);
    if (remaining > 0) await sleep(remaining);
  }
  const drain = await waitDrain(30 * 60_000);
  results.phases.soak = { minutes, intervalMs, cycles: windows.length, windows, drain,
    errors: windows.reduce((sum, row) => sum + row.errors, 0),
    latency: stats(allLatencies), maxQueue: Math.max(0, ...windows.map((row) => row.queue.states.pending_new || 0)),
  };
}

async function main() {
  await authenticate();
  const health = await api("/api/v1/health");
  results.phases.health = { status: health.status, body: JSON.parse(health.body) };
  results.phases.heartbeat = { ms: (await heartbeat()).ms };
  const config = await timed("extension-config", () => api("/api/v1/extension-config", { headers: { authorization: `Bearer ${extensionToken}`, "x-extension-version": "1.11.35" } }));
  results.phases.extension_config = { ok: config.ok, ms: config.ms };

  if (mode === "smoke") {
    const rows = await pool(Array.from({ length: 14 }, (_, source) => async () => ingest(makeBatch(source, 70_000))), 14);
    results.phases.smoke = { requests: rows.length, errors: rows.filter((row) => !row.ok).length, latency: stats(rows.map((row) => row.ms)) };
    await testDuplicateBatch();
    await waitDrain(180_000);
  } else if (mode === "load") {
    await testDuplicateBatch();
    await testSseAndReads();
    await runIngestProfile({ sourceCount: 14, batchesPerSource: 5, concurrency: 14, label: "load" });
  } else if (mode === "sse") {
    await testSseAndReads();
  } else if (mode === "edit") {
    await testConcurrentEdits();
  } else if (mode === "stress") {
    await runIngestProfile({
      sourceCount: 14,
      batchesPerSource: Number(process.env.STRESS_BATCHES || 8),
      concurrency: Number(process.env.STRESS_CONCURRENCY || 28),
      label: "stress",
    });
  } else if (mode === "spike") {
    const all = [];
    for (let wave = 0; wave < 10; wave++) {
      const rows = await pool(Array.from({ length: 14 }, (_, source) => async () => ingest(makeBatch(source, 80_000 + wave))), 14);
      all.push(...rows);
      await sleep(100);
    }
    results.phases.spike = { requests: all.length, errors: all.filter((row) => !row.ok).length, latency: stats(all.map((row) => row.ms)) };
    results.phases.spike_drain = await waitDrain(20 * 60_000);
  } else if (mode === "soak") {
    await soak();
  } else if (mode === "integrity") {
    await waitDrain(60_000);
  } else {
    throw new Error(`Unknown mode ${mode}`);
  }
  await integrity();
  await workerMetrics();
  results.finishedAt = new Date().toISOString();
  const file = `/tmp/mybot-perf-${mode}-${Date.now()}.json`;
  writeFileSync(file, JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ file, mode, phases: Object.keys(results.phases), integrity: results.integrity, worker: results.worker }, null, 2));
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => { await db.$disconnect().catch(() => undefined); });
