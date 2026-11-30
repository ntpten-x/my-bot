# แพ็กเกจสมาชิกรายเดือน MY-BOT

สถานะ: **ฉบับร่างสำหรับทดสอบข้อเสนอ ยังไม่เปิดขายหรือให้สิทธิ์ธุรกิจแก่สมาชิก**

## สิ่งที่ใช้งานได้ในรอบนี้

- เจ้าของกำหนดราคา ชื่อ คำอธิบาย โควตา และความสามารถของ 3 แพ็กเกจที่ `/admin/plans` ข้อมูลเก็บใน `Setting` พร้อม revision กันแก้พร้อมกันและ security audit
- สมาชิก Google เห็นแพ็กเกจฉบับร่างที่ `/account` พร้อมข้อความชัดเจนว่ายังซื้อไม่ได้
- ไม่มี checkout, การตัดเงิน, การต่ออายุ, การอนุมัติสิทธิ์จากแพ็กเกจ หรือการเปลี่ยน `TENANT_FEATURES_READY` จาก `false`
- การแก้ราคาไม่มีผลต่อ Role, Session, Workspace หรือข้อมูลธุรกิจเดิม

## ราคาและขอบเขตเริ่มต้นที่เสนอ

| แพ็กเกจ | ราคาเสนอ | ระยะเวลา | แหล่งข้อมูล | คำสำคัญ | โพสต์/รอบ | AI/รอบ | ประวัติ | ข้อความ/กฎ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ทดลองใช้ | ฟรี | 14 วัน | 1 | 5 | 100 | 0 | 7 วัน | 0/0 |
| เริ่มต้น | ฿299 | 30 วัน | 3 | 30 | 3,000 | 300 | 30 วัน | 10/5 |
| โปร | ฿699 | 30 วัน | 10 | 100 | 15,000 | 2,000 | 90 วัน | 50/30 |

ราคาและเพดานเป็น **สมมติฐานเพื่อทดสอบตลาด** ไม่ใช่ต้นทุนที่วัดแล้วหรือข้อเสนอขายที่เปิดรับเงิน ข้อเสนอเทียบเคียง BOT-W ที่ประกาศแพ็กเริ่มต้น ฿179/30 วัน และโปร ฿499/30 วัน ณ วันที่ตรวจ; คู่แข่งไม่ใช่หลักฐานว่าลูกค้าจะยอมจ่ายราคา MY-BOT ([BOT-W ราคาและแพ็กเกจ](https://bot-w.com/pricing)). ค่ารับชำระต้องรวมใน unit economics; Stripe Thailand ประกาศค่าธรรมเนียม PromptPay 1.65% และบัตรในประเทศ 3.65% + ฿10 ต่อรายการ ณ วันที่ตรวจ ([Stripe Thailand pricing](https://stripe.com/en-th/pricing)). ต้องวัดต้นทุน AI, ฐานข้อมูล, backup, support และการเก็บข้อมูลต่อบัญชีก่อนเผยแพร่ราคา

## กติกาสิทธิ์เมื่อพร้อมเปิดจริง

1. `AppUser.status` และ `MemberSession` ต้องยังใช้ได้
2. `TENANT_FEATURES_READY` เปิดได้หลังบังคับ workspace scope ทุก API, worker, device, file และ RLS runtime role แล้วเท่านั้น
3. subscription ต้อง `active` และเวลาอยู่ในช่วง `[startsAt, endsAt)` โดยอ่านเวลาจาก Server
4. ฟีเจอร์ต้องอยู่ทั้งในแพ็กเกจและ Effective Permissions ของ Role; quota ต้องมีเหลือ
5. เจ้าของเดิมมีเส้นทาง business owner แยก ไม่ต้องซื้อแพ็กเกจเพื่อเข้าถึงข้อมูลของตน

ห้ามใช้ชื่อ Role หรือการกดอนุมัติบัญชีแทน subscription และห้ามใช้ subscription แทน workspace/permission check การส่งคอมเมนต์ผ่านเบราว์เซอร์ไม่อยู่ในแพ็กเกจเริ่มต้น; ต้องได้รับความยินยอมและผ่านข้อจำกัดของระบบเดิมแยกต่างหาก

## แบบข้อมูลสำหรับรอบชำระเงินจริง

- `MembershipPlanVersion`: snapshot ของราคา สกุลเงิน ระยะเวลา ขอบเขต และเวลาที่มีผล; แก้แพ็กเกจแล้วไม่เปลี่ยนสัญญาของรอบเดิมย้อนหลัง
- `Subscription`: `userId`, `planVersionId`, `status`, `startsAt`, `endsAt`, `cancelAtPeriodEnd`, `revision`; บัญชีหนึ่งมีรอบ active ได้เพียงหนึ่งรอบตาม constraint ในฐาน
- `CheckoutIntent`: ผู้ใช้และ plan version ที่ Server เลือก, amount/currency, expiry, idempotency key; client ไม่ส่งราคาเอง
- `PaymentEvent`: provider event id unique, payload hash, verification result, receivedAt; เก็บเหตุการณ์ซ้ำได้แบบ idempotent แต่ใช้สิทธิ์ครั้งเดียว
- `Invoice/Receipt`: เลขอ้างอิง, ยอดที่เรียกเก็บ, สถานะ, เวลา, refund/credit; อย่าเก็บข้อมูลบัตรหรือสลิปในตารางสมาชิก
- `UsageCounter`: workspace, feature, period, used/reserved; การจองโควตาและผลสำเร็จต้องเป็น atomic เพื่อไม่ให้หลาย worker ใช้เกินเพดาน

สถานะหลัก: `pending_payment → active → expired`; การยกเลิกระหว่างรอบเป็น `cancel_at_period_end` โดยยังใช้ถึง `endsAt`; เงินไม่สำเร็จเป็น `payment_failed` และ **ไม่เปิดสิทธิ์** การคืนเงิน/chargeback ต้องหยุดต่ออายุและคำนวณสิทธิ์ตามนโยบายที่เจ้าของกำหนด แยก `trial` จาก paid; ไม่ต่ออายุหรือตัดเงินอัตโนมัติโดยไม่มี consent ที่บันทึกไว้

## เกณฑ์ก่อนเปิดขาย

- เลือก provider/วิธีชำระเงินและทดสอบ webhook signature, replay, duplicate, out-of-order, timeout และ refund ใน sandbox; ไม่ใช้ redirect success เป็นหลักฐานชำระ
- ทำ tenant isolation และ quota enforcement ทั้งหน้าเว็บ API worker extension และ export; ทดสอบสองบัญชีในฐานทดสอบแยก รวม direct API calls
- ทำ backup/restore ของข้อมูล billing, บันทึก audit และตรวจว่า restore ไม่เริ่มต่ออายุหรือส่งคำสั่งชำระซ้ำ
- ตกลงราคาแสดงรวม/ไม่รวม VAT, เงื่อนไขต่ออายุ ยกเลิก คืนเงิน ใบเสร็จ และข้อความหน้า checkout ก่อนเก็บเงินจริง
- ทดสอบ paid pilot 2–3 ราย วัดต้นทุน/รายและการต่ออายุ ก่อนล็อกราคาเป็น public

ห้ามรัน migration กับฐาน Supabase ที่ใช้งานจริงหรือทดสอบชำระเงินจริงโดยไม่มีคำสั่งเจ้าของแยกต่างหาก
