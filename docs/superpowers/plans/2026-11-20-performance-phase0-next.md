# Performance Phase 0 baseline + next steps

> **For agentic workers:** Use this after the roadmap spec. Phase 0 is measurement; implementation tasks below are ops-first then code only where numbers justify it.

**Goal:** บันทึกฐานประสิทธิภาพ และปลดบล็อกการเก็บกลุ่มก่อนไป optimize ลึก

**Spec:** `docs/superpowers/specs/2026-11-20-performance-scale-roadmap-design.md`

## Phase 0 results (2026-11-20 local)

| Metric | Value | Note |
| --- | --- | --- |
| Doctor | fail=0 warn=0 | OK |
| Health | `{ ok: true, version: 1.3.7 }` | Port 8001 |
| Posts | 360 total · 11 / 24h · 360 / 7d | Volume ยังเล็ก; ค้นหาไม่ใช่คอขวดหลักตอนนี้ |
| Sources enabled | 14 / 14 facebook_group | ทั้งหมด interval 10 นาที priority normal |
| Overdue sources | **14 / 14** (~24 ชม.) | scrape หยุดจริง |
| Extension heartbeat | สดสุด ~19 Nov · **v1.11.30** (ถูกระงับ) และ v1.11.35 เก่า | ไม่มี heartbeat วันนี้ |
| Tab status | version 1.11.30, readers=0 | ไม่มีการอ่าน |
| Worker | leader ทำงาน · last tick สด | OK |
| DB query (worker_perf) | p50 **185ms** · p95 **511ms** (n=200) | สูงกว่า “เบา” แต่ยังไม่พังที่ 360 โพสต์ |
| Worker polls | idle 419 · active 0 ใน snapshot | คิวว่างเพราะไม่มี scrape |
| SSE active | 0 | ไม่มีเซสชัน UI ที่เปิด stream ตอนวัด |
| AI jobs | ว่าง · post processingState ทั้งหมด `done` | สอดคล้องคิว AI ที่ stub |
| `profile:reads --db` | feed/search/unread estimatedCost ต่ำ | แผนสอบถามไม่แพงที่ขนาดข้อมูลปัจจุบัน |
| Unread notifications | 66 | ไม่ใช่คอขวดความเร็ว แต่รก UI |

**ข้อสรุปเฟส 0:** คอขวดหลักตอนนี้ไม่ใช่ Next/UI หรือ query plan — คือ **ส่วนขยายไม่ส่งงานอ่าน (รุ่นเก่า/ไม่สด)** ทำให้ทุกกลุ่ม overdue งาน optimize ลึกจะไร้ผลจนกว่า scrape จะกลับมา

## Code-side completion (2026-12-05)

> **Update 2026-12-05:** รายการด้านล่างเป็นสถานะก่อน remediation รอบสุดท้าย ดูผลหลังแก้ จุดหยุดงาน และ checklist ต่อใน `docs/HANDOFF-PERFORMANCE-2026-12-05.th.md`; Finalize collapse ลดจาก 6,718.86 ms เหลือ 329–355 ms ใน Lab แต่ Soak ยังไม่ครบ

ตรวจซ้ำแบบอ่านอย่างเดียวบน workspace เดียวกัน (ใช้ Node 24.19.0 ตาม `.nvmrc` สำหรับ doctor/profile) ก่อนปิดงานฝั่งโค้ด:

| Metric | Value | Note |
| --- | --- | --- |
| Doctor | fail=0 warn=1 | WARN `env-direct` เป็นค่าที่คาดไว้: runtime ไม่ต้องใช้ `DIRECT_URL` |
| `profile:reads -- --db` | estimatedCost 0.01–4.42 | feed/search/unread ยังถูก; ไม่มีหลักฐานให้เพิ่ม index |
| Posts | 360 total | ข้อมูลจริงยังเล็ก |
| Worker DB query | p50 184 ms · p95 385 ms | RTT ไป Supabase เป็นต้นทุนหลัก |
| Worker tick | p50 456 ms · p95 2,494 ms | ทำงานนาทีละครั้ง; ยังไม่คุ้มเปลี่ยนลำดับโดยไม่มี per-task profile |
| Worker RSS | ~108 MB | ไม่มีสัญญาณ leak |
| Extension heartbeat | ล่าสุด 19 Nov · v1.11.30/1.11.35 | ยังไม่มี heartbeat สด; 14 แหล่ง overdue |
| Pool | `connection_limit=5` | URL มีค่าชัดเจนและชนะ `DB_CONNECTION_LIMIT=8`; ไม่เปลี่ยน |

สิ่งที่ปิดในรอบนี้:

1. `src/lib/scrape-runs.ts` — รวม hint read ต่อแหล่งเป็น query เดียวด้วย `LATERAL` โดยยังจำกัด 300 แถวต่อแหล่งและรักษาลำดับ/`knownKeys` เดิม ลดจาก N query (สูงสุด 4 พร้อมกัน) เหลือ 1 query ต่อรอบ config poll
2. `tests/pipeline/scrape-hints-db.test.ts` — integration test บน PostgreSQL ชั่วคราว ตรวจ parity กับ per-source query รวมถึงเพดาน 300 แถว, `postedAt` เป็น null และข้อความ truncated แบบเก่า
3. `src/components/live-updates.tsx` — ปิด `AudioContext` เมื่อเล่นจบและเมื่อ autoplay ถูกระงับ ป้องกัน context ค้างสะสม
4. `src/components/ai-provider-usage.tsx` — หยุด poll ผู้ให้บริการ AI ขณะแท็บซ่อน และ refresh ทันทีเมื่อกลับมา visible

ผลทดสอบ: full suite 1,323 passed / 174 skipped / 0 failed; targeted suites 22/22; DB integration บน local PostgreSQL 18 ได้ 188 passed / 1 failed โดย failure เป็น `restore-drill` ที่ปฏิเสธ `127.0.0.1:55440` ตาม allowlist ของ security harness ไม่ใช่ business regression; production build ผ่านและ security artifacts 0 findings ไม่เพิ่ม migration/index เพราะตัวเลขจริงยังเล็กและ query plan ถูก — เฟส 4 ต้องรอข้อมูลโตหรือหลักฐานจาก `profile:reads` ก่อน

**ยังค้างเฉพาะ Task 1 (เจ้าของ):** อัปเดต/เปิด extension ให้ heartbeat สด แล้วจึงทำ Task 2 วัดซ้ำหลัง scrape กลับมา

## Final verification (2026-12-05)

- Production snapshot: extension heartbeat ล่าสุด 19 Nov (อายุ ~15.9 วัน), v1.11.35 ที่เห็นยัง stale, 14/14 แหล่ง overdue, 0 posts/24h, worker lease active; production E2E ยังทดสอบไม่ได้จนกว่าเจ้าของจะเปิด extension ให้สด
- Local finalize breakdown (40 posts, 20,280-post lab): `collapseTruncatedCapturesForPosts` 6,718.86 ms จาก finalize 7,521.38 ms (**89.3%**) ขั้นอื่นรวมกัน ~803 ms; worker ที่มี backlog ระบายได้ราว 32–44 posts/min
- Spike/overload: Web CPU สูงสุด ~213%, event-loop max 78.6 s, health timeout, คิวค้าง >2,500; Worker restart/lease recovery ผ่าน แต่ throughput ไม่พอต่อ burst
- SSE: hello 17 ms, 20 reconnect p95 11.4 ms, 0 error; first post event 7.2 s จึงเป็น latency ของ data/finalize ไม่ใช่การเชื่อม SSE
- DB local: feed p95 2.24 ms, search page p95 28.15 ms, c20 feed p95 8.11 ms, max active 4/5; production DB p50 172 ms/p95 317 ms ชี้ว่า RTT remote เป็นต้นทุนหลัก ไม่ใช่ query plan
- 1-hour และ 24-hour soak ยังไม่รัน เพราะ burst test แสดง backlog failure ชัดเจนแล้ว; ห้ามสรุปว่าผ่าน production acceptance
- สถานะ: ห้าม commit/push/deploy จนเจ้าของอนุมัติและแก้/ยอมรับคอขวด finalize ก่อน

## Global Constraints

- Single-owner; ห้ามเพิ่ม concurrency ส่งคอมเมนต์หรือปิด lease
- Extension floor ต้องเป็นรุ่นที่เซิร์ฟเวอร์รับ (ปัจจุบันคาด **1.11.35**)
- วัดซ้ำหลังปลดบล็อก scrape ก่อนตัดสินใจ index/AI

---

### Task 1: Restore collection (ops — เจ้าของ)

**ไม่ใช่โค้ด** — ต้องทำบนเครื่อง Chrome ของเจ้าของ

- [ ] อัปเดต/โหลด unpacked extension จาก `extension/` ให้เป็น **1.11.35** (หรือใหม่กว่าที่ repo มี)
- [ ] ปิด installation รุ่น 1.11.30 ที่ยังโชว์ใน overview (ถ้ามีหลายตัว)
- [ ] ล็อกอิน Facebook ในโปรไฟล์ที่จับคู่; ตรวจ pairing กับแอป
- [ ] ยืนยัน heartbeat สดรุ่นถูกต้องบน **ภาพรวมระบบ**
- [ ] รอ 1–2 รอบ scrape แล้วตรวจว่า overdue ลด และมีโพสต์ใหม

**ตรวจรับ:** heartbeat อายุ < 5 นาที · version ตรง · อย่างน้อยบางแหล่ง `lastExtensionAt` ขยับ

---

### Task 2: Re-measure after scrape lives (Phase 0 bis)

- [ ] รัน doctor อีกครั้ง
- [ ] อ่านภาพรวม → ประสิทธิภาพ runtime (DB p95, SSE, worker active/idle)
- [ ] นับ posts/24h และ overdue อีกครั้งด้วยสคริปต์หรือ UI
- [ ] ถ้า DB p95 ยัง > ~500ms หลังมีโหลดจริง → เข้าเฟส 1 (pool/settings)
- [ ] ถ้า overdue ยังสูงทั้งที่ heartbeat ดี → เข้าเฟส 2 (priority / max_posts_per_run / stall)
- [ ] ถ้า UI สะดุดตอนมี SSE → เข้าเฟส 3

---

### Task 3: Phase 1 only if numbers say so

โฟกัสเมื่อ scrape กลับมาแล้ว:

- [ ] ตรวจ `DB_CONNECTION_LIMIT` / การแชร์ pool กับ Render
- [ ] ยืนยัน host ไหนเป็นจุด ingest หลัก
- [ ] ลด maintenance ชนพีคถ้า tick p95 สูง

อย่าเริ่ม Task 3 ก่อน Task 1–2 ผ่าน

---

### Task 4: Commit roadmap docs (เมื่อเจ้าของสั่ง)

ไฟล์ที่ยังอาจ untracked บน master:

- `docs/superpowers/specs/2026-11-20-performance-scale-roadmap-design.md`
- `docs/superpowers/plans/2026-11-20-performance-phase0-next.md`

---

## Recommended next human action

**ทำ Task 1 ก่อนทุกอย่าง** — อัปเดต extension เป็น 1.11.35 และให้ heartbeat สด จากนั้นบอกเมื่อพร้อมจะวัดซ้ำ (Task 2)
