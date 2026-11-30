# ส่งต่องานระบบแพ็กเกจสมาชิก MY-BOT — 30 พฤศจิกายน 2026

เอกสารนี้สรุปสถานะที่ตรวจจาก `master` หลัง commit `d819c66` ก่อนเพิ่มไฟล์ส่งต่อนี้ อ่านร่วมกับ [ข้อกำหนด repo](../AGENTS.md), [แบบแพ็กเกจ](MEMBERSHIP-PLANS.th.md), [Google Login เฟส 1](GOOGLE-LOGIN-PHASE1.th.md) และ [แผนแยกข้อมูลหลายบัญชี](MULTI-USER-GOOGLE-RBAC.th.md) ตรวจ `git log` อีกครั้งก่อนเริ่มงานต่อ เพราะสถานะโฮสต์และ CI เปลี่ยนได้

## สถานะสั้น ๆ

**หน้าจัดแพ็กเกจฉบับร่างพร้อมให้เจ้าของตรวจราคาและขอบเขต แต่ระบบสมาชิกรายเดือนยังไม่พร้อมเปิดขายหรือปล่อยให้บัญชีสมาชิกใช้ฟีด/คอมเมนต์จริง** ไม่มีการเก็บเงินหรือเปิดสิทธิ์จากการเลือกแพ็กเกจในโค้ดปัจจุบัน

| ส่วน | สิ่งที่มีแล้ว | ขอบเขตปัจจุบัน |
| --- | --- | --- |
| แพ็กเกจ | `/admin/plans` แก้ราคา/โควตา; `/account` แสดงราคา; `GET/PUT /api/admin/plans` ตรวจ owner/recent auth, revision, schema และ security audit | เก็บใน `Setting` คีย์ `membership_plan_catalog_draft`; ยังไม่มีการสมัครหรือสิทธิ์จากแพ็กเกจ |
| ราคาเสนอ | ทดลองใช้ฟรี 14 วัน; เริ่มต้น ฿299/30 วัน ดึงฟีด; โปร ฿699/30 วัน ดึงฟีดและมีสิทธิ์คอมเมนต์อัตโนมัติไม่เกิน 300 ครั้ง/รอบ | เป็นราคา/เพดานสมมติฐานเพื่อทดสอบ ยังไม่คิดเงินหรือบังคับโควตาจริง |
| Identity | Google/MemberSession, Role และหน้า `/account` เฟส 1 | `TENANT_FEATURES_READY=false`; MemberSession ไม่ผ่าน `getSession()`/`authed()` ของ business APIs |
| Production | โค้ดล่าสุด push ไป `master`; ตัวตรวจ release หยุดทันทีเมื่อ Render ตอบ `suspend-by-user` | ทั้ง `mb-agcf.onrender.com` และ `my-bot-e6bt.onrender.com` ตอบ HTTP 503 ณ รอบตรวจ; ยังยืนยัน deploy/หน้าเว็บจริงไม่ได้ |

## โค้ดที่ต้องตามต่อ

- [catalog.ts](../src/lib/membership/catalog.ts): `trial`, `starter`, `pro`, ราคาเริ่มต้น และความสามารถที่แสดง
- [catalog-schema.ts](../src/lib/membership/catalog-schema.ts): validation บังคับให้ Starter เป็น feed-only และเฉพาะ Pro มี auto comments; อ่าน draft รูปแบบเก่าแล้วแปลงโดยไม่เขียนฐานทันที
- [catalog-store.ts](../src/lib/membership/catalog-store.ts): อ่าน/บันทึก draft ใน `Setting` ด้วย advisory lock, revision และ audit
- [plan-editor.tsx](../src/components/plan-editor.tsx), [หน้าบัญชี](../src/app/account/page.tsx): เจ้าของแก้ draft; สมาชิกเห็นข้อความว่ายังไม่เปิดรับชำระ
- [permissions.ts](../src/lib/identity/permissions.ts): hard-coded tenant gate ต้องคง `false` จนตรวจทั้ง data plane ครบ
- [scoped-health.mjs](../scripts/scoped-health.mjs), [verify-production-release.mjs](../scripts/verify-production-release.mjs): ตรวจ deployment origin/commit; สถานะ Render ถูกพักจะจบเร็วพร้อมเหตุผล

## หลักฐานตรวจล่าสุด

- `npm test`: 1,289 ผ่าน, 167 ข้ามตามเงื่อนไขชุดทดสอบ; `npm run build`: ผ่าน รวม `security:artifacts`
- [Verify MY-BOT ของ `d819c66`](https://github.com/ntpten-x/my-bot/actions/runs/46417991067): lint, test:ci บนฐานทดสอบ, build และ dependency audit ผ่าน
- [Verify production release ของ `d819c66`](https://github.com/ntpten-x/my-bot/actions/runs/46418400966): ล้มเหลวทันทีด้วย `Render service is suspended by owner` ตาม HTTP 503/`x-render-routing: suspend-by-user`; เป็นสถานะโฮสต์ ไม่ใช่ผล test ของโค้ด
- `npm run doctor` ท้องถิ่น: `fail=0`, `warn=2` (`DIRECT_URL` ว่างตามการแยก credential สำหรับ migration; พอร์ต 8001 ว่างเพราะไม่ได้รันเว็บ)
- การทดสอบ `scopedHealth` กับ origin production ได้ 503; หลังแก้ `verify-production-release.mjs` รายงานสาเหตุการพักโฮสต์ทันที

## งานที่ต้องทำก่อนขายจริง — ตามลำดับ

1. **ยืนยันข้อเสนอและวิธีรับเงิน**: เจ้าของเลือก provider (เช่น Stripe Checkout/พร้อมเพย์ หรือการชำระที่ตรวจหลักฐานโดยคน), รอบต่ออายุอัตโนมัติหรือชำระใหม่, ราคาแสดงรวมภาษีหรือไม่, ใบเสร็จและนโยบายยกเลิก/คืนเงิน เก็บ credential เฉพาะ server-side Secret Store; ห้ามส่งคีย์ในแชตหรือ commit
2. **แยกข้อมูลทุกบัญชี**: เพิ่ม workspace scope กับ business tables, API, cache, file/storage, worker, extension/device และ RLS runtime role ให้ครบ ตรวจด้วยสองบัญชีและ direct API calls บนฐานทดสอบ ห้ามเปิด `TENANT_FEATURES_READY` จาก env หรือเพราะมี Role/แพ็กเกจ
3. **สร้าง billing authority**: plan version snapshot, subscription/checkout/payment events/invoice, idempotency, verified provider webhook, refund/chargeback และ session/entitlement revision ตาม [แบบแพ็กเกจ](MEMBERSHIP-PLANS.th.md) ห้ามให้ redirect success เปิดสิทธิ์เอง
4. **บังคับแพ็กเกจที่ Server**: ตรวจบัญชี, tenant gate, active subscription, role permission และโควตาใน API/worker/extension ทุกเส้นทางที่รับฟีดและคอมเมนต์; จอง/คืนโควตาแบบ atomic แพ็กเริ่มต้นต้องเข้าถึงเฉพาะฟีด ส่วนโปรจึงมีสิทธิ์คอมเมนต์ภายใต้ consent รายกฎ, pinned device/account, allowlist, quota และ final authorize เดิม การซื้อแพ็กเกจไม่สั่ง Start
5. **สำรองและทดสอบกู้คืน**: เพิ่มตาราง billing ลง backup/restore, ปิดการต่ออายุ/ส่งงานหลัง restore, ทดสอบ webhook ซ้ำ/สลับลำดับ/ล่าช้าและสองบัญชีใน disposable DB ไม่ใช้ฐาน production ใน test
6. **ตรวจ production**: เจ้าของเปิดบริการ Render หรือเชื่อม Render integration ที่ยังไม่เชื่อม แล้วตรวจ health, commit header, auth, backup readback และ rollout ทุก host หลังโค้ด/ migration ผ่านแล้วจึงทดสอบการชำระใน sandbox ก่อน live

## ข้อจำกัดและคำสั่งเริ่มงานต่อ

ข้อกำหนดใน `AGENTS.md` ห้าม migration บน Supabase ที่ใช้งานจริงและ real Google/Meta acceptance โดยไม่มีคำอนุญาตเจ้าของเฉพาะงานนั้น; ห้ามส่ง Facebook comment จริงโดยไม่มีอนุมัติแยก การเปิด Render หรือการตั้ง Secret Store ต้องใช้บัญชีเจ้าของ/connection ที่ได้รับอนุญาต ปัจจุบัน Render plugin พบในรายการแต่ยังไม่เชื่อม และไม่มี `RENDER_API_KEY` ใน process หรือ `.env` ท้องถิ่น ณ รอบตรวจ

เริ่มด้วย `git pull`, อ่านไฟล์อ้างอิงข้างต้น, ตรวจ `git status`, รัน `npm test` และ `npm run build` ก่อน commit ทุกครั้ง ใช้ `TEST_DATABASE_URL` ที่ชี้ schema/ฐานทิ้งเท่านั้นสำหรับ DB tests; อย่า fallback ไป `DATABASE_URL` ที่ใช้จริง ตรวจ production ด้วย `node scripts/verify-production-release.mjs https://mb-agcf.onrender.com` หลังเจ้าของเปิดโฮสต์แล้ว อย่าตีความการ push สำเร็จว่า deploy สำเร็จ
