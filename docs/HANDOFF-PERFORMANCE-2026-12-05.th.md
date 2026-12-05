# Performance Remediation Handoff (2026-12-05)

สถานะ: **โค้ดหลักพร้อม commit ตามคำสั่งเจ้าของ แต่ Final Performance Acceptance ยังไม่ครบ เพราะ 1-hour/24-hour Soak ยังรันไม่ครบ** ห้ามรายงานว่าผ่าน Production E2E หรือ Soak เต็มรอบแล้ว

## 1. ขอบเขตที่เสร็จแล้ว

- Finalize bottleneck ใน `collapseTruncatedCapturesForPosts` ถูกแก้และวัดผลใน Lab
- Finalize หนักถูกย้ายออกจาก Web request path ไปใช้ durable pending queue + worker lease เดิม
- เพิ่ม p99, queue wait และ event-loop telemetry แบบ bounded
- แยก liveness/readiness โดยคง `/api/v1/health` contract เดิม `{ ok, version }`
- Scrape hints ยังใช้ batched query เพราะชนะ per-source query ภายใต้ network RTT ใกล้ Production
- เพิ่ม golden/differential/regression tests
- ไม่มี schema, index, migration, Redis, microservice หรือ AutoComment flow change

## 2. Root cause และการแก้

### Finalize collapse

Root cause ที่ยืนยันด้วย diagnostic:

- 40 roots, 1,640 candidates, 8 buckets
- pairwise comparisons รวม 638,400 ครั้ง แต่ comparisons ที่เกี่ยวกับ roots จริงเพียง 1,600 ครั้ง
- `captureText()` ถูกเรียกซ้ำจำนวนมากใน sort และ `chooseKeeper`
- `collapseTruncatedCapturesForPosts` ใช้ CPU ใน Web process จึงทำให้ event loop starvation

การแก้:

- `src/lib/pipeline/capture.ts`: เพิ่ม `captureMeta()`/`chooseKeeperMeta()` ให้ normalize ครั้งเดียวต่อแถว
- `src/lib/smart/enrich.ts`: เพิ่ม `planCaptureCollapse()` แยก planning ออกจาก DB writes
- เอา arbitrary `candidateLimit=2,000` ออก; correctness bound คือ source เดิม + window 24 ชั่วโมง
- DB updates ยังทำใน `collapseCaptureRows()` และคง keeper/duplicate/extra URL semantics เดิม

### Web workload isolation

- `src/app/api/v1/ingest/route.ts`: ลบ `next/server.after()`; Web ตอบ receipt หลัง durable insert เท่านั้น
- `src/lib/ingest.ts`: worker claim ผ่าน `pending_new`/`pending_edit`, lease และ revision fencing เดิม
- `src/app/api/sources/[id]/fetch-now/route.ts`: ใช้ `deferFinalize: true` และไม่คืน `_finalize` ออก API

### Reliability/metrics

- `src/lib/event-loop.ts`: `monitorEventLoopDelay` แบบ bounded histogram
- `src/lib/metrics.ts`: เพิ่ม p99, `ingest_queue_wait`, event-loop snapshot
- `src/app/api/health/live/route.ts`: liveness ไม่แตะ DB
- `src/app/api/health/ready/route.ts`: readiness contract เดิม
- `src/lib/system-overview.ts`: แสดง DB p99 และ web/worker event-loop p99/max

## 3. Benchmark ก่อน/หลัง

Baseline จาก Audit ก่อนรอบนี้:

| Metric | Before |
| --- | ---: |
| Finalize 40 posts | 7,521.38 ms |
| `collapseTruncatedCapturesForPosts` | 6,718.86 ms (89.3%) |
| Worker drain | ~32–44 posts/min |
| Web CPU peak | ~213% |
| Web event-loop max | 78.6 s |

หลังแก้ (Lab PostgreSQL local, Node 24.19.0, 40 posts/รอบ):

| Run | Collapse | Finalize total |
| --- | ---: | ---: |
| 1 | 355.41 ms | 1,083.88 ms |
| 2 | 333.53 ms | 4,738.88 ms |
| 3 | 329.17 ms | 1,391.37 ms |

- Collapse ลดจาก 6,718.86 ms เหลือ 329–355 ms (**~94.7–95.1%**)
- Finalize total ลดจาก 7,521.38 ms เหลือ 1,083.88–4,738.88 ms
- Run 2 สูงเพราะ `assignProducts` 2,621 ms และ `enrichPosts` 1,541 ms ไม่ใช่ collapse

Load/stress/spike ที่รันจริง:

| Test | Requests / posts | Errors | Ingest p95 | Drain |
| --- | ---: | ---: | ---: | ---: |
| Load | 70 / 2,800 | 0 | 566.53 ms | 219.0 s |
| Stress (c=28) | 112 / 4,480 | 0 | 1,174.58 ms | 388.2 s |
| Spike | 140 / 5,600 | 0 | 665.53 ms | 532.5 s |
| Health under load | 42 / 1,680 | 0 | 1,098.48 ms | 157.4 s |

Drain rate ที่วัดได้: ประมาณ **631–768 posts/min** เทียบ baseline 32–44 posts/min

Health/API ระหว่างโหลด 1,680 โพสต์: ทุก endpoint ตอบ `200`; p95 คือ

- `/api/v1/health` 40.03 ms
- `/api/health/live` 33.08 ms
- `/api/health/ready` 193.66 ms
- `/api/posts` 450.98 ms
- `/api/stats` 186.77 ms
- `/api/system/overview` 473.54 ms

SSE:

- hello 13.99 ms
- 10 tabs hello p95 13.12 ms
- 20 reconnects p95 10.24 ms, error 0
- first post event 175 ms ใน load run

Worker/DB:

- Worker `worker_posts` p95: 2,069 ms (load), 2,440 ms (stress), 3,010 ms (spike), 3,753 ms (edit)
- `ingest_enrich` p95: 654–772 ms
- DB query p95: 10–25 ms; p99: 25–35 ms
- Web steady-state หลัง startup: CPU max 145.14%, event-loop p99 max 37.29 ms, max 245.76 ms

## 4. Integrity/recovery ที่ผ่าน

- Duplicate batch: insert 40 ครั้งแรก, ครั้งที่สอง inserted 0/duplicates 40, receipts ครบ, idempotent
- Concurrent new + edited posts: revised 560/560, fresh 560/560, revision rows 560/560
- Worker restart: รับ 560 โพสต์ขณะ worker หยุด, Web ack ครบ, pending durable; worker ใหม่ drain ครบใน 195 s รวม lease expiry 150 s
- Database interruption: `/api/health/live` ยัง 200, `/api/health/ready` 503, `/api/v1/health` ยัง 200; หลัง DB กลับมา ingest 560 โพสต์และ drain 53 s
- Integrity หลังทุก run: `distinctExternalUrls = total`, duplicate URL 0, null URL 0

## 5. สถานะที่ยังไม่เสร็จ (งานของ agent ถัดไป)

1. **1-hour Soak ยังไม่ครบ** — เริ่มเวลา ~12:15 UTC และถูกหยุดตอน checkpoint ~12:21 UTC จึงไม่มีผล soak ที่ใช้ตัดสินได้
2. **24-hour Soak ยังไม่เริ่ม** — ต้องผ่าน 1-hour และ critical acceptance ก่อน
3. Full suite ล่าสุด: `1,333 passed / 174 skipped / 1 failed`
   - failure เดียวคือ `tests/pipeline/desktop-image.test.ts` ผ่าน WSL/PowerShell: `UtilBindVsockAnyPort: socket failed 1` เป็น environment failure ไม่ใช่ business regression
   - skips ส่วนใหญ่คือ DB integration suites ที่ `fixture.enabled=false` เมื่อไม่มี `TEST_DATABASE_URL`; บางรายการเป็น platform-specific (Windows/Linux)
4. Build ผ่าน; `security:artifacts` = `{"ok":true,"checkedFiles":213,"findings":[]}`
5. ยังไม่ได้รัน browser-frontend profiling/Lighthouse; ที่วัดคือ API/SSE/server runtime

## 6. วิธีเปิด Lab ต่อ

> `.env` ของ workspace ชี้ Production Supabase ห้าม start app แบบใช้ `.env` ตรง ๆ สำหรับ load test

```bash
export NVM_DIR="$HOME/.nvm"
. "$NVM_DIR/nvm.sh"
nvm use --delete-prefix 24.19.0 --silent

# Local lab ที่มีข้อมูลทดสอบเดิม; path นี้ไม่ควรถูกลบ
source /tmp/mybot-perf-lab-SUPsyL/env.sh

/usr/lib/postgresql/18/bin/postgres \
  -D /tmp/mybot-perf-lab-SUPsyL/pg \
  -p 55440 \
  -k /tmp/mybot-perf-lab-SUPsyL
```

Web:

```bash
export DATABASE_URL="$DBURL" DIRECT_URL="$DIRECTURL" NODE_ENV=production
export AUTH_URL=http://127.0.0.1:8101 PUBLIC_APP_URL=http://127.0.0.1:8101
export AUTH_ALLOW_LEGACY_EXTENSION_TOKEN=1
export MYBOT_MONITOR_LABEL=web MYBOT_MONITOR_OUT=/tmp/mybot-perf-web.jsonl
node --import ./data/perf-monitor.mjs node_modules/next/dist/bin/next start -p 8101
```

Worker:

```bash
export DATABASE_URL="$DBURL" DIRECT_URL="$DIRECTURL" MYBOT_PROCESS=worker
export MYBOT_MONITOR_LABEL=worker MYBOT_MONITOR_OUT=/tmp/mybot-perf-worker.jsonl
node --import ./data/perf-monitor.mjs node_modules/tsx/dist/cli.mjs src/worker/index.ts
```

Harness:

```bash
export DATABASE_URL="$DBURL" DIRECT_URL="$DIRECTURL" PERF_BASE=http://127.0.0.1:8101
node data/perf-harness.mjs smoke
node data/perf-harness.mjs load
STRESS_BATCHES=8 STRESS_CONCURRENCY=28 node data/perf-harness.mjs stress
node data/perf-harness.mjs spike
node data/perf-harness.mjs edit
```

Soak ที่ต้องรันให้ครบจริง:

```bash
SOAK_MINUTES=60 SOAK_INTERVAL_MS=180000 \
node data/perf-harness.mjs soak

# หลัง 1-hour ผ่านและ acceptance ผ่านแล้วเท่านั้น
SOAK_MINUTES=1440 SOAK_INTERVAL_MS=180000 \
node data/perf-harness.mjs soak
```

## 7. หลักฐานในเครื่อง

- `/tmp/mybot-perf-load-1796470759393.json`
- `/tmp/mybot-perf-stress-1796471167900.json`
- `/tmp/mybot-perf-spike-1796471761786.json`
- `/tmp/mybot-perf-edit-1796471964320.json`
- `/tmp/mybot-perf-health-load-1796472867217.json`
- `/tmp/mybot-finalize-breakdown-1796472908373.json`
- `/tmp/mybot-finalize-breakdown-1796472914711.json`
- `/tmp/mybot-finalize-breakdown-1796472917624.json`
- monitor: `/tmp/mybot-perf-web-final3.jsonl`, `/tmp/mybot-perf-worker-recover.jsonl`

## 8. ข้อห้ามและข้อควรระวังสำหรับ agent ถัดไป

- ห้ามใช้ `.env` Production สำหรับ load/stress/soak
- ห้ามใช้ Production DB, Render หรือ Facebook จริงในการทดสอบ
- ห้ามแก้ schema/index/migration โดยไม่มีอนุมัติ
- ห้ามแตะ AutoComment retry/send semantics, uncertain/not_sent, revision fencing หรือ lease rules
- รักษา single-owner architecture และ API contracts
- ก่อน commit รอบถัดไปให้รัน `npm test` และ `npm run build`
- `desktop-image` failure เป็น WSL/PowerShell environment; อย่าแก้ production code เพื่อกลบ failure นี้
- DB integration tests ให้ใช้ disposable `TEST_DATABASE_URL` ที่ได้รับอนุญาตเท่านั้น; ห้ามลด security allowlist
- Extension recovery เป็นงานเจ้าของแยกต่างหาก ไม่ควรใช้เป็นเงื่อนไขก่อนทดสอบ Lab ต่อ

## 9. Acceptance ปัจจุบัน

- Finalize latency: ผ่านในเชิง throughput/latency ของ Lab (ลด ~95% ที่ collapse)
- Web event-loop/health ภายใต้ target load: ผ่านใน Lab
- Queue drain และ recovery: ผ่านใน Lab
- Data integrity/revision fencing: ผ่านในชุดทดสอบที่รัน
- Full Soak: **ยังไม่ผ่าน** เพราะ 1-hour ถูกหยุดกลางทางและ 24-hour ยังไม่เริ่ม
- Production E2E: **ยังไม่ยืนยัน** เพราะ extension heartbeat/การเชื่อมต่อ Production ต้องให้เจ้าของดำเนินการ

สถานะ Final Acceptance: **Conditional / incomplete — ต้องรัน Soak ให้ครบก่อนปิดงาน**
