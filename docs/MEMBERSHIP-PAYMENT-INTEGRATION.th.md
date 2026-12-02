# ระบบชำระเงินสมาชิก: ขั้นเตรียมเชื่อมธนาคาร

สถานะ ณ รอบนี้: **แสดงสรุปยอดได้ แต่ยังรับชำระหรือสมัครแพ็กเกจไม่ได้** ไม่มี API ธนาคารและยังไม่เปิดพื้นที่ธุรกิจแยกสมาชิก (`TENANT_FEATURES_READY=false`) ห้ามนำหน้าสรุปยอดหรือผลทดสอบมาสรุปว่าเปิดขายแล้ว

## เส้นทางที่มีแล้ว

1. สมาชิก Google ที่มี `MemberSession` เปิด `/account` แล้วเลือก “ดูสรุปแพ็กเกจ” เพื่อไป `/account/billing?plan=trial|starter|pro`
2. หน้าสรุปแสดงราคา/ระยะเวลา/สิ่งที่รวมจาก catalog ฉบับปัจจุบันของ Server ปุ่มสมัคร/จ่ายเงินปิดอยู่ ไม่มี QR เลขบัญชี หรือลิงก์ไปธนาคาร
3. `GET /api/account/checkout?plan=...` เป็น quote สำหรับแสดงผล (`canPay:false`, `paymentReference:null`) ราคาเป็นหน่วยสตางค์ สกุล THB และมี revision ของ catalog; ไม่รับยอดเงินจาก client
4. `POST /api/account/checkout` ผ่านการตรวจ Origin/Session แล้วตอบ `503 PAYMENTS_NOT_CONFIGURED` เสมอ ไม่อ่าน payload เพื่อสร้างธุรกรรม ไม่สร้าง subscription หรือสิทธิ์

Catalog ยังเป็น **ราคาเสนอฉบับร่าง** แก้ได้ที่ `/admin/plans`; quote ไม่ใช่ใบแจ้งหนี้หรือการจองราคา ไม่มีข้อมูลคำสั่งซื้อเก็บในฐาน และการดู quote ไม่เริ่มรอบแพ็กเกจ

## งานเชื่อมธนาคารเมื่อได้ API

- ยืนยันวิธีรับเงินของธนาคาร (เช่น QR/redirect/โอนยืนยัน), sandbox, เงื่อนไขสถานะ, callback/webhook, signature, refund และ idempotency จากเอกสารจริงก่อนเขียน adapter; เก็บ credentials ใน Secret Store ฝั่ง Server เท่านั้น
- สร้าง `CheckoutIntent`/`PaymentEvent`/`Subscription` และ immutable plan-price snapshot ตามแบบใน [แผนแพ็กเกจ](MEMBERSHIP-PLANS.th.md) พร้อม migration, RLS, backup/restore และ audit; client เลือกเพียง plan id, Server คำนวณยอดใหม่ทุกครั้ง
- ยืนยันผลชำระจากธนาคารที่ตรวจลายเซ็นหรือ query สถานะฝั่ง Server เท่านั้น ตรวจ amount/currency/order/member ให้ตรง และบันทึก provider event id แบบ unique เพื่อรับ callback ซ้ำหรือสลับลำดับได้; หน้า redirect สำเร็จไม่เปิดสิทธิ์
- เปิด subscription เฉพาะเมื่อธุรกรรมได้รับการยืนยันและ tenant isolation, Role ∩ Plan, quota enforcement ผ่านครบทั้ง API/worker/extension; การซื้อโปรไม่สั่ง Start คอมเมนต์และไม่แทน consent รายกฎ
- กำหนด VAT, ใบเสร็จ, การยกเลิก, คืนเงิน, การหมดอายุ, การต่ออายุและความยินยอมก่อนเปิดรับเงินจริง; ทดสอบ sandbox และสองบัญชีแยกข้อมูล ก่อน rollout

ห้ามรัน migration กับ Supabase ที่ใช้งานจริงหรือทดสอบชำระจริงโดยไม่มีคำสั่งเจ้าของแยกต่างหาก
