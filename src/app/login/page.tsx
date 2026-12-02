"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bot, Eye, EyeOff, LoaderCircle, Lock, LogIn, User } from "lucide-react";
import { Button, Input, Label } from "@/components/ui";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ApiError, api } from "@/components/api";
import { SystemStatus } from "./system-status";
import { GoogleSignIn } from "./google-sign-in";
import styles from "./login.module.css";

const REMEMBER_KEY = "mybot.login.remember";
const USERNAME_KEY = "mybot.login.username";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [passwordEnabled, setPasswordEnabled] = useState(true);
  const submitting = useRef(false);

  useEffect(() => {
    try {
      const savedRemember = localStorage.getItem(REMEMBER_KEY) === "1";
      const savedUser = localStorage.getItem(USERNAME_KEY);
      setRemember(savedRemember);
      if (savedRemember && savedUser) setUsername(savedUser);
    } catch {
      /* ignore */
    }

    fetch("/api/auth/status")
      .then((response) => response.json())
      .then((data) => {
        setPasswordEnabled(data.passwordLoginEnabled !== false);
        if (data.authenticated) router.replace("/feed");
        else if (data.memberAuthenticated) router.replace("/account/preview?welcome=1");
        else if (data.needsSetup) router.replace("/setup");
      })
      .catch(() => undefined);
  }, [router]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      try {
        if (remember) {
          localStorage.setItem(REMEMBER_KEY, "1");
          localStorage.setItem(USERNAME_KEY, username);
        } else {
          localStorage.removeItem(REMEMBER_KEY);
          localStorage.removeItem(USERNAME_KEY);
        }
      } catch {
        /* ignore */
      }

      const result = await api<{ weakPassword?: boolean; mfaSetupRequired?: boolean }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      router.replace(result.weakPassword || result.mfaSetupRequired ? "/settings/security" : "/feed");
      router.refresh();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "เข้าสู่ระบบไม่สำเร็จ";
      setError(/Authenticator|recovery code/i.test(message)
        ? "กรุณาเข้าสู่ระบบด้วยปุ่ม Google ด้านบน"
        : message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <div data-login-atmosphere aria-hidden="true" className={styles.atmosphere}>
        <svg className={styles.ribbon} viewBox="0 0 900 600" fill="none">
          <path d="M-80 530C150 470 435 245 535-70" stroke="currentColor" strokeWidth="1" />
          <path d="M-100 425C185 365 510 270 950-60" stroke="currentColor" strokeWidth="1" />
          <path d="M-80 530C150 470 435 245 535-70H-80Z" fill="currentColor" fillOpacity=".14" />
        </svg>
        <svg className={`${styles.ribbon} ${styles.ribbonBottom}`} viewBox="0 0 900 600" fill="none">
          <path d="M-80 530C150 470 435 245 535-70" stroke="currentColor" strokeWidth="1" />
          <path d="M-100 425C185 365 510 270 950-60" stroke="currentColor" strokeWidth="1" />
          <path d="M-80 530C150 470 435 245 535-70H-80Z" fill="currentColor" fillOpacity=".14" />
        </svg>
      </div>

      <div className={styles.themePosition}>
        <ThemeToggle className={styles.themeButton} />
      </div>

      <main className={styles.main}>
        <section
          data-login-card="enterprise-v2"
          aria-labelledby="login-title"
          className={styles.card}
        >
          <header className={styles.branding}>
            <span className={styles.logo}>
              <Bot size={30} strokeWidth={1.6} aria-hidden="true" />
            </span>
            <div>
              <h1 id="login-title" className={styles.brandName}>
                MY-<span className="text-accent">BOT</span>
              </h1>
              <p className={styles.subtitle}>ระบบจัดการบอท</p>
            </div>
          </header>

          <GoogleSignIn passwordLoginEnabled={passwordEnabled} />

          {passwordEnabled ? <form onSubmit={submit} className={styles.form} aria-busy={busy} aria-describedby={error ? "login-error" : undefined}>
            <div>
              <Label htmlFor="username" className={styles.label}>
                <User size={17} strokeWidth={1.75} aria-hidden="true" />
                ชื่อผู้ใช้
              </Label>
              <Input
                id="username"
                name="username"
                className={styles.input}
                autoComplete="username"
                required
                minLength={3}
                maxLength={64}
                pattern={"[A-Za-z0-9_.\\-]+"}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="กรอกชื่อผู้ใช้"
                title="ใช้ตัวอักษรภาษาอังกฤษ ตัวเลข หรือ _ . - จำนวน 3–64 ตัว"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
              />
            </div>

            <div>
              <Label htmlFor="password" className={styles.label}>
                <Lock size={17} strokeWidth={1.75} aria-hidden="true" />
                รหัสผ่าน
              </Label>
              <div className={styles.passwordField}>
                <Input
                  id="password"
                  name="password"
                  className={`${styles.input} ${styles.passwordInput}`}
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  maxLength={200}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="กรอกรหัสผ่าน"
                />
                <button
                  type="button"
                  className={styles.visibilityButton}
                  aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                  aria-pressed={showPassword}
                  aria-controls="password"
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div className={styles.options}>
              <label className={styles.remember} title="จดจำเฉพาะชื่อผู้ใช้บนเครื่องนี้ ไม่บันทึกรหัสผ่านหรือยืดอายุเซสชัน">
                <input
                  type="checkbox"
                  className={styles.checkbox}
                  checked={remember}
                  onChange={(event) => setRemember(event.target.checked)}
                />
                จดจำการเข้าสู่ระบบ
              </label>
              <Link
                href="/reset-password"
                className={styles.resetLink}
              >
                ลืมรหัสผ่าน?
              </Link>
            </div>

            {error ? <p id="login-error" role="alert" className={styles.error}>{error}</p> : null}

            <Button
              type="submit"
              disabled={busy}
              className={styles.submit}
            >
              {busy ? <LoaderCircle size={19} aria-hidden="true" /> : <LogIn size={19} aria-hidden="true" />}
              <span aria-live="polite">{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</span>
            </Button>
          </form> : <p className={styles.help}>เข้าสู่ระบบและสมัครบัญชีผ่าน Google เท่านั้น</p>}
        </section>
      </main>

      <SystemStatus />
    </div>
  );
}
