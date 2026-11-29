# เปิดใช้ Security ทั้งชุดอย่างปลอดภัย

เดิมเจ้าของเลือก **เตรียมเครื่องมือให้รันเอง** และใช้ **Supabase Storage แบบ Private Bucket** ต่อมาสั่งให้เอเจนต์ดำเนินการให้ จึงเปิดใช้ส่วนที่ตรวจสอบได้ตามบันทึกวันที่ 29 พฤศจิกายน 2026 ด้านล่าง ส่วน Google/Hosting ที่ต้องใช้สิทธิ์เจ้าของยังไม่ถือว่าเสร็จ

## สถานะที่ต้องเข้าใจ

- โค้ดรองรับ Google-only, Runtime Role สิทธิ์จำกัด, คีย์แยก, Backup นอกเครื่องและตรวจ Restore แล้ว แต่ **ยังไม่เปิดใช้จริงเพียงเพราะโค้ด Build ผ่าน**
- `AUTH_MODE` เดิมยังเป็น Mixed/ไม่ตั้งค่า เพื่อไม่ปิดทางเข้าก่อนเจ้าของทดสอบ Google จริง โหมด `google-only` ปิด Password Login, Setup, Reset, Change, Step-up/MFA Mutation ที่ API และไม่รับ Session รหัสผ่านเก่า
- Google Owner ยังไม่ต้องกรอก MFA ของแอปซ้ำ ไม่เปลี่ยน Subject ที่ผูกไว้ ไม่ใช้ชื่อ Role แทนสิทธิ์ และ `TENANT_FEATURES_READY=false` เหมือนเดิม
- ไม่มี Render/WAF API Credentials หรือ Secret ใหม่จาก Google ในเครื่องนี้ ขั้นตอนที่ Console จึงต้องให้เจ้าของทำ ห้ามส่งค่า Secret ในแชต
- ดูผลตรวจเดิมที่ [SECURITY-AUDIT-2026-11-28.th.md](SECURITY-AUDIT-2026-11-28.th.md)

## 1. เตรียมการกู้คืนก่อน

1. เลือกช่วงบำรุงรักษา หยุดคอมเมนต์จากหน้าควบคุมด้วยตนเองก่อน Restart/Deploy ไม่ใช้ Security Test เป็นเหตุให้เปิด Worker หรือส่ง Facebook Comment จริง
2. เก็บ Environment ปัจจุบันใน Password Manager/Secret Store ของเจ้าของ **นอกโฟลเดอร์แอปและนอกบัญชี OS ของ Web Service** รวม Master Key เดิม, คีย์ Backup/Audit เดิม และ Credentials Migration
3. เก็บ Google Backup Codes/Passkey สำรองแยกอุปกรณ์ และทดลองกู้เข้าบัญชี Google ก่อนปิด Password Fallback
4. `BOOTSTRAP_TOKEN` เป็นรหัสกู้คืนระบบเดิม ไม่ใช่ Google Recovery Code และไม่เปิด API Reset เมื่อใช้ Google-only
5. สำรองไฟล์ปัจจุบันด้วย `npm run db:backup` ก่อนเปลี่ยนสิทธิ์/คีย์ ตรวจด้วย `npm run db:restore -- <file> --check` ไม่ใช้ `--replace` กับฐานจริงเพื่อทดสอบ

## 2. Google Secret และบัญชีเจ้าของ — ทำใน Console

1. Google Cloud → OAuth Client เดิม → Rotate/Reset Secret และเพิกถอนค่าที่เคยเปิดเผย สคริปต์ไม่สามารถตรวจยืนยันการ Rotate จาก Google Cloud แทนเจ้าของ
2. ตั้ง Authorized Redirect URI ของ Local และ Production ให้ตรง Origin จริง เช่น Local คือ `http://localhost:8001/api/auth/callback/google` ส่วน Production ใช้ HTTPS Origin ของคุณ ไม่เดาชื่อ Render Service จากตัวอย่าง
3. กรอกค่าใหม่บนเครื่องโดยไม่ใส่ Secret ลง argv/ประวัติคำสั่ง:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\windows\set-google-secret.ps1
   ```

   Helper นี้คง Google Login เป็น 0 ระหว่างตั้งค่า จึงต้องตั้ง `GOOGLE_LOGIN_ENABLED=1` ใหม่เมื่อพร้อม และทดสอบก่อนปิด Password Fallback ไม่รัน Helper กลางช่วง Google-only ที่กำลังให้บริการโดยไม่เตรียม Maintenance

4. ตั้ง Secret ใหม่ใน Render Secret Store/Environment ด้วยค่าเดียวกับ OAuth Client ที่ใช้งานจริง ไม่ใส่ใน `NEXT_PUBLIC_*`
5. Google Account ของเจ้าของ → [Passkeys](https://myaccount.google.com/signinoptions/passkeys) หรือ [2-Step Verification](https://myaccount.google.com/signinoptions/two-step-verification) เจ้าของต้องทำเอง มีลิงก์ในหน้าความปลอดภัยของแอปด้วย
6. Google Login ทั่วไปไม่ส่งหลักฐานว่าบัญชีนั้นเปิด 2-Step อยู่ แอปจึงไม่แสดงข้อความว่าเปิดแล้วจากการ Login สำเร็จเพียงอย่างเดียว

## 3. สร้างชุดคีย์ส่วนตัว — ยังไม่ Activate

รันจาก Repository ด้วย Node 20+ สำหรับ Restore Lab ให้ใช้ Linux/WSL ที่ติดตั้ง PostgreSQL 17/18 Server Tools ไม่รันเป็น root:

```bash
npm run security:prepare
npm run security:prepare -- --write
```

คำสั่งแรกเป็น Plan เท่านั้น คำสั่งที่สองสร้างโฟลเดอร์ `~/.mybot-security/<id>` นอกโปรเจกต์ และพิมพ์เฉพาะ Path ไม่พิมพ์คีย์:

- `stage.json`: Runtime Password ที่สุ่มด้วย CSPRNG และค่าคีย์แยก
- `runtime.env`: **Overlay สำหรับช่วง Cutover ไม่ใช่ไฟล์ที่นำเข้าได้ทันที** มี `AUTH_MODE=google-only` และ `SECURITY_RELEASE_READY=0`
- `complete.json`: Checksum สำหรับกันไฟล์ขาด/เสียหาย ไม่ใช่ลายเซ็นต้านผู้ที่ยึดเครื่องได้แล้ว

Linux ใช้ Directory 0700/File 0600 Windows ต้องตรวจ ACL ให้มีเฉพาะเจ้าของ/ผู้ดูแลที่กำหนด ห้ามนำโฟลเดอร์นี้ขึ้น Git, ZIP ส่วนขยาย หรือ Backup ทั่วไป เก็บสำเนาคีย์กู้คืนออฟไลน์และสำรอง Keyring เก่าไว้ด้วย

ไฟล์เป็น Dotenv Data สำหรับ Import/ตั้งค่า Environment ไม่ใช่ Shell Script ห้าม `source`/รันไฟล์หรือพิมพ์ทั้งไฟล์ลง Console/แชต

Master Key `AI_KEY_SECRET` และ Session Signing Key ไม่ถูกเปลี่ยน การสร้าง Dedicated Backup/Audit Key จะเก็บคีย์ก่อนหน้าใน Keyring เพื่ออ่านไฟล์/ตรวจ Audit เก่าได้ ไม่ตัดคีย์เก่าทิ้งอัตโนมัติ

กำหนด Path ที่ได้เป็นตัวแปร ไม่ใช่ตัวอย่าง Secret:

```bash
Stage="/home/YOUR-USER/.mybot-security/ID-FROM-COMMAND"
```

## 4. Provision Runtime Role แยกจาก Migration

ให้ `DIRECT_URL` อยู่เฉพาะ Environment ของคำสั่งดูแลฐาน/CI Migration ที่เจ้าของควบคุม ห้ามใช้ Admin Credentials เป็น Runtime ของ Web/Worker

```bash
npm run security:runtime-role -- --stage "$Stage"
npm run security:runtime-role -- --stage "$Stage" --apply
```

- Plan ไม่ติดต่อฐานเพื่อเปลี่ยนสิทธิ์ `--apply` สร้าง `mybot_app` และกลุ่ม `mybot_app_access` ใหม่ใน Transaction เดียว
- ส่ง SCRAM-SHA-256 Verifier ไปให้ PostgreSQL ไม่ใส่ Runtime Password แบบ Plaintext ใน SQL Statement/Activity
- ต้องมี Migration/RLS ครบทุก Model ก่อน ให้เฉพาะ CRUD ของตารางแอปที่ระบุ ไม่ให้ DDL/TRUNCATE ต่อตารางแอปหรืออ่าน `_prisma_migrations` และไม่ให้แก้/ลบ Audit History ไม่เปลี่ยน PUBLIC/Provider Grants ของทั้งฐานโดยอัตโนมัติ
- ไม่แก้สิทธิ์ Role เดิม ไม่สลับ `.env`/Render ให้อัตโนมัติ และไม่เปลี่ยน Password ของ Role ที่มีอยู่แล้ว หากพบ Role เดิมจะหยุดให้ตรวจ ไม่ Retry ด้วยการ Reset Credentials
- หากต้องหมุน Runtime Credentials รอบถัดไป ให้เตรียม Stage ใหม่ด้วย `--login mybot_app_YYYYMM` ซึ่งสร้าง Login ใหม่แทนการ Reset ของเดิม ทดสอบและสลับครบทุก Host ก่อนให้ผู้ดูแลเพิกถอน Login เก่าแยกต่างหาก
- ถ้า PUBLIC/Provider Grants ทำให้ Role ใหม่สร้างตารางได้ จะ Rollback ต้องให้ผู้ดูแล Provider ตรวจ ACL ก่อน ไม่สั่ง Revoke สิทธิ์ร่วมของระบบอื่นโดยอัตโนมัติ
- Runtime URL ใน `runtime.env` รักษา Pooler Suffix/TLS/Connection Options เดิม และไม่อนุญาตปิด TLS กับปลายทาง Internet
- Policies นี้อนุญาตเฉพาะ Role ฝั่ง Server ของระบบ Owner-only ไม่ใช่การแยกข้อมูล Tenant ห้ามเปิด Business Features ให้ Member จากการมี Role นี้
- ฐานจำลองทดสอบด้วยการเชื่อมต่อเป็น Login ใหม่จริง ไม่ใช่แค่ `SET ROLE` จาก Superuser Session

## 5. Private Supabase Backup พร้อมตรวจ Readback และ Restore

เปิด `runtime.env` ด้วย Editor ในเครื่อง กรอกเฉพาะค่าที่มาจากโปรเจกต์ Supabase ที่คุณเป็นเจ้าของ:

```dotenv
BACKUP_STORAGE="supabase"
BACKUP_SUPABASE_URL="https://YOUR-OWNED-PROJECT.supabase.co"
BACKUP_SUPABASE_BUCKET="mybot-backups"
BACKUP_SUPABASE_SERVICE_ROLE_KEY=""
```

ช่อง Key ต้องใส่จริงผ่านเครื่อง/Secret Store ไม่ใช่ส่งในแชต แนะนำโปรเจกต์ Backup แยกจากฐานธุรกิจ หากใช้ Service Role ของโปรเจกต์ธุรกิจ คีย์นี้มีสิทธิ์กว้างกว่าการเขียน Bucket เดียว ต้องจำกัดให้เฉพาะ Backup Process ที่จำเป็น ไม่ใส่ใน Browser หรือ `NEXT_PUBLIC_*`

```bash
npm run security:backup-test -- --stage "$Stage" --lab
```

คำสั่งนี้ทำเฉพาะ Backup/Verification ไม่ Activate `.env`:

- ใช้ Runtime URL ใหม่ อ่านข้อมูลและ Metadata ตามสิทธิ์ที่ Provision แล้ว สร้างไฟล์เข้ารหัสด้วย Dedicated Backup Key
- สร้าง Bucket แบบ Private หากยังไม่มี หาก Bucket เดิม Public จะหยุด ไม่เปลี่ยน Bucket ที่มีอยู่ให้เอง
- อัปโหลด Backup และ Audit Export แบบเข้ารหัส ไม่ส่งกุญแจไป Storage
- อ่านวัตถุผ่าน Authenticated Endpoint กลับมา ตรวจขนาด/SHA-256 ไม่ถือว่า HTTP 2xx เท่ากับกู้คืนได้ และไม่ตาม Redirect พร้อม Credentials
- ขนาดไฟล์สูงสุดฝั่งสคริปต์ 256 MiB และต้องไม่เกิน Limit/Quota จริงของ Supabase Plan/Bucket (Free Plan อาจต่ำกว่านี้) ไม่เพิ่ม Limit/อัปเกรดบริการที่คิดเงินให้เอง; Object Key มี Content Digest ไม่เขียนทับไฟล์ชื่อเดียวกันที่มีเนื้อหาคนละชุด
- Restore ลง PostgreSQL ชั่วคราวผ่าน Unix Socket 0700 เท่านั้น ไม่มี TCP Listener ใช้ Schema `test_restore_drill_*` ไม่ส่งไปฐานจริง ไม่เริ่ม Web/Worker และการ Restore ปิด Automation/เพิกถอน Session ตามนโยบายเดิม
- หยุดและลบ Cluster ที่สคริปต์สร้างเองหลังจบ ถ้าหยุดไม่ได้จะไม่ลบไฟล์ของ Cluster ที่อาจกำลังรัน
- เขียน `backup-verified.json` ใน Stage เมื่อผ่าน โดยไม่เก็บ Secret ในรายงาน ผ่านเฉพาะ Upload โดยไม่มี `--lab` จะยังไม่ผ่าน Readiness

เจ้าของต้องเก็บคีย์กู้คืนแยกจาก Bucket ลองดาวน์โหลดไฟล์จริงและรัน `npm run security:restore-lab -- <downloaded-file>` ด้วย Keyring ที่เก็บออฟไลน์ด้วย การทดสอบบนไฟล์ท้องถิ่นหลังเทียบ Digest ของ Remote ไม่แทนการทดสอบสิทธิ์กู้คืนของเจ้าของจากอีกอุปกรณ์

Bucket มีประวัติแยกตาม Digest ต้องตั้ง Retention/สิทธิ์ลบที่เหมาะสมใน Storage Console ไม่ทำ Remote Purge อัตโนมัติในรอบนี้

## 6. Hosting / TLS / WAF / Rate Limit / Alert

เครื่องนี้ไม่มีสิทธิ์จัดการ Hosting ให้ จึงเตรียมคำสั่งตรวจแบบ Passive:

```bash
npm run security:hosting -- --origin https://YOUR-OWNED-PUBLIC-HOST
```

ตรวจ HTTPS, HTTP Redirect, HSTS, CSP, No-cache, Fingerprint และ Public Health เท่านั้น **ไม่ยืนยันว่า WAF/Origin Firewall/Proxy Hop ตั้งถูกต้อง** และไม่ยิง SQLi/XSS Payload ไป Production

ใน Render/Reverse Proxy/WAF Console ให้เจ้าของตรวจ:

1. เปิด HTTPS Redirect และ TLS Certificate ที่ถูกต้อง ไม่เปิด Next Dev/Inspector/Debug Port สู่ Internet
2. ตั้ง `AUTH_URL` และ OAuth Callback เป็น HTTPS Origin จริง ตรวจว่า Proxy เขียนทับ Forwarded Headers ตั้ง `TRUST_PROXY_HOPS` ตาม Topology ที่ตรวจจริง ไม่ตั้งจากการเดา
3. ถ้าใช้ Cloudflare/WAF หน้าบริการ ต้องป้องกันการเข้า Origin โดยตรงตามความสามารถของ Hosting มิฉะนั้น URL `onrender.com` อาจเป็นทางอ้อม WAF ได้ อย่าอ้างว่ามี WAF ครอบคลุมทุกทางเพียงเพราะมี Custom Domain
4. หลัง Google-only เปิดแล้ว สามารถ Block `/api/auth/login`, `/api/auth/setup`, `/api/auth/reset-password` ที่ Edge ซ้ำได้ โดย Server ปิดเองอยู่แล้ว
5. จำกัดความถี่ OAuth เริ่มต้นตาม IP/ช่วงเวลา แต่อย่า Challenge/Cache Callback จน State/PKCE ใช้ไม่ได้ อย่าใส่ JavaScript Challenge หน้า Extension Bearer API เพราะ MV3 Worker ไม่ใช่ Browser Page ที่แก้ Challenge ได้
6. Body Limit ต้องรักษาฟังก์ชันจริง: Auth 16 KiB, Ingest 1.5 MB, Image Upload 4 MB โดยประมาณตาม Server Guard ไม่ตั้ง Global Limit ต่ำจนงานเดิมเสีย
7. ตั้ง Health Monitor แบบมี Timeout/Bounded Backoff และแจ้งเตือนเจ้าของเมื่อ TLS, Availability, Backup/Restore หรือ Login Error ผิดปกติ ตรวจด้วยตัวอย่างเหตุการณ์จำลอง ไม่ส่ง Facebook Comment
8. ตั้งแจ้งเตือน/ขีดจำกัดค่าใช้จ่าย และทบทวน WAF Plan ก่อนเปิดบริการที่คิดเงิน เอเจนต์ไม่ได้สมัคร Plan หรือเปิดค่าใช้จ่ายให้เอง
9. Provider Firewall/WAF, Monitoring Schedule และช่องทางแจ้งเตือน **ยังต้องตั้งใน Console** คำสั่งนี้ไม่ได้ติดตั้งให้เอง

## 7. Candidate Release และปิด Password จริง

1. Build/Test/Deploy Candidate ที่อนุมัติแล้วบนทุก Host โดยยังคง Mixed ชั่วคราว ห้ามเอา `runtime.env` ทั้งไฟล์ไปเปิด Google-only ก่อน Readiness
2. ใช้ชุด Audit Key/Previous Keys เดียวกันทุก Host และคง Master/Session Key เดิม ตรวจ Audit Chain ก่อน/หลังเปลี่ยน คีย์เก่าต้องเก็บจนพ้นช่วงข้อมูลเก่าที่ต้องอ่าน
3. หลัง Backup/Restore และ Hosting Review ผ่าน ให้เจ้าของ Login Google ด้วยบัญชีเจ้าของจริงอีกครั้งบน Candidate Code ภายใน 5 นาทีก่อนรัน:

   ```bash
   npm run security:ready -- --stage "$Stage" \
     --confirm-google-secret-rotated \
     --confirm-recovery-saved \
     --confirm-hosting-reviewed
   ```

   คำสั่งตรวจ Runtime Role จริง/RLS, Backup Proof อายุไม่เกิน 24 ชั่วโมงที่ตรงกับค่าตั้งปัจจุบัน, Owner Binding, Audit Chain และเหตุการณ์ Google Login สำเร็จล่าสุดพร้อม Session ที่ยังไม่หมดอายุ ไม่สร้าง Owner/Google Subject ปลอมเพื่อให้ผ่าน

   Flags การ Rotate/Recovery/Hosting เป็นคำยืนยันของเจ้าของ ไม่ใช่การพิสูจน์จาก Google/Render Console สคริปต์จะบอกข้อจำกัดนี้แม้ผ่าน

4. เมื่อผ่านจึงนำ Overlay ที่ตรวจแล้วไปใช้กับ Host ที่เกี่ยวข้อง ตั้ง `AUTH_MODE=google-only` พร้อมกันตามแผน Maintenance เอา Admin `DIRECT_URL` ออกจาก Runtime; ถ้าระบบ Build ต้องการตัวแปรนี้ ให้ใช้ Runtime URL สิทธิ์จำกัดสำหรับ Generate เท่านั้น และใช้ Admin Connection แยกเฉพาะขั้น Migration
5. `SECURITY_RELEASE_READY=1` ตั้งได้หลังยืนยัน Build/Keyring ทุก Host จริง ไม่ตั้งเพื่อทำให้ Check เป็นสีเขียว Google Owner ไม่ถูกบังคับ Local MFA แม้ Gate เปิดแล้ว
6. เริ่มเฉพาะ Web ที่ต้องตรวจ ทดสอบ Google Owner/Member, Logout, Account Switch, Session Revoke, API ที่ปิดจริง และอุปกรณ์เดิมตามสิทธิ์ ไม่เปิด Worker ส่งคอมเมนต์เพื่อทดสอบ Auth
7. `npm run security:check -- --db`, `npm run security:smoke` และ `npm run security:hosting -- --origin https://YOUR-OWNED-PUBLIC-HOST --require-google-only` ต้องให้ผลตามขอบเขตที่ตรวจ คำสั่งสุดท้ายตรวจ Public Status ว่า Build เป้าหมายปิด Password และ Google/Schema พร้อมจริงด้วย หาก Render ยังเป็น Build เก่าที่ไม่รู้จัก Flag จะไม่ผ่าน อย่าเอาผล Local ไปอ้างว่า Render ผ่าน

## Rollback / Break-glass

- ถ้าค่าตั้งผิด ให้หยุดการเปลี่ยนต่อ ใช้ Environment/Keyring เดิมที่เก็บไว้และบัญชีผู้ดูแล Hosting เพื่อ Rollback ไม่เปิด Password Reset สาธารณะให้ข้าม Google
- การตั้ง `AUTH_MODE=mixed` เป็น Break-glass ที่เปิด Password API กลับ ต้องทำใน Maintenance หลังยืนยันผู้ดูแลและจำกัด Network/Origin ไม่ใช้เป็น Automatic Fallback เมื่อ Google ล่ม
- ถ้ารหัสผ่านสำรองเดิมเปิด Local MFA ไว้ ยังต้องผ่าน MFA เดิม ไม่ลดการยืนยันให้เอง และไม่สัญญาว่าเปิด Mixed อย่างเดียวจะกู้เข้าบัญชีได้
- การกู้คืน Google ให้ใช้ Passkey/Backup Codes ของ Google ไม่ Auto-link Subject ใหม่ด้วยอีเมล ไม่เปลี่ยนเจ้าของหรือรหัสผ่านให้เอง
- `--apply` Role ใหม่ไม่ลดสิทธิ์ Role เดิม จึง Rollback Runtime URL ไปค่าที่เก็บไว้ได้ในช่วงบำรุงรักษา แต่ต้องยอมรับว่าสิทธิ์เก่าสูงและแก้เหตุเดิมก่อนเปิดบริการใหม่
- Restore ฐานจริงต้องหยุดทุก Worker/Host และตรวจ Lease ตามคู่มือเดิม ต้องมีการอนุมัติแยก ไม่ใช้ `security:restore-lab` ไปแตะ Production

## ข้อจำกัดของการดำเนินการ

ไม่ได้ Rotate Secret ที่ Google, เปิด Passkey แทนเจ้าของ หรือตั้ง Render/WAF/Alert จริง ไม่อัปโหลดข้อมูลโดยไม่มี Credentials ไม่รับประกันความปลอดภัย 100%/ป้องกัน AI อ่าน Client Code ได้ทั้งหมด การสลับ `.env` ท้องถิ่นที่เจ้าของอนุมัติและการสำรองจริงมีบันทึกแยกด้านล่าง

## จุดที่พบจากการทดสอบ Production จริงบนฐานจำลอง

ตัวตรวจ Startup เดิมบังคับ `DIRECT_URL` จึงเกิด HTTP 500 แม้ Login ฐานข้อมูลสิทธิ์จำกัดและ CRUD ผ่านแล้ว สาเหตุอยู่ที่ `assertProductionConfig()` ก่อนถึง Auth Handler ไม่ใช่ RLS หรือ Google

แก้ให้ Runtime ตรวจ Master Key, `DATABASE_URL` และ TLS ของฐานระยะไกล ไม่บังคับ Credentials Migration ส่วนรายงาน Readiness สำหรับงาน Deployment/Migration ยังตรวจ `DIRECT_URL` แยกอยู่ มี Regression ใน `tests/pipeline/production-config.test.ts` และ Browser Acceptance ที่รัน Web ด้วย Login ใหม่จริงและ `DIRECT_URL=""`

## ผลตรวจชุดเครื่องมือก่อนเปิดใช้จริง

- Unit/Regression: **1,269 ผ่าน / 167 ข้าม** โดยตั้ง `TEST_DATABASE_URL=disabled-for-unit-run` ในรอบ Unit อย่างชัดเจน
- PostgreSQL Integration บนฐานชั่วคราว: **31 ผ่าน** รวม Runtime Login จริง, Google/Password Session Fencing, Audit/Backup และการเริ่ม–หยุด Restore Lab พร้อมข้อมูลเข้ารหัสจำลอง
- Production Browser/API Acceptance ผ่านบน Runtime Role ที่ไม่ใช่ Owner และไม่มี Admin URL: Password API ทั้ง 6 เส้นทางปิดใน Google-only, หน้า Login ไม่มี Password/Reset/MFA, Owner/Member แยกกัน และหน้าจัดการ Roles ทำงาน
- Supabase Upload Tests ใช้ Transport/Key จำลอง: ตรวจ Private Bucket, ปฏิเสธ Public Bucket/Plaintext/Redirect, เทียบ Readback Digest และตรวจ Tampering **ไม่ใช่การยืนยันว่าอัปโหลดไปโปรเจกต์จริงแล้ว**
- Type Check, Build และ Lint ผ่าน (Lint ยังมี 14 Warnings เดิม); Artifact Gate ตรวจ 199 ไฟล์ ไม่พบรายการต้องห้าม
- Local Security Smoke และ Login Browser Regression ผ่าน ไม่ส่งรหัสผ่านจริง, ไม่ทำ Google Consent/Meta Acceptance แทนเจ้าของ
- ตรวจค่าตั้งจริงแบบอ่านอย่างเดียวแล้วยัง **NOT READY**: Recovery/Audit Key/Off-host Backup/Google-only/All-host Gate และสิทธิ์ Runtime เดิมยังไม่เปิดใช้ตามชุดใหม่ เพราะเจ้าของเลือกนำสคริปต์ไปทำเอง ไม่เปลี่ยน Flag เพื่อทำให้รายงานเป็นสีเขียว
- ไม่มีการเขียน `.env` ที่ใช้งาน, Provision Role บนฐานจริง, Rotate Google Secret, Commit/Push/Deploy หรือเริ่ม Worker ในรอบนี้

## เปิดใช้จริงบางส่วน — 29 พฤศจิกายน 2026

หลังเจ้าของสั่งให้ดำเนินการให้:

- สำรองข้อมูลฐานจริงแบบเข้ารหัสก่อนเปลี่ยนค่า
- Provision Login ใหม่ `mybot_app` และกลุ่ม `mybot_app_access` บนฐานจริง ไม่เปลี่ยน Credentials/สิทธิ์ Login เดิม ตรวจด้วย Login ใหม่จริงว่าไม่มีสิทธิ์ยกระดับ/สร้างตาราง และอ่านครบ 57 Model
- ใช้ Credentials Supabase ที่มีอยู่ในเครื่องกับ Bucket ส่วนตัว อัปโหลด Backup ข้อมูลจริงแบบเข้ารหัส ตรวจ Authenticated Readback/SHA-256 และกู้คืนลง PostgreSQL ชั่วคราวผ่านแล้ว ไม่ Restore ทับฐานจริง
- สลับเฉพาะ `.env` ท้องถิ่น: `DATABASE_URL` เป็น Runtime Login ใหม่, `DIRECT_URL` ว่าง, กำหนด Recovery Token, Dedicated Backup Key/Previous Keys และปลายทาง Supabase
- เก็บ `pre-activation.env` สำหรับ Rollback และ `migration.env` สำหรับงานดูแลฐานใน Stage ส่วนตัวใต้ `~/.mybot-security/` นอก Repository ไม่แสดงค่า Secret ในรายงาน ห้ามพิมพ์ไฟล์/นำเข้า Backup ทั่วไป ก่อนรัน Migration ครั้งถัดไปต้องโหลด Admin URL จาก Secret Workflow ส่วนตัวเฉพาะ Process นั้น ไม่ใส่กลับเข้า Web/Worker
- Restart เฉพาะ Web ท้องถิ่นที่เอเจนต์เปิดเอง พอร์ต 8001 ไม่เริ่ม Worker และไม่ส่ง Facebook Comment
- หลังสลับ: Backup จริงซ้ำสำเร็จและตรวจ Remote Object กลับอีกครั้ง, Backup เก่าก่อนสลับและ Backup ใหม่ถอดรหัส/ตรวจ Manifest ผ่าน, Next Production Environment ไม่มีค่าทับจากไฟล์อื่น, Security Smoke และ Browser Login Regression ผ่าน
- ปลายทาง Backup พร้อมใช้งานในเครื่องนี้ ไม่ใช่การยืนยันว่า Worker ทุก Host ถูกเปิด/ตั้ง Daily Backup ครบแล้ว

**ยัง NOT READY สำหรับ Cutover ทั้งระบบ**: Dedicated Audit Key ต้องใช้ชุดเดียวกันทุก Host จึงยังไม่สลับ, `AUTH_MODE` ยังไม่เปลี่ยนเป็น Google-only, `SECURITY_RELEASE_READY` ยังไม่เปิด ไม่มีการเปลี่ยน Master/Session/Google Key, Owner Binding หรือ Tenant Gate

ต้องให้เจ้าของ Rotate Google Secret ผ่านช่องทางส่วนตัว, ยืนยัน Google Login จริงล่าสุด, เก็บ Recovery/Keyring สำรองนอกเครื่อง และให้สิทธิ์/ตรวจ Render/WAF ก่อนดำเนินการส่วนที่เหลือ ไม่ Commit/Push/Deploy ในรอบนี้
