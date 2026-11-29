"use client";
import { FormEvent, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button, Input, Label } from "@/components/ui";
import { api } from "@/components/api";
import styles from "../login.module.css";

export default function GoogleMfaPage() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true; setBusy(true); setError("");
    try {
      const result = await api<{ redirect: string }>("/api/auth/google/mfa", { method: "POST", body: JSON.stringify({ code }) });
      window.location.assign(result.redirect === "/settings/security" ? "/settings/security" : "/feed");
    } catch (error) { setError(error instanceof Error ? error.message : "ยืนยันไม่สำเร็จ"); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <div className={styles.page}><main className={styles.main}>
    <section className={styles.card} aria-labelledby="google-mfa-title">
      <ShieldCheck size={32} className="mb-5 text-accent" aria-hidden="true" />
      <h1 id="google-mfa-title" className="text-xl font-semibold">ยืนยันตัวตนอีกขั้น</h1>
      <p className="mb-6 mt-2 text-sm text-muted">ยืนยันบัญชี Google แล้ว กรุณากรอกรหัส Authenticator ของ MY-BOT หรือ Recovery Code ภายใน 5 นาที</p>
      <form onSubmit={submit} className={styles.form} aria-busy={busy}>
        <div><Label htmlFor="google-otp" className={styles.label}>รหัสยืนยัน</Label>
          <Input id="google-otp" name="code" className={styles.input} autoFocus autoComplete="one-time-code" required maxLength={64} value={code} onChange={event => setCode(event.target.value)} />
        </div>
        {error ? <p role="alert" className={styles.error}>{error}</p> : null}
        <Button type="submit" disabled={busy} className={styles.submit}>{busy ? "กำลังตรวจสอบ…" : "ยืนยันและเข้าสู่ระบบ"}</Button>
        <a href="/api/auth/google" className={styles.resetLink}>เริ่มเข้าสู่ระบบด้วย Google ใหม่</a>
      </form>
    </section>
  </main></div>;
}
