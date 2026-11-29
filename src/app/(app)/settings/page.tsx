"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { Button, Card, Input, Label } from "@/components/ui";
import { Dialog } from "@/components/dialog";
import { ApiError, api } from "@/components/api";

type Settings = {
  fetchIntervalMinutes: number;
  jitterMinutes: number;
  maxGroupsPerCycle: number;
  scrollScreens: number;
  maxPostAgeHours: number;
  maxPostsPerRun: number;
  extensionToken: string;
  lineUserId: string;
  lineTokenSet: boolean;
  discordWebhook: string;
  discordWebhookSet?: boolean;
  notifyEmailTo: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPassSet: boolean;
  notifySound: boolean;
  notifyMinScore: number;
  watchEnabled: boolean;
  watchNoPostsHours: number;
  watchExtOfflineMinutes: number;
  watchAlertEveryHours: number;
  postRetentionDays?: number;
  leadRetentionDays?: number;
  watchParseSpikePct: number;
  quietPauseOnFacebook?: boolean;
  quietWindow?: string;
  quietPauseWhenLocked?: boolean;
  summaryTime: string;
  lastBackupAt: string;
  lastBackupFile: string;
};

type RetentionInfo = {
  preview: { posts: number; totalPosts: number; fetchLogs: number; scrapeRuns: number; notifications: number; tombstones: number; sessions: number; loginGuards: number; pairingCodes: number; policy: { postDays: number; leadDays: number } };
  lastRun: { at: string; posts: number; fetchLogs: number; scrapeRuns: number; notifications: number; sessions: number; loginGuards: number; pairingCodes: number; more: boolean } | null;
};

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [lineToken, setLineToken] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [clearDiscord, setClearDiscord] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmToken, setConfirmToken] = useState(false);
  const [retention, setRetention] = useState<RetentionInfo | null>(null);

  async function loadRetention() {
    try {
      setRetention(await api<RetentionInfo>("/api/settings/retention"));
    } catch {
      setRetention(null);
    }
  }

  useEffect(() => {
    api<{ settings: Settings }>("/api/settings")
      .then((data) => setSettings(data.settings))
      .catch((err) => setError(err instanceof ApiError ? err.message : "โหลดการตั้งค่าไม่สำเร็จ"));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!settings) return;
    setError("");
    setMessage("");
    try {
      const data = await api<{ settings: Settings }>("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          ...settings,
          updateDiscordWebhook: clearDiscord || settings.discordWebhook.length > 0,
          discordWebhook: clearDiscord ? "" : settings.discordWebhook,
          updateLineToken: lineToken.length > 0,
          lineToken,
          updateSmtpPass: smtpPass.length > 0,
          smtpPass,
        }),
      });
      setSettings(data.settings);
      setClearDiscord(false);
      setLineToken("");
      setSmtpPass("");
      setMessage("บันทึกแล้ว");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "บันทึกไม่สำเร็จ");
    }
  }

  if (!settings) return <p className="text-sm text-muted">{error || "กำลังโหลดการตั้งค่า..."}</p>;

  return (
    <div>
      <h1 className="text-2xl font-semibold">ตั้งค่า</h1>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
        บอทจัดหมวดและเลือกข้อความด้วยกฎ คำสำคัญ และข้อความสำเร็จรูป ตั้งจังหวะดึงข้อมูลและช่องทางแจ้งเตือนได้ที่นี่
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <Link href="/settings/extension" className="block rounded-2xl border border-line bg-card p-4 text-sm shadow-sm hover:bg-paper">
          <span className="font-semibold">ส่วนขยาย Chrome: ดาวน์โหลดและจับคู่ →</span>
          <span className="mt-1 block text-muted">ติดตั้ง/อัปเดตส่วนขยาย สร้างรหัสจับคู่ และจัดการอุปกรณ์</span>
        </Link>
        <Link href="/settings/desktop" className="block rounded-2xl border border-line bg-card p-4 text-sm shadow-sm hover:bg-paper">
          <span className="font-semibold">MY-BOT Desktop: บอททำงานในจอแยก</span>
          <span className="mt-1 block text-muted">ส่วนเสริม Windows แบบเลือกติดตั้ง สำหรับเก็บโพสต์โดยไม่บังหน้าจอ รุ่นทดลอง</span>
        </Link>
        <Link href="/settings/security" className="block rounded-2xl border border-line bg-card p-4 text-sm shadow-sm hover:bg-paper">
          <span className="font-semibold">ความปลอดภัย: เปลี่ยนรหัสผ่าน →</span>
          <span className="mt-1 block text-muted">ตรวจความแข็งแรงของรหัสผ่านสำหรับการใช้งานบนคลาวด์</span>
        </Link>
      </div>
      <form onSubmit={save} className="mt-5 space-y-4">
        <Card className="space-y-3">
          <h2 className="font-semibold">จังหวะดึงกลุ่ม</h2>
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <Label>ทุกกี่นาที</Label>
              <Input type="number" min={5} max={180} value={settings.fetchIntervalMinutes} onChange={(event) => setSettings({ ...settings, fetchIntervalMinutes: Number(event.target.value) })} />
            </div>
            <div>
              <Label>สุ่มเพิ่มอีกไม่เกิน (นาที)</Label>
              <Input type="number" min={0} max={30} value={settings.jitterMinutes} onChange={(event) => setSettings({ ...settings, jitterMinutes: Number(event.target.value) })} />
            </div>
            <div>
              <Label>กลุ่มสูงสุดที่จัดคิวต่อรอบ</Label>
              <Input type="number" min={1} max={20} value={settings.maxGroupsPerCycle} onChange={(event) => setSettings({ ...settings, maxGroupsPerCycle: Number(event.target.value) })} />
            </div>
            <div>
              <Label>ความลึกก่อนสลับกลุ่ม (0–10 → 10–30 จอ)</Label>
              <Input type="number" min={0} max={10} value={settings.scrollScreens} onChange={(event) => setSettings({ ...settings, scrollScreens: Number(event.target.value) })} />
            </div>
            <div>
              <Label>เก็บโพสต์อายุไม่เกิน (ชั่วโมง, สูงสุด 24)</Label>
              <Input type="number" min={1} max={24} value={settings.maxPostAgeHours} onChange={(event) => setSettings({ ...settings, maxPostAgeHours: Number(event.target.value) })} />
            </div>
            <div>
              <Label>โพสต์ต่อชุดบันทึก (5–200)</Label>
              <Input type="number" min={5} max={200} value={settings.maxPostsPerRun} onChange={(event) => setSettings({ ...settings, maxPostsPerRun: Number(event.target.value) })} />
            </div>
          </div>
          <p className="text-sm text-muted">“ทุกกี่นาที” คือรอบตรวจโพสต์ใหม่ของกลุ่ม (สูง 3 · ปกติ 10 · ต่ำ 30 นาที ปรับรายกลุ่มได้ที่หน้าแหล่งข้อมูล) เจอเยอะจะตรวจถี่ขึ้น ไม่เจอจะเว้นระยะ เมื่อครบชุดจะบันทึกแล้วอ่านต่อ ถ้าครบความลึกหรือเวลาจะพักให้กลุ่มอื่นและกลับมาต่อจากแท็บเดิมโดยนัดไว้ประมาณ 30 วินาที แต่อาจรอคิวกลุ่มอื่น โหมดตามเก็บไม่หยุดเพราะเจอโพสต์เดิมด้านบน ระบบอ่านพร้อมกันสูงสุด 2 แท็บ และเหลือ 1 ระหว่างกู้ฟีดหรือตามเก็บ เปิด Chrome และเข้าสู่ระบบ Facebook ค้างไว้ การพักทำงานยังใช้ตามที่คุณตั้งไว้</p>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">โทเคนส่วนขยาย (แบบเดิม · ใช้ได้เฉพาะ localhost)</h2>
          <p className="text-sm text-muted">ไม่แสดงโทเคนร่วมบนหน้าเว็บ ใช้การจับคู่อุปกรณ์ที่หน้า <a href="/settings/extension" className="underline">ส่วนขยาย Chrome</a> แทน ปุ่มด้านล่างใช้ยกเลิกโทเคนร่วมเดิม</p>
          <div className="flex gap-2">
            <Button type="button" variant="danger" onClick={() => setConfirmToken(true)}>สร้างโทเคนใหม่</Button>
          </div>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">ดึงข้อมูลเบื้องหลัง (โหมดเงียบ)</h2>
          <p className="text-sm text-muted">เมื่อจับคู่ส่วนขยายแล้ว เปิด facebook.com ค้างใน Chrome โปรไฟล์นั้น — ระบบเปิดหน้าต่างอ่านข้อมูลแยกโดยไม่ดึงโฟกัส คุณใช้ MY-BOT ต่อได้ ตรวจโพสต์ล่าสุดสลับกับอ่านย้อนหลัง ไม่ยืมแท็บส่วนตัว กรุณาอย่าย่อหน้าต่างบอททั้งบาน พักได้จากป๊อปอัปส่วนขยาย การส่งคอมเมนต์จริงยังอาจต้องโฟกัสหน้า Facebook</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={settings.quietPauseOnFacebook ?? true} onChange={(event) => setSettings({ ...settings, quietPauseOnFacebook: event.target.checked })} />
            พักเมื่อคุณกำลังดูฟีด / ข้อความ / Watch — ไม่พักเมื่อเปิดแท็บกลุ่มหรือ Marketplace ค้างไว้ (ใช้เป็นหน้าต่างอ่าน)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={settings.quietPauseWhenLocked ?? false} onChange={(event) => setSettings({ ...settings, quietPauseWhenLocked: event.target.checked })} />
            พักเมื่อหน้าจอคอมพิวเตอร์ล็อกอยู่
          </label>
          <div>
            <Label>ช่วงเวลาพัก (เช่น เวลาเล่นเกม) รูปแบบ 19:00-23:00 คั่นหลายช่วงด้วย , เว้นว่าง = ไม่พัก</Label>
            <Input placeholder="19:00-23:00" value={settings.quietWindow ?? ""} onChange={(event) => setSettings({ ...settings, quietWindow: event.target.value })} />
          </div>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">เฝ้าระวังระบบ (แจ้งเตือนเมื่อระบบผิดปกติ)</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={settings.watchEnabled ?? true} onChange={(event) => setSettings({ ...settings, watchEnabled: event.target.checked })} />
            ส่งแจ้งเตือนภายนอกเมื่อพบปัญหา (หน้าภาพรวมแสดงสีแดงเสมอ)
          </label>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label>ไม่มีโพสต์ใหม่เกิน (ชั่วโมง) ทั้งที่ส่วนขยายออนไลน์</Label>
              <Input type="number" min={1} max={48} value={settings.watchNoPostsHours ?? 6} onChange={(event) => setSettings({ ...settings, watchNoPostsHours: Number(event.target.value) })} />
            </div>
            <div>
              <Label>ส่วนขยายออฟไลน์เกิน (นาที)</Label>
              <Input type="number" min={5} max={720} value={settings.watchExtOfflineMinutes ?? 30} onChange={(event) => setSettings({ ...settings, watchExtOfflineMinutes: Number(event.target.value) })} />
            </div>
            <div>
              <Label>คุณภาพการอ่านโพสต์ตกลง (% ที่ขาดข้อความ/ชื่อเพิ่มขึ้น)</Label>
              <Input type="number" min={10} max={100} value={settings.watchParseSpikePct ?? 30} onChange={(event) => setSettings({ ...settings, watchParseSpikePct: Number(event.target.value) })} />
            </div>
            <div>
              <Label>แจ้งเตือนเรื่องเดิมซ้ำได้ทุก (ชั่วโมง)</Label>
              <Input type="number" min={1} max={48} value={settings.watchAlertEveryHours ?? 6} onChange={(event) => setSettings({ ...settings, watchAlertEveryHours: Number(event.target.value) })} />
            </div>
          </div>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">ลบข้อมูลเก่าอัตโนมัติ</h2>
          <p className="text-sm text-muted-foreground">ระบบลบโพสต์ฟีดที่เก่ากว่าที่กำหนดอัตโนมัติทุกวันเวลา 03:30 น. ค่าเริ่มต้น 3 วัน (72 ชั่วโมง) พร้อมประวัติการดึงที่เก่ากว่ากัน โพสต์ที่ลบแล้วจะไม่ถูกเก็บหรือแจ้งเตือนซ้ำ</p>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label>เก็บโพสต์ฟีดไว้ (วัน · ขั้นต่ำ 3 = 72 ชม.)</Label>
              <Input type="number" min={3} max={365} value={settings.postRetentionDays ?? 3} onChange={(event) => setSettings({ ...settings, postRetentionDays: Number(event.target.value) })} />
            </div>
            <div>
              <Label>เก็บโพสต์ที่บันทึกไว้/ตอบแล้ว/เป็นลีด (วัน)</Label>
              <Input type="number" min={3} max={730} value={settings.leadRetentionDays ?? 90} onChange={(event) => setSettings({ ...settings, leadRetentionDays: Number(event.target.value) })} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Button type="button" variant="outline" onClick={loadRetention}>นับข้อมูลที่จะถูกลบ (ไม่ลบจริง)</Button>
            {retention ? (
              <span>
                รอบถัดไปจะลบโพสต์ {retention.preview.posts.toLocaleString()} จาก {retention.preview.totalPosts.toLocaleString()} โพสต์ · บันทึกดึง {retention.preview.fetchLogs.toLocaleString()} · รอบอ่าน {retention.preview.scrapeRuns.toLocaleString()} · แจ้งเตือน {retention.preview.notifications.toLocaleString()} · session หมดอายุ {retention.preview.sessions.toLocaleString()} · lockout เก่า {retention.preview.loginGuards.toLocaleString()}
              </span>
            ) : null}
          </div>
          {retention?.lastRun ? (
            <p className="text-xs text-muted-foreground">
              ลบล่าสุด {new Date(retention.lastRun.at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}: โพสต์ {retention.lastRun.posts} · บันทึกดึง {retention.lastRun.fetchLogs} · รอบอ่าน {retention.lastRun.scrapeRuns} · แจ้งเตือน {retention.lastRun.notifications} · session {retention.lastRun.sessions ?? 0} · lockout {retention.lastRun.loginGuards ?? 0}{retention.lastRun.more ? " (ยังเหลือ จะลบต่อรอบหน้า)" : ""}
            </p>
          ) : null}
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">แจ้งเตือนภายนอก</h2>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label>แจ้งเตือนเมื่อคะแนนอย่างน้อย</Label>
              <Input type="number" min={0} max={100} value={settings.notifyMinScore} onChange={(event) => setSettings({ ...settings, notifyMinScore: Number(event.target.value) })} />
            </div>
            <div>
              <Label>เวลาสรุปรายวัน (เอเชีย/กรุงเทพ)</Label>
              <Input value={settings.summaryTime} onChange={(event) => setSettings({ ...settings, summaryTime: event.target.value })} placeholder="08:00" />
            </div>
          </div>
          <p className="text-sm text-muted">
            สำรองฐานล่าสุด: {settings.lastBackupAt ? `${settings.lastBackupFile} (${settings.lastBackupAt})` : "ยังไม่มี — ระบบสำรองทุกวัน 03:00"}
            . ข้อมูลหลักอยู่บน Supabase ถ้าต้องกู้คืน ให้หยุดแอปแล้วรัน npm run db:restore -- (ไฟล์สำรอง) --replace
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={settings.notifySound} onChange={(event) => setSettings({ ...settings, notifySound: event.target.checked })} />
            เล่นเสียงเมื่อฟีดมีลีดใหม่
          </label>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label>LINE user id {settings.lineTokenSet ? "(มีโทเคนแล้ว)" : ""}</Label>
              <Input value={settings.lineUserId} onChange={(event) => setSettings({ ...settings, lineUserId: event.target.value })} />
            </div>
            <div>
              <Label>LINE channel access token</Label>
              <Input type="password" value={lineToken} onChange={(event) => setLineToken(event.target.value)} placeholder="ว่างไว้ถ้าไม่เปลี่ยน" />
            </div>
            <div className="md:col-span-2">
              <Label>Discord webhook {settings.discordWebhookSet ? "(มีค่าแล้ว)" : ""}</Label>
              <Input type="password" autoComplete="off" placeholder="ว่างไว้เพื่อเก็บค่าเดิม" value={settings.discordWebhook} onChange={(event) => setSettings({ ...settings, discordWebhook: event.target.value })} />
              <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={clearDiscord} onChange={event => setClearDiscord(event.target.checked)} /> ล้าง Webhook ที่เก็บไว้</label>
            </div>
            <div>
              <Label>อีเมลผู้รับ</Label>
              <Input value={settings.notifyEmailTo} onChange={(event) => setSettings({ ...settings, notifyEmailTo: event.target.value })} />
            </div>
            <div>
              <Label>SMTP host</Label>
              <Input value={settings.smtpHost} onChange={(event) => setSettings({ ...settings, smtpHost: event.target.value })} />
            </div>
            <div>
              <Label>SMTP port</Label>
              <Input type="number" value={settings.smtpPort} onChange={(event) => setSettings({ ...settings, smtpPort: Number(event.target.value) })} />
            </div>
            <div>
              <Label>SMTP user</Label>
              <Input value={settings.smtpUser} onChange={(event) => setSettings({ ...settings, smtpUser: event.target.value })} />
            </div>
            <div>
              <Label>SMTP password {settings.smtpPassSet ? "(มีค่าแล้ว)" : ""}</Label>
              <Input type="password" value={smtpPass} onChange={(event) => setSmtpPass(event.target.value)} />
            </div>
          </div>
        </Card>
        {message ? <p className="text-sm text-pine">{message}</p> : null}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit">บันทึกการตั้งค่า</Button>
      </form>
      <Dialog open={confirmToken} onOpenChange={setConfirmToken} title="สร้างโทเคนใหม่">
        <p>ส่วนขยายที่ใช้อันเก่าจะส่งข้อมูลไม่ได้อีก ต้องวางโทเคนใหม่ในป๊อปอัปของส่วนขยาย</p>
        <div className="mt-4 flex gap-2">
          <Button
            onClick={async () => {
              const data = await api<{ settings: Settings }>("/api/settings/regenerate-token", { method: "POST" });
              setSettings(data.settings);
      setClearDiscord(false);
              setConfirmToken(false);
              setMessage("สร้างโทเคนใหม่แล้ว อย่าลืมอัปเดตในส่วนขยาย");
            }}
          >
            สร้างใหม่
          </Button>
          <Button variant="outline" onClick={() => setConfirmToken(false)}>ยกเลิก</Button>
        </div>
      </Dialog>
    </div>
  );
}
