# ตรวจความปลอดภัย Login/Auth และพื้นผิวเว็บ — 28 พฤศจิกายน 2026

## ข้อสรุป

**ยังไม่รับรองว่า Production มีความปลอดภัยสูงครบวงจร** แม้มีมาตรการหลายชั้นและเพิ่ม Regression Tests แล้ว ยังต้องแยกสิทธิ์ฐานข้อมูล, จัดการคีย์และ Backup, ตรวจ Google จริง และตั้งค่าฝั่ง Hosting ให้ครบ ไม่มีการรับประกันว่าเว็บป้องกันทุกการโจมตีได้ 100%

ขอบเขตรอบนี้: อ่าน Source/เส้นทาง API, ตรวจแพ็กเกจ, ตรวจค่าตั้งและสิทธิ์ฐานจริงแบบอ่านอย่างเดียว, ทดสอบโจมตีด้วยข้อมูลจำลองบนเครื่อง และตรวจ Production Build ท้องถิ่น **ไม่ใช่ Penetration Test บน Render** ไม่ Deploy, ไม่เปลี่ยนสิทธิ์ฐานจริง, ไม่ส่งคอมเมนต์ และไม่เปลี่ยนนโยบาย Google Owner ที่ไม่ใช้ MFA ของแอปซ้ำ

## จุดที่พบและแก้

### 1. ZIP ส่วนขยายอาจพ่วงไฟล์ความลับหรือ Symlink — ปานกลาง

- เส้นทาง: `/api/extension-download` → `extensionZip()` → `extensionFiles()` และตัวแพ็ก Desktop ที่เรียก Helper เดียวกัน
- เดิมเดินทั้งโฟลเดอร์แบบ Blocklist และใช้ `statSync` ตาม Symlink ถ้ามีคนเผลอวาง `.env`, Backup หรือไฟล์อื่นในโฟลเดอร์ ส่วนขยายที่ดาวน์โหลดจะพ่วงไฟล์นั้น ไม่พบหลักฐานว่ามีไฟล์ความลับจริงหลุดจากกรณีนี้
- ทำซ้ำด้วย Marker จำลองและ Symlink ในโฟลเดอร์ชั่วคราวได้ ไม่มีการอ่านหรือแนบ Secret จริงใน Fixture
- แก้ `src/lib/extension-package.ts` ให้ใช้ `EXTENSION_PUBLIC_FILES`, รับเฉพาะไฟล์ปกติ, เปิดด้วย `O_NOFOLLOW` บนระบบที่รองรับ และอ่านจาก File Descriptor เดิม
- Tests: `tests/pipeline/extension-package.test.ts`, `tests/pipeline/web-security-hardening.test.ts`

### 2. Auth Mutation ไม่บังคับ HTTPS สำหรับ HTTP สาธารณะ — ปานกลาง/Defense-in-depth

- เส้นทาง: Auth Routes/Middleware → `authMutationError()` เดิมตรวจ Origin/JSON แต่ไม่ได้ปิด HTTP สาธารณะที่ไม่มี Origin
- ทำซ้ำด้วย `Request("http://mybot.example/api/auth/login")` ใน Unit Test ได้ ไม่ได้ส่งรหัสผ่านไป Internet เพื่อทดสอบ
- แก้ `src/lib/auth-request.ts`: ต้อง HTTPS หรือเป็น URL และ Host ภายในเครือข่ายท้องถิ่นทั้งคู่ จึงไม่ใช้ Host ที่หน้าตาเหมือน localhost มายกเว้น URL สาธารณะ
- ยังคงรับ HTTPS ที่ส่งผ่าน Reverse Proxy ตาม `isHttpsRequest()` ดังนั้น **Hosting ต้องเขียนทับ Forwarded Headers และต้องไม่เปิด Node Origin ให้ Internet เข้าตรง** การเชื่อ Header ไม่ใช่หลักฐานว่าเชื่อถือ Proxy ได้ทุกแบบ
- Tests: `tests/pipeline/auth-request.test.ts` ครอบคลุม Public HTTP, Host ปลอม, HTTPS Proxy และ Local Alias

### 3. ยอมรับ Content-Type ที่เพียงขึ้นต้นด้วย JSON — ต่ำ/Hardening

- เดิม `startsWith("application/json")` รับ `application/jsonp` และ `application/json-evil` ด้วย แม้ตัวป้องกัน Origin ยังทำงานอยู่ จึงไม่อ้างว่ากรณีนี้เป็น CSRF Bypass สำเร็จ
- แก้ให้เทียบ Media Type ตรงตัว โดยยังรองรับ `application/json; charset=utf-8`
- Tests: `tests/pipeline/auth-request.test.ts`

### 4. ลด Metadata ใน Production — Hardening

- ตั้ง `poweredByHeader: false` และ `productionBrowserSourceMaps: false` ชัดเจนใน `next.config.ts`
- Source Maps เดิมไม่พบว่าเผยแพร่อยู่แล้ว การตั้งค่านี้ล็อกนโยบายไว้ ไม่ใช่หลักฐานว่าเคยมี Source หลุด
- Tests: `tests/pipeline/web-security-hardening.test.ts`

### 5. Release Gate ตรวจไฟล์ที่เบราว์เซอร์โหลดได้

- เพิ่ม `npm run security:artifacts` ตรวจ `.next/static` และ `public` โดยไม่ติดต่อฐานข้อมูลหรือ Network และผูกท้าย `npm run build` อัตโนมัติ ถ้าพบรายการต้องห้าม Build จะจบไม่สำเร็จ
- ปฏิเสธ Source Maps, ไฟล์กุญแจ/ฐานข้อมูล, `.env`, Public Symlink และค่าตั้ง `NEXT_PUBLIC_*` ที่เป็น Secret รวมถึงตรวจค่าความลับใน Environment/`.env` ที่มีความยาวอย่างน้อย 16 ตัวอักษร
- รายงานเฉพาะชื่อฟิลด์/ไฟล์ ไม่พิมพ์ค่า Secret หรือเนื้อหาที่ตรงกัน ต้องรันหลัง Build และใช้ Environment เดียวกับ Build; คีย์ที่อยู่เฉพาะใน Secret Store/DB และไม่มีใน Environment ไม่อยู่ในขอบเขตการเทียบค่า
- Tests: `tests/pipeline/security-artifacts.test.ts` ใช้เฉพาะ Secret จำลองและ Environment แยก
- เพิ่ม `npm run security:smoke` สำหรับ Production Web ท้องถิ่นพอร์ต 8001 เท่านั้น ตรวจ Cookie ปลอม/Member Token ใส่ Cookie เจ้าของ, Anonymous API, CSRF/CORS, Header และ Private Paths ไม่ส่งรหัสผ่านจริงและไม่ติดตาม Redirect ไป Google

## ตรวจตามประเภทการโจมตี

| ประเภท | สิ่งที่ตรวจพบในเส้นทางที่ไล่อ่าน | ขอบเขต/ข้อจำกัด |
| --- | --- | --- |
| SQL Injection | Prisma และ Tagged `$queryRaw` แยกค่าจาก SQL; Raw Unsafe ใน `src/lib/backup-format.ts` เป็น SQL คงที่ | ไม่ใช่การรับรองทุก Query ที่จะเพิ่มในอนาคต; Runtime DB Role ยังมีสิทธิ์เกินจำเป็น |
| XSS | React Escape ข้อความ, `src/lib/safe-url.ts` และ `serialize.ts` ปิด Scheme ที่ไม่ใช่ HTTP(S), CSP Nonce ใน `security-headers.ts`/`middleware.ts` | CSP ยังอนุญาต Inline Style; ผู้เพิ่ม HTML Renderer/URL Path ใหม่ต้องตรวจซ้ำ |
| CSRF | `authMutationError()` ตรวจ Origin, Fetch Metadata และ JSON; Middleware ครอบคลุม Mutation ที่ไม่ใช่ Bearer API v1 | ไม่ใช้ CAPTCHA แทนสิทธิ์หรือ CSRF; Reverse Proxy/Canonical Origin ต้องถูกต้อง |
| Broken Access / IDOR | `getSession()`/`authed()`, Owner Binding, Protected Super Admin, Member Session เข้าได้แค่ `/account`; API Access Audit | **ยังไม่ได้เปิด Business Multi-tenancy**; `TENANT_FEATURES_READY=false` ต้องคงไว้ |
| SSRF | `public-http.ts` ตรวจทุก Redirect และ Pin DNS; `image-download.ts` จำกัด HTTPS/Host/ขนาดและตรวจ Public Address | SMTP/Backup/Storage เป็นปลายทางที่แอดมินกำหนด ไม่ใช่ Sandbox ต่อแอดมินที่ถูกยึดบัญชี |
| Path Traversal | แพ็ก Desktop ใช้รายการไฟล์คงที่; ส่วนขยายเปลี่ยนเป็น Allowlist และไม่ตาม Symlink | File System ที่เครื่องถูกยึด/แก้ไฟล์ Runtime ได้ อยู่นอกการป้องกันของ Web Guard |
| Command Injection | ไม่พบการเรียก Child Process/Shell ในเส้นทาง `src` ที่ตรวจ; Route แพ็กดาวน์โหลดอ่านไฟล์ ไม่รัน Installer บน Server | สคริปต์ติดตั้งฝั่งเจ้าของเป็นขอบเขตแยก ไม่ได้รับรองทุกคำสั่งระบบปฏิบัติการ |
| Mass Assignment | Route เขียนค่าที่ระบุผ่าน Schema/รายการฟิลด์; Identity Admin ใช้ Strict Payload, Revision และ Server-side Owner Binding | ไม่ใช้ชื่อ Role หรือฟิลด์จาก Client เป็นอำนาจเจ้าของ |
| Open Redirect | OAuth Callback/ปลายทางหลัง Login มาจาก Canonical Origin และ Path คงที่ | ไม่เพิ่ม Return URL อิสระโดยไม่ตรวจ Same-origin/Allowlist |
| Leaked Secrets | ตรวจค่าความลับที่มีใน `.env` เทียบกับ `.next/static` โดยไม่พิมพ์ค่า; ไม่พบใน Build ที่ตรวจ; ZIP มี Allowlist | ไม่ใช่การสแกน Git History, Hosting Log, Browser Extension ที่ติดตั้งอื่น หรือ Secret Store ของ Render |
| Old Dependencies | `npm audit --omit=dev` และ `npm audit` ไม่พบรายการช่องโหว่ในฐานข้อมูล ณ วันที่ตรวจ | ไม่รับประกัน Zero-day; ต้องตรวจต่อเนื่องและทดสอบก่อนอัปเดต |
| Debug Mode | Production Build/Start, CSP Production ไม่มี `unsafe-eval`, ไม่เปิด Browser Source Maps และปิด X-Powered-By | ห้ามเปิด Next Dev, Inspector, DevTools Tunnel หรือ Debug Proxy สู่ Internet |

## Login/Auth

- Google ใช้ Authorization Code + State ใช้ครั้งเดียว + Browser Binding + PKCE S256; ใช้ Verified Email สำหรับ Bootstrap เจ้าของ แล้ว Pin ด้วย Provider/Subject (`src/lib/identity/google-passport.ts`, `registry.ts`)
- Cookie เจ้าของ HttpOnly/SameSite=Lax และ Secure เมื่อ HTTPS; Session เป็น Random Credential ลงลายเซ็น เก็บ Digest ใน DB และตรวจอายุ/เวอร์ชัน (`src/lib/auth.ts`)
- Google Session ลงลายเซ็นชนิดการยืนยัน/User ID/Auth Version และตรวจ Owner Binding ซ้ำ จึงไม่รับ Cookie Flag ที่ Client อ้างว่าเป็น Google
- Google Login **ไม่ยืนยันว่าบัญชีนั้นเปิด 2-Step Verification** เจ้าของควรเปิด Passkey/2-Step Verification ที่ Google เอง ไม่เพิ่ม MFA ของแอปกลับโดยไม่ได้รับคำสั่ง
- Password Fallback ยังมี Rate Limit, Bcrypt Capacity, Durable Lockout และนโยบาย MFA เดิม การเอาช่อง MFA ออกจากหน้า Login ไม่ได้เปิดทางให้ข้ามการตรวจฝั่ง Server
- Session ที่ถูกขโมยยังเป็นความเสี่ยง ต้องรักษาความปลอดภัยเครื่อง/Browser/Extension และใช้งานผ่าน HTTPS

## จุดที่ต้องทำต่อก่อนรับรอง Production

1. **สำคัญสูง: Runtime DB Role ยังเป็น Owner หรือมี Superuser/BYPASSRLS** — `npm run security:check -- --db` รายงาน FAIL แม้ทุก 57 Models เปิด RLS แล้ว ต้องจัด Role แบบสิทธิ์น้อยที่สุดและทดสอบทุกงานในฐานจำลองก่อนสลับ `DATABASE_URL`; เก็บ `DIRECT_URL` ฝั่ง Migration เท่านั้น ไม่สลับฐานจริงโดยอัตโนมัติ
2. **สำคัญสูง: Secret ที่เคยเปิดเผยในแชต** — ต้อง Rotate จาก Google Cloud และตั้งใหม่ผ่าน `.env`/Secret Store ตรวจนี้ไม่ยืนยันการ Rotate หรือความถูกต้องของ Google Consent จริง ห้ามนำค่าที่เปิดเผยกลับมาใช้
3. **สำคัญ: คีย์ Audit แยกและ Recovery Token ยังไม่ตั้ง** — ระบบ Recovery ปิดแบบ Fail-closed ไม่ใช่เปิด Reset ให้คนทั่วไป; Audit ใช้ Domain-separated Master Secret เป็น Fallback ต้องตั้ง Dedicated Key ให้ครบทุก Host และเก็บ Previous Key ช่วง Rotate เพื่อไม่ทำให้ Audit Chain เดิมตรวจไม่ได้
4. **สำคัญ: ยังไม่พบ Backup เข้ารหัสนอกเครื่อง** — Backup ในเครื่องอย่างเดียวไม่ป้องกันเครื่องถูกยึด/ดิสก์เสีย ต้องเลือกปลายทางที่เจ้าของควบคุมและทดสอบ Restore ในฐานชั่วคราว ไม่ใช้ฐานจริง
5. **All-host Release Gate ยังเป็น 0** — ยังไม่ยืนยันว่า Local/Render/Worker ใช้ Build และ Keyring ตรงกัน ไม่แก้เป็น 1 เพื่อทำให้ Check ผ่านเฉย ๆ
6. **Edge/WAF/Reverse Proxy ยังไม่ได้ตรวจจาก Hosting จริง** — ต้องยืนยัน HTTPS Redirect/TLS, Header Overwrite, Proxy Hop, ไม่เปิด Origin ตรง, Rate Limit/DoS Protection และ Alert; App Rate Limit อย่างเดียวไม่ป้องกัน Distributed DDoS
7. **Google Acceptance ยังต้องเจ้าของทำเอง** — ทดสอบ Owner/Member, Logout, Account Switching และการเพิกถอนบน Origin Production หลัง Deploy ที่อนุมัติ

รอบนี้ไม่สร้าง/เปลี่ยนคีย์หรือ Runtime Role ให้เอง เพราะฐานถูกแชร์กับ Render และการตั้งไม่ตรงกันอาจทำให้ Auth/Audit/Worker ใช้ไม่ได้

## AI Reverse Engineering

JavaScript, HTML, CSS, Network API Contract และส่วนขยายที่ส่งให้ผู้ใช้ **อ่านและวิเคราะห์ได้เสมอ** ไม่ว่าจะใช้ AI หรือไม่ Minify/Obfuscate ชะลอการอ่านได้ แต่ไม่ใช่มาตรการรักษาความลับหรือสิทธิ์

สิ่งที่ใช้เป็นการป้องกันจริงคือไม่ส่ง Secret/Source ฝั่ง Server/ฐานข้อมูลไป Client, ตรวจสิทธิ์และ Input ฝั่ง Server ทุกครั้ง, จำกัดขอบเขต DB/Network และมี Rate Limit/Monitoring ไม่เพิ่มสคริปต์ “กันเปิด DevTools” หรืออ้างว่าบล็อก AI ได้ทั้งหมด

## บันทึกการทดลอง

- ก่อนแก้: Tests ใหม่ทำซ้ำได้ 4 Fail ได้แก่ Public HTTP, MIME Prefix, Extra ZIP Files และ Symlink
- ตรวจแยก: HTTPS/Local Origin และแพ็กปกติเดิมยังผ่าน จึงไม่ใช่อาการ Google/ฐานข้อมูลล่ม
- หลังแก้: ชุด Auth/Package/CSP/Anonymous API Access/SSRF/Safe URL/Bulk Mutation ผ่าน ดูผลรวมรอบสุดท้ายในส่วนการตรวจยืนยัน
- ตรวจค่าตั้งและสิทธิ์ DB แบบอ่านอย่างเดียว: RLS ครบ แต่ Runtime Role และ Readiness บางรายการยังไม่ผ่านตามรายการด้านบน ไม่เปลี่ยน Flag เพื่อซ่อนผล

## การตรวจยืนยันรอบสุดท้าย

- `npm test -- --maxWorkers=4`: **1,246 ผ่าน / 162 ข้าม**, 180 Test Files ผ่าน / 11 ข้าม โดยตั้ง `TEST_DATABASE_URL=disabled-for-unit-run` ไม่ใช้ฐานจริงแทนฐานทดสอบ
- ชุด Security/OAuth/Access Regression เฉพาะ: **147 ผ่าน**
- Type Check และ Lint ไฟล์ที่แก้ผ่าน
- `npm run build` ผ่าน รวม Artifact Gate ที่ทำงานท้าย Build อัตโนมัติ: ตรวจ **199 ไฟล์**, ไม่พบรายการต้องห้ามหรือค่าความลับที่เทียบจาก Environment
- `npm audit` ทั้งหมดและ Production-only: **0 รายการช่องโหว่ที่รายงาน** ณ เวลาตรวจ
- `npm run security:smoke` ผ่านบน Production Web ท้องถิ่น: ไม่รับ Anonymous/Cookie ปลอม/Member Token แทน Owner, ปฏิเสธ Cross-site Mutation, ไม่มี CORS ให้ Origin ภายนอก, ไม่มี X-Powered-By, CSP/No-cache ถูกส่ง และไม่เสิร์ฟ Private Paths ให้ผู้ไม่ล็อกอิน
- Browser Login Regression ผ่าน Desktop/Tablet/Mobile/Landscape, Keyboard, Theme, Validation, ไม่มีช่อง Local MFA กลับมา และไม่มี Page Error
- `git diff --check` ผ่าน ไม่ Commit/Push/Deploy และไม่สลับ DB Runtime Role หรือคีย์ในรอบนี้

**คำตัดสิน: แก้โค้ดบางส่วนแล้ว แต่ต้องแก้ Readiness ของ Hosting/DB/Secrets/Backup ข้างต้นก่อนรับรอง Production** ผลทดสอบท้องถิ่นไม่ใช่ใบรับรอง Penetration Test และไม่รับประกันว่าจะไม่มี Zero-day หรือการโจมตีที่อยู่นอกขอบเขต

## งานต่อเนื่องตามคำสั่งให้ทำทั้งชุด

เจ้าของเลือกให้เตรียมเครื่องมือรันเองและใช้ Private Supabase Storage เพิ่มโหมด Google-only ที่ปิด API จริง, Runtime Role Provisioner, Private Key Staging/Keyring, Backup Readback/Restore Lab, Hosting Checker และ Readiness Gate แล้ว ดูคำสั่งและผลตรวจล่าสุดที่ [SECURITY-ROLLOUT.th.md](SECURITY-ROLLOUT.th.md) ผลผ่านของชุดเครื่องมือไม่ใช่หลักฐานว่าได้เปิดใช้ค่าตั้งทั้งหมดบน Production แล้ว
