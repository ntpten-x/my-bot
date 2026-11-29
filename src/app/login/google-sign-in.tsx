"use client";
import { useEffect, useState } from "react";
import styles from "./login.module.css";

export function GoogleSignIn({ passwordLoginEnabled = true }: { passwordLoginEnabled?: boolean }) {
  const [enabled, setEnabled] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const errors: Record<string, string> = {
      disabled: "ยังไม่ได้เปิด Google Login กรุณาใช้ช่องทางเดิมหรือติดต่อเจ้าของระบบ",
      cancelled: "ยกเลิกการเข้าสู่ระบบด้วย Google แล้ว",
      state: "คำขอเข้าสู่ระบบหมดอายุหรือไม่ตรงกับเบราว์เซอร์นี้ กรุณาเริ่มใหม่",
      suspended: "บัญชีถูกระงับ กรุณาติดต่อเจ้าของระบบ",
      identity: "ผูกบัญชี Google นี้ไม่สำเร็จ กรุณาติดต่อเจ้าของระบบ",
      setup: "Google Login ยังไม่พร้อม กรุณาติดต่อเจ้าของระบบเพื่อตรวจการตั้งค่าและ Migration",
    };
    const code = new URLSearchParams(window.location.search).get("google_error");
    if (code) setError(errors[code] || "เข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาลองใหม่");
    const controller = new AbortController();
    let disposed = false;
    const timeout = setTimeout(() => controller.abort(), 8000);
    fetch("/api/auth/google/status", { signal: controller.signal, cache: "no-store" })
      .then(async response => { const data = await response.json(); if (!disposed && !controller.signal.aborted) setEnabled(response.ok && data.enabled === true); })
      .catch(() => undefined)
      .finally(() => { clearTimeout(timeout); if (!disposed) setChecking(false); });
    return () => { disposed = true; controller.abort(); clearTimeout(timeout); };
  }, []);
  return <div className={styles.googleSection}>
    <button type="button" className={styles.googleButton} disabled={!enabled || checking}
      onClick={() => { if (enabled) window.location.assign("/api/auth/google"); }}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.23c1.89-1.74 2.99-4.31 2.99-7.36Z" />
        <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.61-2.41l-3.23-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.59A10 10 0 0 0 12 22Z" />
        <path fill="#FBBC05" d="M6.41 13.92a6 6 0 0 1 0-3.84V7.49H3.07a10 10 0 0 0 0 9.02l3.34-2.59Z" />
        <path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.82 1.49l2.86-2.86A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.93 5.49l3.34 2.59A6 6 0 0 1 12 5.96Z" />
      </svg>
      เข้าสู่ระบบด้วย Google
    </button>
    {!enabled && !checking ? <p className={styles.help}>Google Login ยังไม่พร้อม กรุณาตรวจการตั้งค่าและ Migration{passwordLoginEnabled ? " ใช้บัญชีเดิมด้านล่างได้" : " หรือติดต่อผู้ดูแลผ่านช่องทางกู้คืน"}</p> : null}
    {error ? <p role="alert" className={styles.error}>{error}</p> : null}
    {passwordLoginEnabled ? <p className={styles.loginDivider}>หรือใช้บัญชีเดิมของเจ้าของระบบ</p> : null}
  </div>;
}
