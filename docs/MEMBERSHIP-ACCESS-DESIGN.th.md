# ออกแบบสิทธิ์ร่วมกันระหว่างแพ็กเกจสมาชิกกับบทบาท

สถานะ 2 ธันวาคม 2026: **เตรียมกติกาและหน้าตรวจความเข้ากันได้แล้ว แต่ยังไม่เปิดสิทธิ์ธุรกิจให้สมาชิก** อ่านร่วมกับ [แพ็กเกจสมาชิก](MEMBERSHIP-PLANS.th.md) และ [แผนแยกข้อมูลหลายบัญชี](MULTI-USER-GOOGLE-RBAC.th.md)

## หลักตัดสินสิทธิ์

แพ็กเกจเป็น **เพดานฟีเจอร์และโควตาของพื้นที่** ส่วน Role เป็น **สิทธิ์ของคนในพื้นที่นั้น** การกระทำหนึ่งทำได้เมื่อผ่านทุกชั้นต่อไปนี้:

```text
MemberSession ที่ยังใช้ได้
  ∩ บัญชีและ Workspace ที่ active
  ∩ Tenant isolation ที่ตรวจผ่านแล้ว
  ∩ Subscription ที่ยืนยันจาก Server และยังไม่หมดรอบ
  ∩ สิทธิ์ใน Plan snapshot
  ∩ Permission ของ Role ปัจจุบัน
  ∩ โควตาที่ยังเหลือและข้อกำหนดเฉพาะการกระทำ
```

ค่าใดหาย ไม่ตรง หรือหมดอายุ = ปฏิเสธ โดยตรวจที่ API/Worker/Extension ไม่ใช้การซ่อนปุ่มเป็นการอนุญาต เจ้าของระบบเดิมยังใช้เส้นทาง Legacy Owner แยกจาก Subscription และไม่ควรนำ `builtin_owner` ไปให้สมาชิกอื่น [OWASP แนะนำให้ปฏิเสธโดยปริยายและตรวจสิทธิ์ทุก request](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)

## จับคู่ฟีเจอร์กับ Role

รหัสสิทธิ์ที่แพ็กเกจรองรับอยู่ใน `src/lib/membership/role-plan-policy.ts` เพื่อใช้ตรวจ **ความเข้ากันได้ล่วงหน้า** ข้อมูลแพ็กเกจฉบับร่างไม่ใช่หลักฐานว่าจ่ายเงินแล้ว

| การใช้งาน | ทดลอง / เริ่มต้น | โปร | Role ต้องมีเพื่อใช้งานครบ |
| --- | --- | --- | --- |
| อ่านฟีด | ได้ | ได้ | `posts.read` |
| ตั้งแหล่งข้อมูลและดึงฟีด | ได้ | ได้ | `sources.read/create/update/fetch`, `devices.read/pair`, `collector.ingest` และ `posts.read` |
| คอมเมนต์อัตโนมัติ | ไม่ได้ | มีสิทธิ์เมื่อเปิดระบบและยินยอม | `comments.read/rules.manage/control`, `templates.read/manage`, `rules.read/manage` |
| จัดการผู้ใช้/บทบาท/ระบบ | ไม่ได้จากแพ็กเกจ | ไม่ได้จากแพ็กเกจ | สิทธิ์ Platform แยก และตรวจเจ้าของ/ผู้กระทำอีกชั้น |

การเพิกถอนอุปกรณ์ของตัวเองเป็นงานความปลอดภัยของบัญชี ควรมีทางทำได้แม้แพ็กเกจหมดอายุ ไม่ผูกกับปุ่มเติมสิทธิ์ฟีด ส่วน Dashboard/Pipeline/Export ไม่อยู่ในแพ็กเริ่มต้นตามข้อเสนอปัจจุบัน

Role `Member` เริ่มต้นมีสิทธิ์ที่แพ็ก Pro ต้องใช้แล้ว แต่ Trial/Starter ยังถูกเพดานแพ็กจำกัดให้ใช้ฟีดเท่านั้น Migration เพิ่มสิทธิ์ให้ Role เดิมและเพิกถอน MemberSession ของผู้ใช้ Role นั้น รันบนฐานใช้งานจริงตามการอนุญาตของเจ้าของวันที่ 3 ธันวาคม 2026 และตรวจว่ามีสิทธิ์ครบกับไม่มี Session ค้างแล้ว ที่ `/admin/roles` เจ้าของเห็นสถานะความเข้ากันได้ และกดเติมชุดสิทธิ์ลง **ร่าง Role** อื่นได้ จากนั้นทบทวน diff กับจำนวนผู้ใช้และบันทึกตามขั้นตอนเดิม การเพิ่มสิทธิ์ Role เพียงอย่างเดียวไม่ข้าม Plan, Subscription หรือ Tenant gate ผู้ใช้ที่ใช้ Role แบบ Viewer หรือ Custom อาจถูกจำกัดเพิ่มได้

## สถานะการสมัครและโควตาที่ต้องสร้างก่อนเปิดขาย

- เก็บ Subscription ผูกกับ `workspaceId`, `planId`, `planRevision`, snapshot ของฟีเจอร์/โควตา, `periodStart`, `periodEnd`, `status` และ `authzRevision` ไม่อ่านราคาหรือเพดานจาก draft ล่าสุดเพื่อเปลี่ยนสิทธิ์ย้อนหลังโดยไม่ตั้งใจ
- มีสถานะ `pending`, `active`, `past_due`, `canceled`, `expired`; ให้สิทธิ์เฉพาะ `active` ในช่วงเวลา `[periodStart, periodEnd)` ตามเวลาฝั่ง Server การต่ออายุต้องอาศัยเหตุการณ์ชำระเงินที่ตรวจสอบแล้ว ไม่ใช่หน้า redirect สำเร็จ
- เก็บ Payment Event/Webhook แบบตรวจลายเซ็นและ idempotent; ปฏิเสธเหตุการณ์ซ้ำ สลับลำดับ หรืออ้างบัญชี/Workspace ที่ไม่ตรง และบันทึก audit เมื่อสิทธิ์เปลี่ยน
- ใช้ Usage Ledger ต่อ Workspace + รอบบิล + ชนิดโควตา จองโควตาแบบ atomic ก่อนรับงาน แล้วตัดสินวิธีคืน/ไม่คืนตามสถานะงานที่ชัดเจน ฟีดและคอมเมนต์ใช้เพดานคนละรายการ
- การลดแพ็กเกจหรือหมดอายุต้องหยุดรับงานใหม่และตรวจซ้ำก่อนส่งคอมเมนต์จริง งานที่อาจส่งไปแล้วห้าม retry อัตโนมัติ การซื้อ Pro ไม่สั่ง Start และยังต้องผ่าน consent รายกฎ, pinned device/account, allowlist, quota และ final authorize เดิม
- หลัง Restore ให้ subscription และ automation อยู่ในสถานะหยุดตรวจสอบก่อน; อย่ารันต่ออายุหรือส่งงานจาก event เก่าโดยอัตโนมัติ

## จุดบังคับใช้และลำดับเปิดจริง

1. แยกทุก business table, API, cache, file, worker, extension token และ RLS runtime role ตาม `docs/MULTI-USER-GOOGLE-RBAC.th.md` ให้ครบ ทดสอบสองบัญชีบน disposable DB แล้วจึงพิจารณา `TENANT_FEATURES_READY` ซึ่งยัง hard-coded `false`
2. เพิ่ม Subscription/Payment/Usage models พร้อม Postgres RLS และ backup/restore; ทดสอบสถานะ, เวลา, การชำระซ้ำและการเพิกถอนสิทธิ์ โดย **ไม่รัน migration บน Supabase ที่ใช้งานจริงจนเจ้าของอนุญาตเฉพาะงาน**
3. สร้าง server resolver ที่อ่าน session, workspace, subscription snapshot และ Role จากฐานจริง แล้วใช้ policy เดียวกันใน API/worker/extension ทุกเส้นทาง รวมถึง bulk, SSE, export และการส่งคอมเมนต์
4. ในหน้าผู้ใช้ แสดงแพ็กเกจปัจจุบัน, สิทธิ์ที่ใช้ได้จริง, โควตาใช้ไป/เหลือ, วันหมดรอบ และเหตุผลที่ฟีเจอร์ถูกปิด แยก “แพ็กเกจไม่รวม” จาก “Role ไม่อนุญาต” และ “โควตาหมด” ให้ชัด
5. ทดสอบ sandbox payment, downgrade/expiry, role revocation, device token เก่า, สองบัญชี และข้อผิดพลาดเครือข่ายก่อนเปิดรับเงินจริง

**ขอบเขตที่ลงโค้ดแล้ว:** policy สำหรับ preview และฟังก์ชันตรวจ subscription ที่ต้องผูก user/workspace ตรงกัน, account/workspace active, activation source ถูกต้อง, ไม่หมดรอบ และตัดกับ Role/เพดานแพ็ก พร้อม test ของ Trial/Starter/Pro แต่ยังไม่มี Subscription authority จากฐานจริง, checkout, quota ledger หรือการเปิดสิทธิ์ MemberSession ใน business APIs `TENANT_FEATURES_READY` ยังเป็น `false` เสมอ

หน้า `/account/home` เป็นหน้าหลักสำหรับสมาชิกที่ยังไม่มีแพ็กเกจ: ใช้หน้าตาแอปปกติ แสดงสถานะบัญชีจริง และแสดงส่วนฟีเจอร์ที่ยังล็อกโดยไม่มีข้อมูลสมมติ modal แพ็กเกจเปิดหลังล็อกอินและเมื่อกดเมนูหรือปุ่มใช้งานฟีเจอร์ที่ล็อก แต่ไม่มีการอ่าน/แก้ไขข้อมูลธุรกิจหรือปลดล็อกตาม plan การสมัครและปลดล็อกจริงต้องผ่านเงื่อนไขทุกชั้นข้างต้นก่อน
