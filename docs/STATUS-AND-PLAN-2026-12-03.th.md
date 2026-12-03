# สถานะงานและแผนต่อ — 3 ธันวาคม 2026

เอกสารนี้บันทึกสถานะที่ตรวจจาก Git และโค้ด ณ วันที่ระบุ ไม่ใช่ประกาศเปิดระบบสมาชิกหรือรับชำระเงิน

## งานที่จบและรวมใน `master`

- ระบบเจ้าของเดิม, Google identity ระยะที่ 1, Custom Roles, หน้าสมาชิกที่ยังล็อก และหน้าแสดงราคาแพ็กเกจอยู่บน `master` แล้ว สมาชิกทั่วไปเข้าได้เฉพาะ `/account`; `TENANT_FEATURES_READY=false` และ `POST /api/account/checkout` ตอบ `PAYMENTS_NOT_CONFIGURED`
- งานธีมสว่าง/มืดและเมนู AppShell รวมผ่าน PR #1 และ #2 แล้ว งาน `dev/security-stability` กับ `fix/cloud-readiness` ก็เป็นบรรพบุรุษของ `master` แล้ว จึงไม่มี commit ค้างจากสี่ branch นี้
- เครื่อง Windows ได้ติดตั้ง `node_modules` ใหม่ด้วย Windows `npm ci` หลังพบ binary ของ Linux ใน checkout เดียวกัน ทดสอบ `esbuild` ผ่านและ `/health` ตอบ 200 พร้อม worker/DB ปกติ การซ่อมนี้เป็นสถานะเครื่อง ไม่ใช่ commit ใน Git; อย่าใช้ WSL ติดตั้ง dependencies ทับ `C:\MY-B\node_modules`

## ผลตรวจ Branch หลังรวมงาน

| Branch | สถานะเทียบกับ `master` | เหตุผล |
| --- | --- | --- |
| `feature/theme-dark-light` | รวมแล้ว | commit เป็นบรรพบุรุษของ `master`; remote branch ถูกลบแล้ว |
| `feature/appshell-sidebar-nav` | รวมแล้ว | commit เป็นบรรพบุรุษของ `master`; remote branch ถูกลบแล้ว |
| `origin/dev/security-stability` | รวมแล้ว | commit เป็นบรรพบุรุษของ `master` |
| `origin/fix/cloud-readiness` | รวมแล้ว | commit เป็นบรรพบุรุษของ `master` |
| `feat/member-tenant-billing` | รวมแล้วใน merge commit รอบนี้ | ฐานข้อมูลพร้อมเป็นรากฐาน แต่ระบบสมาชิกยังไม่เปิดใช้ |

`feat/member-tenant-billing` มีตาราง billing/usage และ source/post/keyword/device ของสมาชิก, backup v4, ตัวอ่าน entitlement/จองโควตา, role ฐานข้อมูลที่จำกัด workspace และ DB tests สองบัญชี รายละเอียดอยู่ใน [เอกสารฐานข้อมูลสมาชิก](MEMBER-DATA-BILLING-FOUNDATION.th.md)

## การอนุมัติและ migration ฐานจริง

เจ้าของอนุมัติ migration ทั้งสองชุดและการ merge เข้า `master` แยกต่างหากในวันที่ 3 ธันวาคม 2026 ก่อนรันได้ตรวจ backup แบบเข้ารหัสบนพื้นที่ส่วนตัว, อ่านกลับและ restore ในฐานทดสอบสำเร็จ จากนั้นรัน `20261203120000_membership_billing_foundation` และ `20261203130000_member_data_plane` บน Supabase จริง ตรวจ `prisma migrate status` ว่าครบ 31 migrations และตรวจตารางใหม่ 11 ตารางว่ามี RLS และสิทธิ์อ่านของ role เจ้าของเดิมครบ การรัน migration นี้ไม่เปิด `TENANT_FEATURES_READY` หรือการรับชำระเงิน

## แผนงานต่อและเกณฑ์ผ่าน

1. **แยกข้อมูลสมาชิกให้ครบ**: ผูก business API, cache, file, worker และ extension device/ingest กับ workspace จาก Session ที่ Server ตรวจแล้ว ใช้ role ฐานข้อมูลสมาชิกแยกจาก role เจ้าของ ทดสอบสองบัญชีทั้งอ่าน/เขียน, token เก่า, บัญชีระงับ, bulk/SSE และ backup/restore ก่อนพิจารณาเปลี่ยน `TENANT_FEATURES_READY`
2. **ระบบสมาชิกและโควตา**: บังคับ Role ∩ Plan ∩ Subscription ∩ quota ทุกทาง รวมถึงการตรวจซ้ำก่อนส่งคอมเมนต์ การซื้อแพ็กเกจไม่สั่ง Start หรือแทน consent รายกฎ
3. **ชำระเงินและยกเลิก**: ต้องเลือกผู้ให้บริการและส่งลิงก์เอกสาร API/sandbox ก่อนทำ checkout, webhook, refund, reconciliation และ audit ปุ่มยกเลิกยังไม่มีและยังไม่มีการเรียกเก็บเงินจริง ออกแบบให้ขอยกเลิกได้หลังสมัคร โดยกำหนดผลต่อรอบปัจจุบัน/การคืนเงินจากนโยบายที่ตรวจแล้วก่อนเปิดขาย
4. **ทดสอบก่อนเปิดระบบสมาชิก**: ผ่าน `npm test`, `npm run build`, DB tests บน `TEST_DATABASE_URL` ชั่วคราว, sandbox payment, backup/restore และการตรวจ Render/Supabase จริง ยืนยัน tenant isolation ทุกทางก่อนเปลี่ยน `TENANT_FEATURES_READY`; ตรวจ commit ที่ Render ใช้จริงและ health หลัง deploy รอบนี้

ห้ามส่งคีย์ผ่านแชตหรือ Git และห้ามทดสอบส่งคอมเมนต์ Facebook จริงโดยไม่มีอนุญาตแยก
