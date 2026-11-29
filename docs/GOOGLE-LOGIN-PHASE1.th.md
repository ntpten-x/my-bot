# Google Login และจัดการผู้ใช้: ระยะที่ 1

## สิ่งที่มีในโค้ดระยะนี้

- Google Authorization Code + PKCE S256 ผ่าน Passport.js โดยไม่เพิ่ม Express Session
- State ผูกกับเบราว์เซอร์ เก็บในฐานข้อมูลแบบใช้ครั้งเดียวและหมดอายุใน 5 นาที
- ผูก Verified Google Subject ของเจ้าของกับบัญชีเจ้าของเดิม โดยอีเมลตรง `GOOGLE_OWNER_EMAIL`
- ตามคำสั่งเจ้าของล่าสุด Google Owner ไม่ต้องผ่าน MFA ของแอปซ้ำ รวมถึงไม่บังคับตั้ง Authenticator หลัง Login
- Session Google มีชนิดการยืนยันตัวตน, User ID และ Auth Version ที่ลงลายเซ็น โดยตรวจการผูกเจ้าของ/สถานะ/เวอร์ชันซ้ำทุก Request ไม่บันทึกว่าได้ผ่าน TOTP ทั้งที่ไม่ได้กรอก
- ช่องทางรหัสผ่านสำรองยังคง MFA เดิมถ้าเคยเปิดไว้ ไม่ลบ Secret หรือ Recovery Code เดิมอัตโนมัติ แนะนำให้เปิด 2-Step Verification ของ Google เพราะ Google Login ไม่ได้รับรองว่าบัญชีนั้นเปิด MFA อยู่
- บัญชี Google อื่นลงทะเบียนเป็น `pending` มี Workspace ของตนเอง แต่ยังเข้าได้เฉพาะ `/account`
- `/admin/users` จัดการสถานะ/Role และเพิกถอน Session ผู้ใช้
- `/admin/roles` สร้าง ทำสำเนา แก้ไขสิทธิ์ ทบทวนผลกระทบ ลบ Role ที่ไม่ถูกใช้งาน และเลือก Role ผู้สมัครใหม่
- ตรวจ Revision ก่อนเปลี่ยนสิทธิ์ และบันทึกลง Security Audit Hash Chain เดิม
- Backup v3 ครอบคลุม User/Identity/Role โดยไม่สำรอง OAuth Attempts, MFA Challenges หรือ Member Sessions

## สิ่งที่ยังไม่เปิด

**ยังไม่ใช่การเปิดระบบหลายผู้ใช้ครบวงจร** ตารางธุรกิจ, API, Worker และ Extension ของระบบเดิมยังไม่ได้ย้ายขอบเขตข้อมูลทั้งหมด

`TENANT_FEATURES_READY` ใน `src/lib/identity/permissions.ts` จึงตั้งเป็น `false` ในโค้ด ไม่มี Environment Flag ที่เปิดข้าม Gate นี้ได้ การอนุมัติบัญชีหรือเพิ่ม Permission ไม่ทำให้ผู้ใช้ใหม่เข้าถึงข้อมูลเดิม

Member Sessions แยก Cookie/รูปแบบ Credential/ตารางออกจาก Session เจ้าของ และผ่าน `getSession()`/`authed()` เดิมไม่ได้ แม้สร้าง Role ชื่อ Admin หรือเลือกสิทธิ์ Platform ทั้งหมดก็ตาม

ระยะนี้ **เฉพาะเจ้าของที่ใช้ Session เดิม** จัดการ Users/Roles ได้ การมอบหมายสิทธิ์จัดการระบบให้ผู้ใช้คนอื่นยังไม่เปิด

แผนระยะต่อไปอยู่ที่ [MULTI-USER-GOOGLE-RBAC.th.md](MULTI-USER-GOOGLE-RBAC.th.md)

## ก่อนเปิด Google Login

1. เปลี่ยน Client Secret ที่เคยส่งผ่านแชตใน Google Cloud ไม่ใช้ค่าที่เปิดเผยแล้ว
2. สำรองข้อมูลและตรวจแผนเปลี่ยน Backup v2 → v3 ให้เรียบร้อย
3. หยุด Web/Worker ที่แชร์ฐานก่อน Update ตามขั้นตอนปกติ แล้วติดตั้ง Dependencies:

   ```powershell
   npm install
   npm run db:migrate
   npm run build
   ```

   Migration นี้เพิ่มตาราง Identity 9 ตารางพร้อม RLS ไม่ย้ายหรือลบโพสต์/แหล่งข้อมูลเดิม แต่ยังต้องผ่านการตรวจและอนุมัติ Migration ก่อนรันกับฐานใช้งานจริง

4. ต้องตั้งบัญชีเจ้าของแบบเดิมให้เรียบร้อยก่อนผ่าน `/setup` ระบบไม่เลือกผู้สมัคร Google คนแรกให้เป็นเจ้าของ
5. ตั้งค่าฝั่ง Server ใน `.env` หรือ Secret Store โดยไม่ส่งค่า Secret ผ่านแชต:

   ```dotenv
   AUTH_URL="http://localhost:8001"
   GOOGLE_LOGIN_ENABLED="1"
   GOOGLE_CLIENT_ID=""
   GOOGLE_CLIENT_SECRET=""
   GOOGLE_OWNER_EMAIL="tenxjob@gmail.com"
   GOOGLE_CALLBACK_URL="http://localhost:8001/api/auth/callback/google"
   ```

   ใส่ Client ID และ Client Secret ใหม่ที่สร้างเองในสองช่องว่าง ไม่มีค่าเริ่มต้นที่ใช้ Login จริงได้

   Windows สามารถกรอก Client Secret ใหม่แบบซ่อนตัวอักษร โดยไม่ใส่ค่าลงประวัติคำสั่ง:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\windows\set-google-secret.ps1
   ```

   คำสั่งนี้บันทึกเฉพาะ Secret ลง `.env` ผ่าน stdin และคง `GOOGLE_LOGIN_ENABLED=0` ไม่รัน Migration หรือเปิด Login ให้อัตโนมัติ

6. Google Cloud → OAuth Web Client:
   - JavaScript origin: `http://localhost:8001`
   - Redirect URI: `http://localhost:8001/api/auth/callback/google`
   - เพิ่มบัญชีเจ้าของและบัญชีทดสอบเป็น Test Users หาก OAuth App ยังอยู่ Testing
7. เริ่ม Web/Worker ใหม่ แล้วเปิด `/login` ปุ่ม Google จะพร้อมใช้เมื่อ Environment ครบและตรวจพบตาราง Identity ครบ 9 ตาราง

`AUTH_URL` เป็น Canonical Origin สำหรับ Authentication หากใช้หลาย Host/หลาย Origin ต้องตั้งให้สอดคล้องกัน Production ต้องใช้ HTTPS และ Redirect URI ของ Production แยกใน Google Cloud

ปุ่มที่พร้อมใช้ตรวจค่า OAuth และตาราง Identity แบบอ่านอย่างเดียว ไม่ยืนยันว่า Client Secret ใช้ได้จริงหรือ Google Consent Screen เปิดรับผู้ใช้ทั่วไปแล้ว หากมีค่า OAuth ครบแต่ยังไม่ได้รัน Migration จะปิดปุ่มแทนการปล่อยให้ไปล้มเหลวด้วย `google_error=setup`

## การเข้าใช้และสิทธิ์

- เจ้าของ Login Google ครั้งแรก: Verified Email ต้องตรงค่าที่กำหนด และมี Legacy Owner เพียงบัญชีเดียว ระบบจึงผูก Subject ถาวร
- บัญชีเจ้าของได้รับ `Super Admin` (`builtin_owner`) อัตโนมัติพร้อมทุก Permission บทบาทนี้แก้ไขไม่ได้ ตั้งเป็น Default ของผู้สมัครใหม่หรือมอบให้คนอื่นไม่ได้ สิทธิ์เจ้าของยังขึ้นกับ Subject ที่ผูกไว้ ไม่ใช่ชื่อ Role
- หลังผูกแล้ว การเปลี่ยนอีเมลใน Environment ไม่ย้ายเจ้าของให้ Subject อื่นโดยอัตโนมัติ
- หากมีอีเมลลงทะเบียนอยู่แล้วแต่เป็นคนละ Google Subject ระบบปฏิเสธ ไม่รวมบัญชีด้วยอีเมลล้วน
- Role เริ่มต้น Member/Viewer/Operator ไม่มีสิทธิ์ส่งคอมเมนต์หรือส่งสรุปภายนอก
- Role ใหม่ไม่มีสิทธิ์ใดโดยอัตโนมัติ สิทธิ์เขียนบางรายการต้องมีสิทธิ์อ่านด้วย
- การแก้ Role เพิกถอน Member Sessions ของบัญชีที่เกี่ยวข้อง
- การระงับบัญชีเพิกถอน Member Sessions และทำให้ Workspace อยู่สถานะระงับ
- แก้สถานะ/Role ของเจ้าของผ่าน API หน้าจัดการไม่ได้
- การเปลี่ยนสิทธิ์ต้องยืนยันตัวตนภายใน 5 นาที หากขึ้น `REAUTH_REQUIRED` ผู้ที่ Login Google ให้กด “ยืนยันด้วย Google” ไม่ต้องกรอก MFA ของแอปซ้ำ ช่องทางรหัสผ่านยังใช้ขั้นตอนเดิม

## Backup และ Restore

Backup ใหม่เป็น v3 และมี `AccessRole`, `AppUser`, `UserIdentity`, `PersonalWorkspace`, `RolePermission`, `IdentityState`

- Credential ชั่วคราวไม่อยู่ใน Backup
- Restore ล้าง Member Sessions/OAuth Attempts/MFA Challenges
- ผู้ใช้ทั่วไปกลับเป็น `pending`, เพิ่ม Auth Version และ Workspace ยังไม่เปิดใช้
- Session และ Device ของระบบเดิมยังถูกเพิกถอนตามกลไก Restore เดิม
- Backup v2 ที่ไม่มีตาราง Identity ต้องใช้ `--allow-legacy` อย่างชัดเจน หลังตรวจว่าสูญเสีย Identity Bindings/Roles ที่ใหม่กว่าได้
- ไม่แก้หรือเขียนทับ Security Audit เก่า เพื่อให้ Hash Chain เดิมยังตรวจสอบได้

## ตรวจสอบโดยไม่แตะบัญชีจริง

```powershell
npx prisma validate
npx tsc --noEmit
npx vitest run tests/pipeline/identity-permissions.test.ts tests/pipeline/google-passport.test.ts tests/pipeline/identity-registry.test.ts tests/pipeline/identity-member-session.test.ts
npx vitest run tests/pipeline/identity-db.test.ts
```

DB Suite ใช้เฉพาะ `TEST_DATABASE_URL` ที่ตั้งไว้อย่างชัดเจนและ Schema ชื่อ `test_identity_*` หากไม่มีจะ Skip ไม่ใช้ `DATABASE_URL` จริงแทน Google/Meta Transport ใน Tests ใช้ของจำลองและไม่ส่งคอมเมนต์จริง

`npm run test:identity-production` เป็น Acceptance แยกสำหรับ Linux/WSL: ต้องใช้ PostgreSQL ชั่วคราวผ่าน Unix Socket ใน `/tmp/opencode/mybot-identity-pg-*` พอร์ต 55440 ตาม Safety Guard ของสคริปต์เท่านั้น สคริปต์สร้าง `test_identity_browser_*`, เปิด Web บน Loopback 8138 โดยไม่เริ่ม Worker และทดสอบหน้า Users/Roles พร้อม Credential จำลอง จากนั้นหยุด Web และลบ Schema ทดสอบของตนเอง ไม่รับ URL ฐานใช้งานจริง

**สถานะการเปิดใช้:** โค้ดมีแล้ว แต่ต้องใส่ OAuth Secret ใหม่ รัน Migration ที่ผ่านการอนุมัติ และทดสอบ Google Consent จริงกับเจ้าของก่อน ห้ามตีความว่าหน้าจัดการ Role คือการแยกข้อมูลธุรกิจครบแล้ว

## ผลตรวจระยะที่ 1 — 28 พฤศจิกายน 2026

- Prisma Validate, Type Check, Lint เฉพาะไฟล์ที่แก้ และ Production Build ผ่าน
- ชุด Unit/Regression: 1,228 ผ่าน / 161 ข้าม โดยปิดการใช้ฐานทดสอบในรอบนี้อย่างชัดเจน
- ชุด Identity DB Integration บน PostgreSQL 18 ชั่วคราว: 7 ผ่าน รวมการสมัครพร้อมกัน, RLS ถูกเปิดครบ, Owner/Member Session Fencing, การเปลี่ยน Role, MFA และ Restore v3
- Production UI/API Acceptance บน Loopback 8138 พร้อมบัญชีจำลอง: ผ่านการสร้าง Role, เลือก Default, อนุมัติผู้ใช้, เพิกถอน Session, ป้องกันการแก้เจ้าของ, ปฏิเสธ Member จาก API เดิม และ Mobile Layout
- หน้า Login บน `localhost:8001`: ผ่าน Desktop/Tablet/Mobile, Dark/Light, Keyboard, Validation และการโหลด CSS
- ไม่มีการใช้ Google Client Secret จริง, ไม่มีการส่ง Meta Comment และไม่มี Migration/Deploy ไปฐานใช้งานจริง

Google Transport ถูก Mock ใน Tests ผลข้างต้น **ไม่ใช่** การยืนยันว่า Client ID/Secret หรือ Google Consent ของบัญชีจริงพร้อมเปิดใช้งานแล้ว

## อัปเดตตามคำสั่งเจ้าของ — Google ไม่ถาม MFA ของแอปซ้ำ

- ทำซ้ำอาการได้: `/api/auth/google` ย้อนกลับด้วย `google_error=setup` แม้ตั้งค่า OAuth ครบ เพราะฐานจริงยังไม่มีตาราง Identity ทั้ง 9 ตาราง จึงยังไม่ถึงขั้น Google Callback หรือ MFA
- เปลี่ยน Status ให้ตรวจตารางแบบอ่านอย่างเดียวด้วย ไม่แสดงปุ่มพร้อมใช้จากค่า Environment อย่างเดียว
- เจ้าของอนุมัติ Migration เพิ่มตารางบน Supabase ที่แชร์กับ Render แล้ว และรันสำเร็จพร้อม RLS ทั้ง 9 ตาราง ไม่ Deploy Render
- ก่อน Migration มี Snapshot v3 แบบเข้ารหัสและตรวจ Integrity ที่ `data/backups/pre-google-identity-2026-11-28T10-08-20-016Z.json.gz.enc` ตาราง Identity ที่ยังไม่มีแทนด้วย Array ว่าง การ Restore ต้องมีโครงสร้างใหม่ก่อนและใช้ขั้นตอนหยุด Worker ตามคู่มือเดิม
- บัญชีเจ้าของจะได้รับ Super Admin หลัง Google ยืนยันตัวตนครั้งแรกเท่านั้น ไม่สร้าง Google Subject หรือ Session ของเจ้าของปลอมเพื่อทดสอบ
- นโยบายใหม่ข้ามเฉพาะ MFA ของแอปสำหรับ Google Owner ที่ตรวจแล้ว ไม่ลบ MFA ของช่องทางรหัสผ่านสำรอง และไม่รับรองว่า Google เปิด 2-Step Verification ให้บัญชีนั้น

### ผลตรวจหลังแก้

- Unit/Regression ทั้งชุด: **1,236 ผ่าน / 162 ข้าม** รอบสุดท้ายจบสะอาด รอบก่อนหน้ามี Worker ของ Vitest ปิดผิดปกติ จึงรันใหม่หลังแยก Build ออกจาก Tests
- Type Check, Lint ไฟล์ที่แก้ และ Production Build ผ่าน Type Check ต้องใช้ Heap มากกว่า 512 MB; รอบสุดท้ายใช้ 1,024 MB
- Identity DB บน PostgreSQL ชั่วคราว: 8 ผ่าน รวม Google Session ที่ไม่ต้องใช้ Local MFA, ลายเซ็นป้องกันการแก้ชนิด/เวอร์ชัน, การเพิกถอน และ Owner Binding
- Password Auth DB Regression ผ่าน 17 ข้อ อีก 1 ข้อ Restore Drill ถูก Safety Guard ปฏิเสธเพราะ Fixture ใช้ Socket ของ Identity แทน Socket Cadence ที่สคริปต์อนุญาต ไม่ขยาย Guard หรือรัน Restore กับฐานจริงเพื่อให้ Test ผ่าน
- Production UI/API แบบจำลองผ่าน: Super Admin ของเจ้าของ, ห้ามใช้บทบาทนี้เป็น Default, การสร้าง Role, อนุมัติ/เพิกถอนผู้ใช้, Member เข้า Legacy API ไม่ได้ และหน้า Security ของ Google ไม่แสดงแบบฟอร์ม MFA ซ้ำ
- เว็บจริงบน Loopback 8001: Health 200, Google Status `enabled: true`, เริ่ม OAuth ได้ 303 ไป `accounts.google.com` พร้อม State และ PKCE S256 แทน `google_error=setup`
- Browser ตรวจปุ่ม Google เปิดใช้จริงและไม่มี Page Error/Overflow บน Desktop/Mobile โดยไม่กดข้ามไป Google
- เปิดเฉพาะ Web ท้องถิ่น ไม่เริ่ม Worker ส่งคอมเมนต์ ไม่ Deploy Render และไม่ทำ Google Consent/Token Exchange แทนเจ้าของ การยืนยัน Client Secret และ Consent จริงยังต้องให้เจ้าของกด Login เอง
