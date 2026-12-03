# ฐานข้อมูลสมาชิกและการคิดโควตา (งานระหว่างพัฒนา)

สถานะ 3 ธันวาคม 2026: งานนี้อยู่ใน branch `feat/member-tenant-billing` และ **ยังไม่รัน migration ใหม่บน Supabase จริง** `TENANT_FEATURES_READY` ยังคงเป็น `false`; API ธุรกิจเดิมและ worker ยังรับเฉพาะเจ้าของระบบเดิม ส่วน `POST /api/account/checkout` ยังตอบ `PAYMENTS_NOT_CONFIGURED` เสมอ

## สิ่งที่เตรียมไว้

- `20261203120000_membership_billing_foundation` เพิ่ม plan snapshot ที่แก้ย้อนหลังไม่ได้, subscription, checkout intent, payment event, invoice, usage counter และ reservation พร้อม foreign key ผูกผู้ใช้กับ workspace, unique key สำหรับเหตุการณ์ซ้ำ, สถานะและยอดเงินที่ตรวจด้วย Postgres constraint
- `20261203130000_member_data_plane` เพิ่ม source, post, keyword และ device ของสมาชิกแยกจากตารางเจ้าของเดิม โพสต์ต้องอ้าง source ใน workspace เดียวกัน และอุปกรณ์ต้องผูกกับเจ้าของ workspace
- ตารางใหม่เปิด RLS; role ของระบบเจ้าของเดิมได้รับสิทธิ์เพื่อ backup/restore เท่านั้น ยังไม่มี role runtime ที่จำกัด workspace สำหรับสมาชิก จึงห้ามเปิด API สมาชิก
- Backup v4 เก็บทั้ง billing และ member data; Restore หยุด subscription, หมดอายุ checkout ที่รอผล, คืน reservation ที่ยังจอง, ตั้ง workspace เป็น pending และเพิกถอน device token ของสมาชิก
- `billing-authority.ts` อ่าน entitlement จาก subscription/role/plan ในฐานจริง และจองโควตาโดยล็อก counter ต่อธุรกรรม ฟังก์ชันนี้ยังไม่เป็นทางเปิดสิทธิ์ธุรกิจ

## ก่อนเปิดใช้งาน

1. แยกทุก business table/route/cache/file/worker/extension token และกำหนด runtime role พร้อม RLS ที่บังคับ workspace จริง ทดสอบสองบัญชีทั้งอ่านและเขียนผ่านเส้นทางใช้งานจริง
2. เลือกผู้ให้บริการชำระเงินและใช้เอกสาร API/sandbox จริงสำหรับ checkout, webhook verification, refund, idempotency, reconciliation และ audit; ห้ามเปิด subscription จาก redirect ของ browser
3. เพิ่มการบังคับ role ∩ plan ∩ subscription ∩ quota ทุก API, worker และ extension รวมถึง final authorize ก่อน comment โดยไม่เริ่ม comment เองจากการซื้อแพ็กเกจ
4. ทดสอบ sandbox, backup/restore, หมดอายุ/ลดแพ็กเกจ, token เก่า, สองบัญชี และเครือข่ายล้มเหลว ก่อนขออนุมัติ migration/rollout บนฐานจริงแยกจากงานนี้

ชุด DB test ใช้ `TEST_DATABASE_URL` ที่ชี้ PostgreSQL ชั่วคราวเท่านั้น ห้ามใช้ฐานจริงในการทดสอบนี้
