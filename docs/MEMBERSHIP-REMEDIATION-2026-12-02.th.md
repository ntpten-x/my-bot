# งานแก้ไขหลังตรวจระบบสมาชิก — 2 ธันวาคม 2026

## สถานะ

ระบบสมาชิก **ยังไม่เปิดใช้งานข้อมูลธุรกิจหรือรับชำระเงินจริง** `TENANT_FEATURES_READY=false` และ `POST /api/account/checkout` ปฏิเสธคำขอทุกครั้ง การมี Role หรือเลือกแพ็กเกจจึงไม่เปิดฟีดและไม่เริ่มส่งคอมเมนต์

## สิ่งที่แก้ในโค้ด

- `effectivePermissions()` ตรวจฐานะบัญชีและคง tenant gate ปิด; เพิ่ม `memberPermissionsForVerifiedSubscription()` เป็นนโยบายบริสุทธิ์สำหรับทดสอบเงื่อนไขที่จะใช้เมื่อมี subscription authority จริง: user/workspace ตรงกันและ active, ช่วงเวลา `[startsAt, endsAt)`, แหล่งเปิดสิทธิ์เป็นการออก Trial หรือการชำระที่ตรวจยืนยัน, แล้วตัดสิทธิ์ Role กับเพดาน Trial/Starter/Pro ไม่มีข้อมูลใดจาก client ใช้เป็นหลักฐานการจ่ายเงิน
- ส่ง user/workspace status จาก `getMemberSession()` เข้าตัวคำนวณสิทธิ์แล้ว แต่ยังไม่ส่ง subscription เพราะยังไม่มี authority จากฐานข้อมูล ผลของสมาชิกทุกคนยังเป็น `[]`
- Role `Member` เริ่มต้นรองรับชุดสิทธิ์คอมเมนต์ที่ Pro ต้องใช้ โดย Trial/Starter ยังถูกเพดานแพ็กจำกัด Role `Operator` ยังไม่มีสิทธิ์คอมเมนต์ Migration เพิ่มสิทธิ์ให้ Role เดิมและเพิกถอน MemberSession/เพิ่ม authVersion เพื่อไม่ค้างสิทธิ์เก่า
- เพิ่ม unit test ของการผูก user/workspace, เวลา, แหล่งเปิดสิทธิ์และการตัด Role/Plan และ DB upgrade test บน schema ทิ้งได้ ตรวจว่าการเพิ่มสิทธิ์ไม่ซ้ำและ migration ทำซ้ำไม่เพิ่ม authVersion อีก

## ตัวกั้นก่อนเปิดขาย

1. แยก business tables, API, cache, worker, extension/device, backup/file และ RLS runtime role ตาม Workspace ให้ครบ พร้อมทดสอบสองบัญชีและการเพิกถอนสิทธิ์ทุกทางเข้า จากนั้นจึงพิจารณาเปิด tenant gate
2. เพิ่ม subscription, immutable plan snapshot, checkout intent, payment event และ usage ledger ในฐานจริง พร้อมการจองโควตาแบบ atomic และ backup/restore ที่หยุด automation หลัง restore
3. เชื่อมธนาคาร/ผู้ให้บริการรับชำระที่เจ้าของเลือกและทดสอบลายเซ็น webhook, idempotency, event สลับลำดับ, refund และ sandbox ก่อนเปิดรับเงินจริง ขณะนี้ยังไม่มี API/credential จึงไม่มีทางยืนยันการจ่ายเงินจริง
4. ตรวจการตั้งค่า edge/WAF, proxy trust และ origin firewall ในบัญชี hosting จริง และทดสอบโหลดหลายบัญชีด้วยฐาน/ขนาดข้อมูลเป้าหมาย

เจ้าของอนุญาต migration นี้โดยเฉพาะวันที่ 3 ธันวาคม 2026 ก่อนรันมี backup ใหม่ที่เข้ารหัสและตรวจด้วย `--check` จากนั้น `prisma migrate deploy` บน Supabase จริงสำเร็จและ `migrate status` รายงานว่าฐานเป็นปัจจุบัน ตรวจ Role `Member` แล้วมีสิทธิ์ Pro ครบ และไม่มี MemberSession ของ Role นี้ค้างอยู่ การ push โค้ดไม่ใช่การอนุญาต migration อื่นหรือเปิดรับชำระเงิน

## หลักฐานตรวจสอบ

- Unit test เฉพาะนโยบาย: ผ่าน 16 รายการ
- `npm test` บน Node 24 ตาม `.nvmrc`: 1,311 ผ่าน, 168 ข้ามเมื่อไม่มี `TEST_DATABASE_URL`
- `npm run build`: ผ่าน; security artifact scan ไม่พบ findings
- DB migration test บน PostgreSQL 18 แบบ Unix socket ไม่มี TCP: ผ่าน 1 รายการ
- `npm run test:ci` บน PostgreSQL 18 ชั่วคราวผ่าน Unix socket ที่ตรงเงื่อนไข restore lab: 1,477 ผ่าน, 2 ข้าม; หยุดฐานชั่วคราวและลบโฟลเดอร์หลังรันแล้ว

เครื่องนี้มี Node 26 เป็นค่าเริ่มต้น ซึ่งทำให้ JSDOM tests ที่ใช้ `localStorage` ล้มเหลว; test เดียวกันผ่านด้วย Node 24. ใช้ Node ตาม `.nvmrc` สำหรับทดสอบและ build
