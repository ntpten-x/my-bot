# ตรวจระบบสมาชิก แพ็กเกจ สิทธิ์ และการชำระเงิน — 2 ธันวาคม 2026

## ข้อสรุป

**ยังไม่พบทางข้ามสิทธิ์ในเส้นทางที่ตรวจสำหรับการแสดงบัญชีและราคาแบบร่าง แต่ยังไม่พร้อมเปิดขายหรือให้สมาชิกใช้ข้อมูลธุรกิจจริง** ไม่อาจรับรองว่าไม่มีช่องโหว่หรือคอขวดทุกกรณีจากการตรวจโค้ดและข้อมูลขนาดเล็กนี้

ทางเลือกที่เล็กและปลอดภัยที่สุดในระยะนี้คือคง `TENANT_FEATURES_READY=false` และ `POST /api/account/checkout` ที่ปฏิเสธทุกคำขอไว้ จนกว่า tenant isolation, subscription authority, การรับชำระ และการทดสอบสองบัญชีจะครบ ไม่สร้างสิทธิ์ชั่วคราวจาก Role หรือแคตตาล็อกฉบับร่าง

## เส้นทางที่ตรวจ

| เส้นทาง | หลักฐาน | ผล |
| --- | --- | --- |
| Google login → สมาชิก | `src/app/api/auth/callback/google/route.ts` → `src/lib/identity/registry.ts` → `src/lib/identity/member-session.ts` | ตรวจ Google subject/verified email, สร้างบัญชีใหม่เป็น `pending`, ออก credential แบบสุ่มและเก็บ hash, ตรวจสถานะและ authVersion ทุกครั้ง |
| สมาชิก → หน้าและ API บัญชี | `src/app/account/home/page.tsx`, `src/app/account/page.tsx`, `src/app/account/billing/page.tsx`, `src/app/api/account/me/route.ts`, `src/app/api/account/checkout/route.ts` | ต้องมี MemberSession; หน้าแสดงสิทธิ์ที่ล็อก แยกจาก owner business APIs |
| สมาชิก → Owner API | `src/lib/auth.ts`, `src/lib/guard.ts`, `src/app/(app)/layout.tsx`, `src/app/api/admin/identity/route.ts` | Owner session เป็นคนละรูปแบบ credential; MemberSession ไม่ผ่าน `getSession()`/`authed()` และไม่เข้า owner layout |
| แก้แพ็กเกจ | `src/app/api/admin/plans/route.ts` → `src/lib/membership/catalog-store.ts` → `catalog-schema.ts` | ต้องเป็น owner session ล่าสุด, ตรวจ origin/JSON, ตรวจ schema, revision, owner ID ใน transaction พร้อม audit |
| ดูราคา/ชำระเงิน | `src/lib/membership/checkout.ts`, `src/app/api/account/checkout/route.ts` | ราคาอ่านจาก server catalog; `canPay=false`; POST ส่ง `PAYMENTS_NOT_CONFIGURED` โดยไม่สร้าง order/สิทธิ์ |
| Plan + Role | `src/lib/membership/role-plan-policy.ts`, `src/lib/identity/permissions.ts` | เป็นการเทียบเพดานล่วงหน้าเท่านั้น; effective permission ของสมาชิกยังเป็น `[]` เพราะ tenant gate ปิด |

## สิ่งที่แก้ในรอบตรวจ

- ลดรอบอ่านฐานข้อมูลใน `listIdentityAdmin()` โดยอ่าน owner binding ผ่าน relation ในคิวรี `IdentityState` เดิม แทนการอ่าน AppUser เป็นรอบที่สาม; เงื่อนไขตรวจ owner/status เดิมยังอยู่
- `catalogSchema` ปฏิเสธแพ็กเกจที่ประกาศว่าดึงฟีดได้ แต่มี sources, keywords, posts หรือ history เป็น 0
- เพิ่ม test ยืนยันการตรวจ owner binding และโควตาที่ใช้งานไม่ได้

## ข้อจำกัดที่ต้องแก้ก่อนเปิดใช้งานจริง

1. **ตัวกั้นการเปิดขาย:** ยังไม่มี Subscription, CheckoutIntent, PaymentEvent, webhook verification, usage ledger หรือ idempotent entitlement (`docs/MEMBERSHIP-PLANS.th.md`) การเลือกแพ็กเกจไม่ใช่การสมัคร
2. **ตัวกั้นการเปิดฟีเจอร์:** business tables/API/cache/worker/device และ RLS runtime role ยังไม่ได้แยกตาม workspace ครบ (`docs/MULTI-USER-GOOGLE-RBAC.th.md`) ห้ามเปลี่ยน `TENANT_FEATURES_READY` หรือให้ MemberSession ผ่าน legacy APIs
3. **Plan/Role ยังไม่ใช่สิทธิ์ที่ใช้ได้:** Role `Member` ตั้งต้นไม่มีชุดสิทธิ์คอมเมนต์ แม้แพ็ก Pro จะระบุฟีเจอร์นี้ไว้ ต้องตัดสิน default role และตรวจ subscription, quota และ consent ใน server resolver ก่อนเปิดจริง
4. **การป้องกันและทดสอบบน cloud:** `authRateError` ใช้ counter ใน process; การรับโหลดหรือการโจมตีจากหลายต้นทางต้องพึ่ง edge/WAF และการตั้งค่า proxy ที่ยังไม่ได้ยืนยันใน audit นี้ ตาม `docs/SECURITY-ROLLOUT.th.md`
5. **การขยายจำนวนผู้ใช้:** ตัวกรองชื่อ/อีเมลใน `listIdentityAdmin()` ใช้ `contains` และ pagination แบบ offset; ยังไม่มีหลักฐานประสิทธิภาพเมื่อมีผู้ใช้จำนวนมาก ควรทดสอบข้อมูลจำลองขนาดเป้าหมายก่อนเพิ่มดัชนีหรือเปลี่ยน pagination

## หลักฐานประสิทธิภาพและขอบเขตผล

อ่านอย่างเดียวจากฐานที่ตั้งค่าในเครื่อง ณ วันที่ตรวจ: AppUser 2 ราย, MemberSession 1 ราย, AccessRole 4 ราย การอ่าน catalog ใช้ประมาณ 195–197 ms; รายการผู้ใช้/บทบาทหลังอุ่นระบบใช้ 591/579 ms ก่อนแก้ และ 372/379 ms หลังแก้ (วัด 3 ครั้งต่อชุด, ระยะเครือข่ายรวมอยู่ด้วย) ค่านี้ไม่ใช่ load test และไม่รับรอง latency เมื่อมีข้อมูลหรือผู้ใช้พร้อมกันมากขึ้น

ทดสอบด้วย `npm test` และ `npm run build` ก่อน commit; DB tests ที่ต้องใช้ `TEST_DATABASE_URL` จะถูกข้ามหากไม่ได้ตั้งค่า ไม่ทดสอบชำระเงินจริง, webhook ธนาคาร, Facebook comment จริง หรือ migration บนฐานใช้งานจริงในรอบนี้
