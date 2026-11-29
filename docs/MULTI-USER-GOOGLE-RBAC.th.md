# ออกแบบ Google Login, ข้อมูลแยกบัญชี และ Custom Roles

สถานะ: **มีโค้ด Identity/RBAC และ Google Login ระยะที่ 1 แล้ว แต่ยังไม่เปิดใช้จริงหรือแยกข้อมูลธุรกิจครบวงจร**

รายละเอียดสิ่งที่ทำแล้ว วิธีเปิดใช้ และข้อจำกัด: [GOOGLE-LOGIN-PHASE1.th.md](GOOGLE-LOGIN-PHASE1.th.md) ส่วนโครงสร้างเต็มด้านล่างยังเป็นเป้าหมายของระยะถัดไป

วันที่: 28 พฤศจิกายน 2026

เอกสารนี้เปลี่ยนสมมติฐานผลิตภัณฑ์จากเจ้าของคนเดียวเป็นหลายผู้ใช้ตามคำสั่งเจ้าของล่าสุด ไม่ใช่การเปิดให้ผู้ใช้ใหม่เข้าถึงฐานข้อมูลกลางที่มีอยู่แล้ว

## 1. ข้อกำหนดที่ยืนยันแล้ว

- ใช้ Passport.js สำหรับ Google Login และใช้ระบบ Session ฝั่ง Server ต่อ ไม่ใช้ Google access token เป็น Session ของ MY-BOT
- เจ้าของระบบคือบัญชี Google `tenxjob@gmail.com`
- Google บัญชีอื่นลงทะเบียนเป็นผู้ใช้ทั่วไป ไม่ได้สิทธิ์ Admin
- แต่ละบัญชีมีข้อมูลส่วนตัวแยกกัน ไม่แชร์โพสต์ แหล่งข้อมูล บัญชี Facebook การตั้งค่า หรืออุปกรณ์
- ผู้ใช้ที่ได้รับ Role เดียวกันได้ชุดฟีเจอร์เหมือนกัน แต่ยังเห็นเฉพาะข้อมูลของตนเอง
- เจ้าของสร้าง Custom Role และกำหนดสิทธิ์ของ Role ได้ มีหน้าจัดการผู้ใช้
- ตามคำสั่งล่าสุด: Google Owner ไม่ต้องผ่าน MFA ของแอปซ้ำ แต่ช่องทางรหัสผ่านสำรองยังคง MFA ที่ตั้งไว้ คงการเพิกถอน Session, Rate Limit และ Security Audit
- ห้ามส่งคอมเมนต์ Facebook จริงในการพัฒนาหรือทดสอบโดยไม่มีอนุมัติแยก
- ไม่ Deploy Production หรือรัน Migration กับฐานใช้งานจริงโดยอัตโนมัติ

**ความหมายของข้อมูลแยกบัญชี:** ใช้ Postgres เดิมแบบ shared-schema โดยมี `workspaceId` และการบังคับขอบเขตข้อมูล ไม่ได้สร้างฐานข้อมูลหรือเซิร์ฟเวอร์แยกให้ผู้ใช้แต่ละคน

## 2. สิ่งที่ระบบปัจจุบันยังไม่รองรับ

ตรวจจากโค้ดจริง:

| จุด | ปัจจุบัน | สิ่งที่ต้องเปลี่ยน |
| --- | --- | --- |
| `src/lib/passport-auth.ts` | Passport Local ตรวจ `Owner` | เพิ่ม Google Strategy และตัวเชื่อม Identity |
| `src/lib/guard.ts` | `authed()` ตรวจ Session/MFA ไม่ได้ตรวจ Role | เพิ่ม Permission และ Workspace Context |
| `src/lib/auth.ts` | Session ผูก `Owner` | รองรับผู้ใช้หลายคนโดยยังตรวจสถานะและเวอร์ชันสิทธิ์ |
| `src/app/api/posts/route.ts` | Query ไม่มีขอบเขตบัญชี | กรอง Workspace ทั้งรายการ ค้นหา และจำนวนรวม |
| `src/lib/settings.ts` | Settings และ Cache เป็นส่วนกลาง | แยก Platform Settings กับ Workspace Settings |
| `src/lib/extension-devices.ts` | อุปกรณ์และรหัสจับคู่ยังไม่ผูกเจ้าของข้อมูล | ผูก User/Workspace/สิทธิ์ของอุปกรณ์ |
| `src/app/api/v1/ingest/route.ts` | ตรวจ Token แล้วส่งเข้าข้อมูลส่วนกลาง | ใช้ Workspace จากอุปกรณ์ที่ Server ตรวจสอบแล้ว |
| `src/worker/index.ts` | รอบงานและ Settings ใช้ข้อมูลร่วมกัน | ทำงานพร้อม Workspace Context และตรวจสถานะบัญชี |
| `src/lib/backup-format.ts` | Backup Format v2 และการกู้คืนแบบเจ้าของคนเดียว | ออกแบบ v3 สำหรับ Identity, Roles และข้อมูลแยกบัญชี |

**ห้ามเพิ่มปุ่ม Google ที่ทำให้บัญชีใหม่ผ่าน `authed()` เดิมได้ทันที** เพราะการซ่อนเมนูไม่ป้องกันการเรียก API โดยตรง

## 3. โครงสร้างบัญชี

```text
Google Identity (provider + subject)
        │
        ▼
      AppUser ───────────────► Feature Role ───► Permissions
        │
        ├── Session / MFA / Security Events
        │
        └── WorkspaceMembership ───► Personal Workspace
                                       │
                                       ├── Sources / Posts / Pipeline
                                       ├── Templates / Rules / Notifications
                                       ├── Settings / Files
                                       └── Extension Devices / Background Jobs
```

- รุ่นแรกมี Personal Workspace หนึ่งแห่งต่อผู้ใช้ ไม่มีการเชิญผู้อื่นเข้า Workspace
- Membership เก็บแยกเพื่อบังคับความเป็นเจ้าของ ไม่ถือว่า Role เป็นสิทธิ์เข้าข้อมูลของสมาชิกคนอื่น
- ไม่รับ `workspaceId`, `userId`, `roleId` หรือสถานะ Admin จากข้อมูล Google ที่ Browser ส่งเอง
- Account Suspension, Workspace Suspension และ Session Revocation ต้องตรวจจาก Server

### เจ้าของระบบกับ Role เป็นคนละเรื่อง

- `PlatformState.ownerUserId` ระบุเจ้าของเพียงคนเดียว ไม่ใช่ Role ที่ผู้ใช้เลือกเองได้
- ชื่อ Role ว่า “Admin” หรือ “Owner” ไม่ทำให้ได้สิทธิ์พิเศษโดยอัตโนมัติ
- Custom Roles ไม่สามารถสร้าง เปลี่ยน โอน ลบ หรือระงับเจ้าของระบบได้
- เจ้าของมีสิทธิ์ควบคุมทุกส่วนของระบบและเปลี่ยน Role ของผู้ใช้อื่นได้
- เจ้าของไม่ถูกลดสิทธิ์เมื่อแก้หรือลบ Feature Role
- การเปลี่ยนเจ้าของในอนาคตต้องเป็นกระบวนการแยก มี Step-up MFA และ Audit ไม่ใช่ปุ่มเปลี่ยน Role ปกติ

### การผูกบัญชีเจ้าของครั้งแรก

1. ระบุอีเมลที่อนุญาตไว้ฝั่ง Server ด้วย `GOOGLE_OWNER_EMAIL`
2. ตรวจ Google Authorization Code และอ่าน Profile จาก Google ฝั่ง Server ต้องได้ Verified Email ตรงกับบัญชีที่กำหนด
3. ผูกกับ Legacy Owner ที่ Migration เตรียมไว้ ภายใต้ Transaction/Lock
4. บันทึก Google `subject` ที่ตรวจสอบแล้วใน Identity เป็นตัวระบุถาวร
5. การ Login ครั้งต่อไปตรวจ Identity ที่ผูกไว้ ไม่เลื่อนผู้ใช้เป็นเจ้าของซ้ำด้วยการเทียบอีเมลทุกครั้ง

ห้ามใช้ “คนแรกที่สมัครคือ Admin” และห้ามรวมบัญชีอัตโนมัติเพียงเพราะอีเมลตรงกัน หากมี Identity ที่ผูกไว้แล้ว ต้องยืนยันจากบัญชีเดิมหรือใช้กระบวนการกู้คืนของเจ้าของ

## 4. Google Login ด้วย Passport.js

### เส้นทางที่เสนอ

| Method / Route | หน้าที่ |
| --- | --- |
| `GET /api/auth/google` | เริ่ม Authorization Code Flow |
| `GET /api/auth/callback/google` | Callback ตรงกับ Google Cloud ที่เจ้าของตั้งไว้ |
| `POST /api/auth/google/mfa` | ตรวจ Authenticator/Recovery Code สำหรับ Login ที่ยังไม่ครบ MFA |
| `GET /api/auth/me` | ข้อมูลบัญชีตนเองและ Effective Permissions แบบไม่เปิดเผย Secret |
| `POST /api/auth/logout` | เพิกถอน Session เดิม |

ใช้ `passport-google-oauth20` ร่วมกับ Passport เดิม โดยเพิ่มเฉพาะ Strategy และ Type Definitions ที่จำเป็น ไม่เพิ่ม Express หรือ `express-session`

### Flow

1. Server ตรวจว่า Google Login เปิดใช้และ Callback Origin อยู่ใน Allowlist
2. สร้าง State สุ่มที่หมดอายุได้, Browser Binding และ PKCE S256
3. เก็บ OAuth Attempt ฝั่ง Server: State Hash, PKCE Verifier ที่เข้ารหัส, Origin, วันหมดอายุ และสถานะการใช้
4. ส่งผู้ใช้ไป Google โดยขอเฉพาะ `openid profile email`
5. Callback ตรวจ State, Browser Binding, อายุและสถานะ Attempt ก่อนแลก Code ใช้ Attempt ได้ครั้งเดียว
6. Passport แลก Code และอ่าน Google UserInfo ผ่าน HTTPS ฝั่ง Server ไม่เชื่อ Profile จาก Client หรือ ID Token ที่ยังไม่ตรวจสอบ
7. ต้องมี Provider Subject และ Verified Email; ยกเลิก Login ให้ข้อความภาษาไทยโดยไม่แสดง Code/Token/Error ดิบ
8. ค้น Identity ด้วย `(provider, subject)`; ถ้าใหม่จึงสร้าง User, Workspace, Membership และ Default Role ใน Transaction เดียว
9. ถ้าบัญชีเปิด MFA ให้สร้าง Login Challenge แบบครั้งเดียว ยังไม่ออก Session ใช้งานระบบ
10. เมื่อผ่าน MFA หรือผ่านนโยบาย Login ของบัญชีนั้นแล้ว จึงสร้าง Session ผ่านบริการ Session เดิมที่ปรับรองรับ AppUser
11. ตรวจ Suspension, `authVersion` และ Identity Binding ซ้ำก่อน Commit Session

OAuth Attempt และ Login Challenge มีอายุสั้น เช่น 5 นาที ใช้ Cookie แบบ `HttpOnly`, `SameSite=Lax`, `Secure` เมื่อเป็น HTTPS และเพิกถอนเมื่อใช้สำเร็จ ไม่บันทึก Access/Refresh Token ระยะยาวสำหรับการ Login อย่างเดียว

Google Login ไม่ถือว่าแทน Authenticator ของ MY-BOT และไม่ทำให้ MFA ที่เปิดไว้ถูกข้าม

### การตั้งค่า

ค่าที่ต้องเตรียมใน `.env` หรือ Secret Store ฝั่ง Server:

```dotenv
GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""
GOOGLE_OWNER_EMAIL="tenxjob@gmail.com"
AUTH_URL="http://localhost:8001"
GOOGLE_CALLBACK_URL="http://localhost:8001/api/auth/callback/google"
GOOGLE_LOGIN_ENABLED="0"
MULTI_USER_READY="0"
```

ชื่อ Flag ข้างต้นเป็นข้อเสนอสำหรับการพัฒนา ยังไม่ใช่ค่าที่ Runtime ปัจจุบันอ่าน

- Client Secret ที่เคยส่งในแชตต้องเปลี่ยนใหม่ และห้ามบันทึกลงเอกสารนี้หรือ Git
- ห้ามใช้ `NEXT_PUBLIC_*` สำหรับ Secret
- Callback URL ต้องตรงตัว ไม่อนุมานจาก Host Header ที่ Client ควบคุมได้
- Production ใช้ HTTPS และเพิ่ม Redirect URI ของ Production ใน Google Cloud แยกจาก localhost
- OAuth App ที่ยังอยู่ Testing ใช้ได้เฉพาะ Test Users ที่เพิ่มไว้ใน Google Cloud การเปิดรับผู้ใช้ทั่วไปจริงต้องปรับ Audience/Publishing และปฏิบัติตามเงื่อนไข Google
- อีเมลใช้ `trim` และ lowercase สำหรับเปรียบเทียบ ไม่ตัดจุดหรือ `+alias` เพื่ออนุมานว่าเป็นเจ้าของคนเดียวกัน
- เก็บช่องทาง Local Login เดิมสำหรับเจ้าของเป็นทางสำรองระหว่างย้ายระบบ ไม่เปิด Local Signup สำหรับผู้ใช้ทั่วไป

## 5. Custom Roles และ Permission Catalog

### กติกา

- ผู้ใช้หนึ่งคนมี Feature Role หนึ่ง Role ในรุ่นแรก ลดความสับสนจากการรวมสิทธิ์หลาย Role
- Role มี Permission List แบบ Allow-only; ไม่ได้กำหนด = ไม่อนุญาต
- Permission ต้องมาจาก Catalog ที่กำหนดในโค้ด ห้ามพิมพ์ Key เองหรือใช้ `*`
- แยก Read, Create, Update, Delete, Export และ External Action ไม่ใช้สวิตช์ “เข้าหน้าได้” แทนสิทธิ์ทั้งหมด
- ถ้าเพิ่ม Permission ใหม่ในเวอร์ชันถัดไป Custom Role เดิมไม่ได้รับสิทธิ์ใหม่เอง
- เปิดสิทธิ์ให้ Role แล้วผู้ใช้ที่ใช้ Role นั้นได้รับผลเหมือนกัน แต่ยังจำกัด Workspace ของแต่ละคน
- Quota เป็นอีกชั้นหนึ่ง ไม่ได้ยกเลิกเมื่อได้รับ Permission

### Catalog เริ่มต้น

| กลุ่ม | ตัวอย่าง Permission | ขอบเขต |
| --- | --- | --- |
| ภาพรวม/Feed | `dashboard.read`, `posts.read`, `posts.update`, `posts.delete`, `posts.export` | Workspace ตนเอง |
| Pipeline | `pipeline.read`, `pipeline.update`, `notes.manage` | Workspace ตนเอง |
| แหล่งข้อมูล | `sources.read`, `sources.create`, `sources.update`, `sources.delete`, `sources.fetch` | Workspace ตนเอง |
| หมวด/สินค้า/คำสำคัญ | `taxonomy.read`, `taxonomy.manage`, `keywords.manage` | Workspace ตนเอง |
| ข้อความและกฎ | `templates.read`, `templates.manage`, `rules.read`, `rules.manage` | Workspace ตนเอง |
| คิวตอบ | `reply_queue.read`, `reply_queue.manage` | Workspace ตนเอง; ไม่ให้สิทธิ์ส่งจริงอัตโนมัติ |
| Auto Comment | `comments.read`, `comments.rules.manage`, `comments.control` | Workspace ตนเอง + Consent + Device/Account Pinning + Quota |
| แจ้งเตือน/สรุป | `notifications.read`, `notifications.manage`, `summaries.read`, `summaries.send` | Workspace ตนเอง |
| Extension | `devices.read`, `devices.pair`, `devices.revoke`, `collector.ingest` | Workspace ตนเอง |
| ตั้งค่าพื้นที่ | `workspace.settings.read`, `workspace.settings.update`, `integrations.manage` | เฉพาะค่าของ Workspace |
| ผู้ใช้ | `platform.users.read`, `platform.users.manage`, `platform.users.assign_role`, `platform.sessions.revoke` | Platform; ไม่รวมการเปิดดูโพสต์ส่วนตัว |
| Roles | `platform.roles.read`, `platform.roles.manage`, `platform.roles.assign_default` | Platform |
| ดูแลระบบ | `platform.system.read`, `platform.system.manage`, `platform.audit.read`, `platform.backup.manage` | Platform |

Account Settings, Logout, การตั้ง MFA และการดู/เพิกถอน Session ของตนเองเป็นสิทธิ์พื้นฐานของบัญชี แม้ Role ถูกปิดฟีเจอร์ทั้งหมด โดยยังต้องตรวจเจ้าของทรัพยากร

Catalog ไม่เปิดใช้ฟีเจอร์เก่าที่เลิกใช้งานแล้ว เช่น AI Provider Runtime ที่ปัจจุบันปิดอยู่ เพียงเพราะยังมีตารางหรือ Route เก็บไว้

### Role ตั้งต้นที่เสนอ

| Role | ชุดสิทธิ์ตั้งต้น |
| --- | --- |
| ผู้ใช้ทั่วไป (`Member`) | ภาพรวม, Feed, Pipeline, แหล่งข้อมูล, หมวด/สินค้า, ข้อความ, แจ้งเตือน, สรุปแบบอ่าน และ Collector ของตนเอง; ไม่ลบ/Export ข้อมูล ไม่ส่งภายนอก ไม่ควบคุม Auto Comment และไม่จัดการ Platform |
| อ่านอย่างเดียว (`Viewer`) | อ่านภาพรวม, Feed, Pipeline, หมวด/สินค้า, ข้อความ, แจ้งเตือน และสรุปของตนเอง; ไม่มีการแก้ไขข้อมูลหรือ Collector Ingest |
| ผู้ใช้ขั้นสูง (`Operator`) | Member + จัดการกฎและคิวตอบของตนเอง; External Sending/Auto Comment ยังปิดจนกว่าเจ้าของเพิ่มสิทธิ์อย่างชัดเจน |

ชื่อเหล่านี้เป็น Role Template ให้เจ้าของตรวจและแก้ก่อนเปิดรับผู้ใช้จริง ค่า Default Role ใหม่คือ Member ที่ผ่านการตรวจแล้ว ไม่ใช่ Role ล่าสุดที่สร้าง

ถ้า Default Role หาย ถูกปิด หรือไม่มี Policy ที่ใช้งานได้ ให้บัญชีใหม่อยู่ `pending` และเข้าถึงได้เฉพาะหน้าบัญชี/สถานะรอสิทธิ์ ห้าม Fallback เป็น Admin

### ป้องกันยกระดับสิทธิ์

- เจ้าของเท่านั้นที่มีสิทธิ์ทั้งหมดโดยโครงสร้าง ไม่ใช่ Permission Wildcard ที่แจกให้ Custom Role
- หากเจ้าของมอบสิทธิ์จัดการ Roles/Users ให้ผู้ใช้อื่น ต้องตรวจ Permission ของผู้กระทำและขอบเขตที่มอบได้
- ผู้ดูแลที่ไม่ใช่เจ้าของห้ามมอบสิทธิ์เกิน Effective Permissions ของตน ห้ามแก้ Role/Binding ของตนเอง และห้ามจัดการบัญชีที่มีสิทธิ์สูงกว่าตน
- การแก้ Role ที่มีผู้ใช้ใช้งานต้องแสดงจำนวนบัญชีที่ได้รับผลและ Diff ก่อนบันทึก
- Role ที่ยังมีผู้ใช้หรือเป็น Default ห้ามลบ ต้องย้ายผู้ใช้/เปลี่ยน Default ก่อนใน Transaction
- ใช้ Revision/Optimistic Lock กันหน้า Admin สองแท็บเขียนทับกัน
- การเปลี่ยนสิทธิ์สำคัญต้องมี Recent Authentication/MFA และ Security Audit ใน Transaction เดียวกับการเปลี่ยนแปลง

## 6. UX หน้าจัดการ

ใช้ Components, Dark/Light Theme และภาษาไทยเดิม ไม่สร้างชุด UI ใหม่ทั้งระบบ

### จัดการผู้ใช้ `/admin/users`

```text
จัดการผู้ใช้                         [บทบาทและสิทธิ์]
[ค้นหาชื่อหรืออีเมล] [บทบาท ▼] [สถานะ ▼]

ผู้ใช้                 บทบาท          สถานะ       เข้าใช้ล่าสุด      จัดการ
เจ้าของระบบ            เจ้าของระบบ     ใช้งาน      ...              ดูรายละเอียด
ผู้ใช้ A                Member         ใช้งาน      ...              ดูรายละเอียด
ผู้ใช้ B                Custom Role    ระงับ       ...              ดูรายละเอียด
```

รายละเอียดบัญชีแสดง:

- ชื่อ, Verified Email, Provider, วันสมัคร, เข้าใช้ล่าสุด, MFA และสถานะ
- Role ปัจจุบันและ Effective Permissions แบบอ่านได้
- เปลี่ยน Role, ระงับ/คืนสถานะ และเพิกถอน Session ทุกอุปกรณ์
- จำนวนอุปกรณ์/Workspace และประวัติการจัดการ โดยไม่แสดง Password Hash, MFA Secret หรือ Token
- การระงับไม่ลบข้อมูล และต้องหยุดงานใหม่ของบัญชีนั้นด้วย
- การลบถาวรเป็นงานแยก มี Confirmation, Retention Window และ Audit ไม่ใช้ปุ่มลบแบบทันที

### บทบาทและสิทธิ์ `/admin/roles`

```text
บทบาทและสิทธิ์                      [สร้างบทบาท]

Member        ผู้ใช้ ... คน          [แก้ไข] [ทำสำเนา]
Viewer        ผู้ใช้ ... คน          [แก้ไข] [ทำสำเนา]
Custom Role   ผู้ใช้ ... คน          [แก้ไข] [ทำสำเนา]
```

ฟอร์มสร้าง/แก้ไขมีชื่อ, คำอธิบาย และ Permission Matrix แยกตามกลุ่ม:

- สวิตช์รายสิทธิ์ พร้อมคำอธิบายว่ามีผลต่อการอ่าน เขียน ลบ ส่งออก หรือส่งข้อมูลภายนอก
- ป้ายเตือนสิทธิ์ความเสี่ยงสูง เช่น Export, ส่งข้อความ, จัดการผู้ใช้ และ Backup
- “เลือกทั้งหมด” ทำงานเฉพาะสิทธิ์ในกลุ่มที่ผู้กระทำมีสิทธิ์มอบ ไม่เพิ่มสิทธิ์ Platform แฝง
- แสดง Dependency เช่น การแก้ไขแหล่งข้อมูลต้องอ่านแหล่งข้อมูลได้ และตรวจ Dependency ซ้ำที่ Server
- ก่อนบันทึกแสดงสิทธิ์ที่เพิ่ม/ลดและจำนวนผู้ได้รับผล
- แยกการเลือก Default Role สำหรับผู้สมัครใหม่ ไม่เปลี่ยน Role ผู้ใช้เดิมโดยไม่ยืนยัน

### หน้า Login / บัญชี

- ปุ่ม “เข้าสู่ระบบด้วย Google” เป็นช่องทางหลัก ใช้รูปแบบปุ่ม Google ตาม Branding ไม่ใช้ Emoji
- บอกว่าการสมัครใหม่สร้างพื้นที่ข้อมูลส่วนตัว ไม่แสดงอีเมลเจ้าของเป็นข้อมูลจำเป็นบนหน้า Public
- แสดงหน้า Authenticator เมื่อยังไม่ครบ MFA และหน้ารอสิทธิ์/บัญชีถูกระงับตามสถานะจริง
- Menu ของฟีเจอร์ที่ไม่มีสิทธิ์ไม่แสดง แต่การเปิด URL/API ตรงต้องถูกปฏิเสธเช่นกัน
- Extension Auto-connect, SSE และ Background Fetch ของหน้า App ต้องไม่เริ่มก่อนรู้สิทธิ์ เพื่อไม่ให้ Viewer สร้างอุปกรณ์หรือดึงข้อมูลโดยอัตโนมัติ

## 7. Schema ที่เสนอ

ชื่อต่อไปนี้เป็นโมเดลใหม่สำหรับพัฒนา ไม่ใช่ Schema ที่สร้างแล้ว:

| Model | ข้อมูลสำคัญ |
| --- | --- |
| `AppUser` | id, email/displayName, status, roleId, authVersion, authzVersion, MFA state, legacyOwnerId |
| `UserIdentity` | userId, provider, subject, verifiedEmail, verifiedAt; Unique `(provider, subject)` |
| `Workspace` | id, personalOwnerUserId แบบ Unique, status, policyVersion |
| `WorkspaceMembership` | userId, workspaceId, membershipStatus; รุ่นแรกอนุญาตเฉพาะเจ้าของ Personal Workspace |
| `Role` | id, name แบบ Unique, description, revision, protected/default flags |
| `RolePermission` | roleId, permissionKey แบบ Unique คู่กัน; Key มาจาก Catalog |
| `PlatformState` | ownerUserId, defaultRoleId, policyVersion, migration/readiness state |
| `OAuthAttempt` | stateHash, browserBindingHash, encryptedVerifier, expiresAt, consumed/status fence |
| `LoginChallenge` | tokenHash, userId, authVersion, expiresAt, attempts, consumedAt |

Session เดิมเพิ่ม `userId` ระหว่าง Migration แล้วค่อยยกเลิกความผูกพันกับ `Owner` หลังทดสอบ Cutover สำเร็จ คงอายุ Absolute 8 ชั่วโมง/Idle 30 นาที และการเก็บเฉพาะ Digest ของ Session Token

MFA ต้องย้ายผูก AppUser โดยไม่คัดลอก Secret ของเจ้าของให้ผู้ใช้ใหม่ และไม่เปิด MFA ให้บัญชีใหม่โดยแอบใช้ Secret ร่วมกัน

### แยกกลุ่มตารางปัจจุบัน

- **Workspace-owned:** Source, Post, Category, Product, Feedback, PreferenceWeight, Summary, Keyword, Note, Notification, FetchTask, ParseSample, FetchLog, ReplyTemplate, AutomationRule, RuleHit, ReplyQueueItem, FbAccount, ExtensionHeartbeat, ExtensionPairingCode, ExtensionDevice, ScrapeRun, PostTombstone, LabelCorrection, SentKey, IngestReceipt และ AutoComment ทุกตาราง
- **Legacy workspace-owned เมื่อยังเก็บข้อมูล:** AiJob, OcrCache, AiCache, AiProvider; ไม่เปิด Runtime ที่เลิกใช้งานแล้วเพียงเพราะย้ายข้อมูล
- **แยกหน้าที่:** Setting ต้องแยกเป็น Platform Settings และ Workspace Settings; Lease ต้องแยก Global Leader ออกจาก Tenant Task Lease; LoginGuard แยก Global/IP Limits กับ User Limits
- **Identity/Security:** Owner/Session/RecoveryCode ย้ายตามแผน Identity; SecurityAudit/Head ยังคงความถูกต้องของ Hash Chain
- **Retired Auth tables:** AuthUser, AuthSession, AuthAccount, AuthVerification, AuthRateLimit ไม่ถูกนำกลับมาใช้เป็นระบบ Login ใหม่ และไม่เปิด Credential เก่ากลับมา

### Constraints ที่ต้องแก้ ไม่ใช่แค่เพิ่มคอลัมน์

- `Source.url` เปลี่ยนจาก Unique ทั้งระบบเป็น `(workspaceId, url)`
- `Post.contentHash` เปลี่ยนเป็น `(workspaceId, contentHash)` และจำกัด Duplicate Linking ภายใน Workspace
- Summary.day, Keyword(word/type), PreferenceWeight(kind/key), Setting.key, Cache Keys, Tombstone/SentKey/Dedupe Keys ต้องมีขอบเขต Workspace
- FbAccount/ExtensionHeartbeat ที่ใช้ External ID เป็น Primary Key ต้องออกแบบ Composite Key หรือ Surrogate ID ใหม่ให้บัญชีเดียวกันในหลาย Workspace ไม่ชนกัน
- Token Hash และ Google Subject ยังคง Unique ทั้งระบบ เพื่อป้องกันการผูก Credential เดียวกับหลายเจ้าของโดยไม่ได้ตั้งใจ
- Parent/Child References ต้องยืนยัน Workspace เดียวกันด้วย Composite Foreign Keys ไม่ใช่ตรวจจาก UI เท่านั้น
- Field ที่เก็บ `sourceIds`, `templateIds` หรือ IDs ใน JSON/CSV ต้องตรวจทุก ID และควรย้ายเป็น Relation Tables ระหว่างปรับ Schema
- เพิ่ม Index นำด้วย Workspace สำหรับรายการ ค้นหา Pagination และ Worker Claims

## 8. บังคับสิทธิ์และแยกข้อมูลทุกเส้นทาง

### ฝั่ง Web/API

บริการใหม่ควรมีขอบเขตชัดเจน เช่น `requirePrincipal()`, `requirePermission(key)` และ `withWorkspace(...)` โดยไม่ให้ Query เดาขอบเขตเองจาก Request Body

ทุก Request ต้องผ่าน:

1. Session จริงและยังใช้งานได้
2. User/Workspace/Membership ไม่ถูกระงับ และ Identity ยังใช้ได้
3. Permission ล่าสุดของ Role
4. Workspace จาก Session/Membership ฝั่ง Server
5. Resource Ownership และ Parent/Child Workspace ที่ตรงกัน

ใช้กับ `GET`, `POST`, `PATCH`, `DELETE`, Count/Aggregation, Bulk Operations, Nested Relations, Search, Export, SSE และ Signed URLs เหมือนกัน

ทรัพยากรของบัญชีอื่นตอบ `404` โดยไม่บอกว่ามีอยู่จริง ส่วนขาดสิทธิ์ต่อฟีเจอร์ในพื้นที่ตนเองตอบ `403`

ห้ามให้ Raw Prisma Client ที่ข้าม Tenant Scope เป็นค่า Default ใน Business API; อนุญาตเฉพาะ Platform Repository/ระบบงานที่ตรวจสอบแยกและทดสอบแล้ว

### Row Level Security

- เพิ่ม `ENABLE ROW LEVEL SECURITY` ให้ตารางใหม่ และ Policy สำหรับ SELECT/INSERT/UPDATE/DELETE บนข้อมูลส่วนตัว
- Web Runtime ต้องใช้ DB Role ที่ไม่ใช่ Table Owner และไม่มี `BYPASSRLS` การเปิด RLS อย่างเดียวไม่พอหากยังต่อด้วยสิทธิ์ `postgres`
- Migration ใช้สิทธิ์แยกจาก Web และ Worker
- ตั้ง User/Workspace Context แบบ `SET LOCAL` ผ่าน `set_config(..., true)` ใน Transaction ของ Query นั้น ห้ามใช้ Connection-level State ที่ค้างข้าม Request ผ่าน PgBouncer
- Policy ต้องตรวจ Membership/สถานะและใช้ `WITH CHECK` ป้องกันเปลี่ยน Workspace หรืออ้าง Parent ของคนอื่น
- Worker ใช้สิทธิ์เฉพาะสำหรับ Claim งานและทำงานใน Workspace ที่ตรวจสอบแล้ว ไม่เปิดสิทธิ์ข้ามข้อมูลทั้งหมดให้ Web
- ต้องมี Integration Test ด้วย DB Role ที่ใช้งานจริง ไม่ใช้เฉพาะ Superuser แล้วสรุปว่า RLS ผ่าน

### Cache, Files และข้อมูลออกนอกระบบ

- Cache Key ต้องรวม Workspace และ Policy Version รวมทั้ง Settings, Counters, Search, Dedupe, SSE และ Permission Cache
- Permission/Suspension Cache ไม่ใช้ TTL อย่างเดียวเป็นหลักประกันการเพิกถอน ต้องมี Revision/สถานะที่ Server ตรวจทุก Request
- Private Storage Path ใช้ Namespace เช่น `workspaces/<workspaceId>/...`; การออก Signed URL ตรวจสิทธิ์ก่อนเสมอ
- Signed URL ที่ออกไปแล้วอาจใช้ได้จนหมดอายุ ต้องใช้อายุสั้น ไม่รับปากว่าเพิกถอนได้ทันที
- Webhook, LINE Recipient, Email Recipient และ Template Images ต้องมาจาก Workspace ที่กำลังทำงาน
- ห้ามให้บัญชีใหม่สืบทอด Notification Credentials/API Keys/Extension Tokens จาก `.env` หรือ Settings ของเจ้าของโดยไม่ตั้งใจ
- Global Transport ที่ตั้งใจแชร์ต้องเป็น Platform Resource ที่อนุญาตชัดเจน ไม่เปิดเผย Credential และยังจำกัด Recipient/Quota ต่อ Workspace

## 9. Worker และ Extension

- เปลี่ยน `requireExtensionToken()` จากผล Boolean อย่างเดียวเป็น Principal ที่มี Device/User/Workspace/Scopes
- Pairing Code และ Auto-connect ใช้ User/Workspace จาก Session ที่ตรวจสิทธิ์ ไม่รับ Workspace จากหน้าเว็บเอง
- Device Token จำกัดได้ไม่เกินสิทธิ์ผู้ใช้ปัจจุบันและ Device Scopes; Suspend User หรือถอน `collector.ingest` แล้วต้องปฏิเสธ Ingest ด้วย Token เดิม
- เครื่องหนึ่งมี Pairing เดิมอยู่แล้วต้องไม่เปลี่ยนเจ้าของเงียบ ๆ เมื่อ Login เว็บด้วยบัญชีอื่น ต้องมีการสลับบัญชี/จับคู่ใหม่อย่างชัดเจน
- Pending Outbox/Recovery ต้องอยู่กับ Server + Credential/Workspace + Facebook Account เดิม ไม่ย้ายข้อมูลค้างข้ามผู้ใช้เมื่อเปลี่ยน Token
- Job, Claim, Receipt, Dedupe, Summary, Notification และ Lease ต้องมี Workspace Context ตลอดวงจร
- แบ่งรอบงานอย่างเป็นธรรมและจำกัด Quota ต่อ Workspace เพื่อป้องกันบัญชีหนึ่งใช้ทรัพยากรทั้งหมด
- ระงับบัญชีแล้วหยุดรับงาน/ส่งงานใหม่ งานที่ยังไม่ Dispatch ต้องไม่เดินต่อ; การตัดสินใจสำคัญตรวจสิทธิ์ซ้ำก่อน Side Effect
- Auto Comment คง Consent, Group Allowlist, Device/Account Pinning, Quota และ Final Authorize เดิม Permission อย่างเดียวไม่ใช่ความยินยอมส่งจริง
- คง Uncertain-send Journal และห้าม Retry งานที่อาจส่งไปแล้ว Browser Grant เดิมอาจยังทำงานได้ไม่เกินช่วงเวลาที่ระบบเดิมกำหนดประมาณ 3 วินาทีหลัง Stop

## 10. Owner Support Access และ Audit

เจ้าของมีสิทธิ์จัดการทุกอย่าง แต่การใช้งานปกติยังอยู่ใน Workspace ของตนเอง เพื่อป้องกันการแก้ข้อมูลคนอื่นโดยไม่ตั้งใจ

การเข้าพื้นที่ผู้ใช้คนอื่นต้อง:

- เป็นเจ้าของระบบเท่านั้นในรุ่นแรก ไม่แจกให้ Custom Role โดยปริยาย
- เลือกบัญชีเป้าหมายพร้อมเหตุผล และยืนยัน Recent MFA
- ใช้ Support Context อายุสั้น เช่น 15 นาที มีป้ายถาวรว่า “กำลังดูแลพื้นที่ของผู้ใช้ …”
- เก็บ Actual Actor กับ Target Workspace แยกกัน ไม่ออก Session ปลอมเป็นผู้ใช้และไม่รู้รหัสผ่านของผู้ใช้
- บันทึกการเปิดพื้นที่ การแก้ไข/ลบ/Export และการจบ Support Session

Audit เพิ่มเหตุการณ์ User Registered, Identity Linked, Role Changed, Role Permissions Changed, User Suspended, Sessions Revoked, Default Role Changed, Support Access และ Authorization Denied ที่สำคัญ โดยไม่เก็บ Token/Secret/Recovery Code

Audit เดิมมี HMAC Hash Chain ต้องเก็บแถวเก่าและ Canonical Format เดิมไว้ การเพิ่ม User/Workspace/Target Metadata ต้องมี Canonical Version ใหม่ ไม่แก้ข้อมูลย้อนหลังแล้วทำให้ Chain เดิมเสีย

## 11. แผนย้ายข้อมูลและเปิดใช้

| ระยะ | งาน | เกณฑ์ผ่านก่อนระยะถัดไป |
| --- | --- | --- |
| 1. Identity/RBAC Foundation | เพิ่ม Schema, Permission Catalog, Owner Binding, Role Management Services และ Tests | ไม่มีการเลื่อนสิทธิ์เอง; ยังไม่ออก Session ให้ผู้ใช้ทั่วไป |
| 2. Tenant Data Migration | สร้าง Legacy Workspace ให้เจ้าของ, Backfill ข้อมูลเดิม, แก้ Constraints/Relations/Settings/Storage | ข้อมูลเดิมทุกแถวมีเจ้าของถูกต้อง; บัญชีใหม่ไม่ได้ข้อมูลหรือ Secret ของเจ้าของ |
| 3. Enforcement | ปรับ Page/API/SSR/SSE/Cache/Worker/Extension/RLS ทั้งหมด | ชุดทดสอบ A/B พิสูจน์ว่าอ่าน/แก้/ส่งข้อมูลข้าม Workspace ไม่ได้ |
| 4. Google และ Admin UI | Passport Flow, MFA Challenge, Signup, Users/Roles UI และ Login Button | ผ่าน OAuth/RBAC/Session/Responsive Tests และ Google Test Users Acceptance |
| 5. Cutover | ตรวจทุก Host, หยุด Runtime รุ่นเก่า, Migration Contract, Release Gate และแผนกู้คืน | เปิด Multi-user ได้เมื่อทุก Gate ผ่านและเจ้าของอนุมัติ |

- ข้อมูลเดิมทั้งหมดต้องเป็นของเจ้าของ ไม่แบ่งให้บัญชีอื่นและไม่ผูกกับผู้สมัครคนแรก
- ใช้ Expand → Backfill → Validate → Enforce NOT NULL/Composite FK → Cutover ไม่เปลี่ยน Schema แบบทำให้ Host เก่าเขียนข้อมูลไม่มีเจ้าของได้ระหว่างเปิดรับผู้ใช้ใหม่
- ยังไม่เปลี่ยน Production DB Role หรือรัน Migration จริงโดยไม่มีอนุมัติ
- Host Local/Render และ Worker ที่แชร์ฐานเดียวกันต้องใช้เวอร์ชันที่รองรับพร้อมกันก่อนเปิด Gate
- ก่อนพร้อม สามารถทดสอบ Google เฉพาะเจ้าของในสภาพแวดล้อมแยกได้ แต่ห้ามปล่อยผู้ใช้ทั่วไปเข้าระบบเดิม
- Rollback ปิด Signup/Google สำหรับผู้ใช้ทั่วไป เพิกถอน Session/Device ที่เกี่ยวข้องและหยุด Automation; ห้ามย้อนกลับไปใช้โค้ดเจ้าของคนเดียวกับฐานหลายผู้ใช้ที่เปิดอยู่

### Backup / Restore

- เพิ่ม Backup v3 พร้อม Manifest, Identity ที่ไม่มี OAuth Tokens, Workspace, Membership, Roles, Role Permissions และ Platform State
- Restore ต้องตรวจ Tenant References, Owner Binding และ Permission Catalog แล้วทำแบบ Atomic
- ไม่กู้ Session, OAuth Attempt, Login Challenge หรือ Device Credentials กลับมาใช้งาน
- Increment Auth Versions, Revoke Devices และหยุด Automation ตามหลักเดิม
- มีขั้นตอนอ่าน v2 โดยย้ายข้อมูลทั้งหมดเข้า Legacy Owner Workspace อย่างชัดเจน ไม่เดาเจ้าของจากบัญชีที่ Login อยู่

## 12. เกณฑ์ทดสอบก่อนเปิดจริง

ใช้ Mock Google/Meta และฐานทดสอบที่ระบุ `TEST_DATABASE_URL` เท่านั้น ไม่ใช้ Credential หรือข้อมูล Production ในชุดทดสอบ

- Google Owner Email ที่ Verified ผูกเป็นเจ้าของได้ครั้งเดียว; Email อื่นเป็น Member ตาม Default Role
- Profile จาก Client, Email ที่ไม่ Verified, Subject Collision, State/PKCE ผิด, Attempt หมดอายุ/ใช้ซ้ำ และ Callback Origin ผิดต้องถูกปฏิเสธ
- ไม่มี Account Linking โดยอีเมลล้วน; Google Error/Cancel ไม่เปิดเผย Code/Token
- MFA ที่เปิดอยู่ยังถูกบังคับ Login Challenge ใช้ซ้ำไม่ได้ และ Suspension/Auth Version ที่เปลี่ยนกลางทางทำให้สร้าง Session ไม่ได้
- ผู้ใช้ A/B มีข้อมูลคนละชุด ทั้ง List/Detail/Search/Counts/Export/Notes/Images/SSE/Notifications
- แก้ IDs ใน URL, JSON, CSV, Bulk List, Cursor และ Foreign Key แล้วข้าม Workspace ไม่ได้
- Source URL, Post Hash และ Summary Day เดียวกันอยู่ในสอง Workspace ได้โดยไม่ Deduplicate กัน
- ย้าย Post/Template/Rule ไปอ้าง Resource คนอื่นไม่ได้ แม้รู้ ID ที่มีอยู่จริง
- Settings/Cache/Provider Credentials/Storage Paths ไม่รั่วข้ามบัญชี
- Viewer เรียก Mutation API ตรงไม่ได้ และ Extension Token เดิมไม่ช่วยข้ามสิทธิ์ปัจจุบัน
- Role Revision, Suspend, Revoke และ Default Role Change มีผลตามนโยบายโดยไม่ต้องออกจากระบบก่อน
- ผู้ดูแลที่ได้รับมอบหมายยกระดับตนเองหรือมอบสิทธิ์เกินที่ตนมีไม่ได้
- Owner ไม่ถูกลบ/ระงับ/ลดสิทธิ์ผ่าน User/Role API; การจัดการสิทธิ์มี Audit และ Transaction Fencing
- Worker/Outbox/Receipt/Auto Comment ของ A ไม่อ่านหรือส่งข้อมูลของ B
- การพักบัญชีไม่ Retry งานส่งที่ไม่แน่ใจ และไม่ได้รับอนุญาตให้ส่ง Facebook Comments จริงใน Acceptance นี้
- RLS ถูกทดสอบด้วย Runtime Roles ที่ไม่ Bypass และ PgBouncer ไม่มี Tenant Context ค้าง
- Backup v3, Restore v2→v3, Account Suspension และ Rollback ผ่านการทดสอบแบบแยก
- หน้า Login และ Users/Roles รองรับ Desktop/Mobile, Keyboard, Validation และ Dark/Light Theme
- Type Check, Lint ของส่วนที่แก้, Tests และ Build ผ่านก่อน Commit; ไม่มี Secret ใน Git/Log/ภาพทดสอบ

**Definition of Done:** Google Login ทำงานพร้อมการแยกข้อมูลและตรวจสิทธิ์ครบวงจร ไม่ใช่เพียงมีปุ่ม Google หรือหน้าเลือก Role ที่ Server ยังไม่บังคับใช้
