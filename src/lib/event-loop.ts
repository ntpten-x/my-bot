import { monitorEventLoopDelay } from "node:perf_hooks";

type Histogram = ReturnType<typeof monitorEventLoopDelay>;
const runtime = globalThis as typeof globalThis & { mybotEventLoopDelay?: Histogram };

function histogram() {
  const existing = runtime.mybotEventLoopDelay;
  if (existing) return existing;
  const created = monitorEventLoopDelay({ resolution: 10 });
  created.enable();
  runtime.mybotEventLoopDelay = created;
  return created;
}

const ms = (value: number) => +(value / 1e6).toFixed(3);

export function eventLoopMetrics() {
  const loop = histogram();
  return {
    meanMs: ms(loop.mean),
    p99Ms: ms(loop.percentile(99)),
    maxMs: ms(loop.max),
  };
}
