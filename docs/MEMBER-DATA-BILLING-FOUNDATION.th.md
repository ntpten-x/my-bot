# ฐานข้อมูลสมาชิกและการคิดโควตา (งานระหว่างพัฒนา)

สถานะ 3 ธันวาคม 2026: งานนี้อยู่ใน branch `feat/member-tenant-billing` และ **ยังไม่รัน migration ใหม่บน Supabase จริง** `TENANT_FEATURES_READY` ยังคงเป็น `false`; API ธุรกิจเดิมและ worker ยังรับเฉพาะเจ้าของระบบเดิม ส่วน `POST /api/account/checkout` ยังตอบ `PAYMENTS_NOT_CONFIGURED` เสมอ

## สิ่งที่เตรียมไว้

- `20261203120000_membership_billing_foundation` เพิ่ม plan snapshot ที่แก้ย้อนหลังไม่ได้, subscription, checkout intent, payment event, invoice, usage counter และ reservation พร้อม foreign key ผูกผู้ใช้กับ workspace, unique key สำหรับเหตุการณ์ซ้ำ, สถานะและยอดเงินที่ตรวจด้วย Postgres constraint
- `20261203130000_member_data_plane` เพิ่ม source, post, keyword และ device ของสมาชิกแยกจากตารางเจ้าของเดิม โพสต์ต้องอ้าง source ใน workspace เดียวกัน และอุปกรณ์ต้องผูกกับเจ้าของ workspace
- ตารางใหม่เปิด RLS; role ของระบบเจ้าของเดิมยังเข้าถึงเพื่อ backup/restore ได้ `member-runtime-role.ts` เตรียม role แยกที่อ่าน/เขียนเฉพาะ source/post/keyword ภายใน workspace ของ transaction และไม่มีสิทธิ์บนตารางเจ้าของเดิมหรือ device token มี DB test สอง workspace แล้ว แต่ยังไม่ provision role นี้บนฐานจริงหรือเชื่อมกับ API สมาชิก
- Backup v4 เก็บทั้ง billing และ member data; Restore หยุด subscription, หมดอายุ checkout ที่รอผล, คืน reservation ที่ยังจอง, ตั้ง workspace เป็น pending และเพิกถอน device token ของสมาชิก
- `billing-authority.ts` อ่าน entitlement จาก subscription/role/plan ในฐานจริง และจองโควตาโดยล็อก counter ต่อธุรกรรม ฟังก์ชันนี้ยังไม่เป็นทางเปิดสิทธิ์ธุรกิจ

เมื่อจะเตรียม role สมาชิกในสภาพแวดล้อมที่ได้รับอนุมัติ ให้ใช้ `npm run security:member-role -- --stage ~/.mybot-security/member-role-2026-12-03 --prepare` เพื่อสร้าง credential ในพื้นที่ส่วนตัว จากนั้นรัน migration ด้วย admin connection แยก และใช้คำสั่งเดิมกับ `--apply` โดยกำหนด `DIRECT_URL` แบบชั่วคราว คำสั่งจะสร้าง role ใหม่เท่านั้นและเขียน `member-runtime.env` ใน stage ส่วนตัว ไม่เปลี่ยน `.env`, Render หรือเปิดฟีเจอร์เอง ห้ามใช้ stage ของ role เจ้าของเดิมหรือส่งไฟล์ stage ผ่านแชต

`MEMBER_DATABASE_URL` ต้องอยู่ฝั่ง Server เท่านั้น และ transaction ต้องรับ `workspaceId` ที่ Server ผูกกับ MemberSession หลังตรวจ subscription/role แล้ว ห้ามรับจาก request body/query โดยตรง การทดสอบ RLS ของสามตารางนี้ยังไม่ใช่หลักฐานว่า API, worker, extension และ cache ทั้งระบบแยก tenant ครบ

## ก่อนเปิดใช้งาน

1. แยกทุก business table/route/cache/file/worker/extension token, เชื่อม runtime role สมาชิกกับ API และทดสอบสองบัญชีทั้งอ่านและเขียนผ่านเส้นทางใช้งานจริง
2. เลือกผู้ให้บริการชำระเงินและใช้เอกสาร API/sandbox จริงสำหรับ checkout, webhook verification, refund, idempotency, reconciliation และ audit; ห้ามเปิด subscription จาก redirect ของ browser
3. เพิ่มการบังคับ role ∩ plan ∩ subscription ∩ quota ทุก API, worker และ extension รวมถึง final authorize ก่อน comment โดยไม่เริ่ม comment เองจากการซื้อแพ็กเกจ
4. ทดสอบ sandbox, backup/restore, หมดอายุ/ลดแพ็กเกจ, token เก่า, สองบัญชี และเครือข่ายล้มเหลว ก่อนขออนุมัติ migration/rollout บนฐานจริงแยกจากงานนี้

ชุด DB test ใช้ `TEST_DATABASE_URL` ที่ชี้ PostgreSQL ชั่วคราวเท่านั้น ห้ามใช้ฐานจริงในการทดสอบนี้
