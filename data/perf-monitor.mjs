import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const label = process.env.MYBOT_MONITOR_LABEL || "process";
const out = process.env.MYBOT_MONITOR_OUT || `/tmp/mybot-perf-${label}.jsonl`;
const intervalMs = Math.max(250, Number(process.env.MYBOT_MONITOR_INTERVAL_MS || 1000));
mkdirSync(dirname(out), { recursive: true });

const loop = monitorEventLoopDelay({ resolution: 1 });
let last = process.cpuUsage();
let lastAt = performance.now();
loop.enable();

const timer = setInterval(() => {
  const now = performance.now();
  const usage = process.cpuUsage(last);
  const elapsedMs = Math.max(1, now - lastAt);
  const mem = process.memoryUsage();
  const row = {
    at: new Date().toISOString(),
    label,
    pid: process.pid,
    cpuPct: +(((usage.user + usage.system) / 1000 / elapsedMs) * 100).toFixed(2),
    rssMiB: +(mem.rss / 1048576).toFixed(1),
    heapUsedMiB: +(mem.heapUsed / 1048576).toFixed(1),
    heapTotalMiB: +(mem.heapTotal / 1048576).toFixed(1),
    externalMiB: +(mem.external / 1048576).toFixed(1),
    loopMeanMs: +(loop.mean / 1e6).toFixed(3),
    loopP99Ms: +(loop.percentile(99) / 1e6).toFixed(3),
    loopMaxMs: +(loop.max / 1e6).toFixed(3),
  };
  appendFileSync(out, `${JSON.stringify(row)}\n`);
  loop.reset();
  last = process.cpuUsage();
  lastAt = now;
}, intervalMs);
timer.unref();

const flush = () => {
  clearInterval(timer);
  loop.disable();
};
process.once("SIGTERM", flush);
process.once("SIGINT", flush);
