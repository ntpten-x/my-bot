"use client";

import { useEffect, useState } from "react";
import styles from "./login.module.css";

type HealthState = "checking" | "ready" | "unavailable";

const labels: Record<HealthState, string> = {
  checking: "กำลังตรวจสอบระบบ…",
  ready: "ระบบพร้อมใช้งาน",
  unavailable: "ไม่สามารถเชื่อมต่อระบบ",
};

/** Public health confirms web availability, not the database, worker or AI providers. */
export function SystemStatus() {
  const [state, setState] = useState<HealthState>("checking");

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | undefined;
    let nextCheck: ReturnType<typeof setTimeout> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    async function check() {
      clearTimeout(nextCheck);
      clearTimeout(timeout);
      controller?.abort();
      const request = new AbortController();
      controller = request;

      if (!navigator.onLine) {
        setState("unavailable");
        return;
      }

      timeout = setTimeout(() => request.abort(), 8000);
      try {
        const response = await fetch("/api/v1/health", {
          cache: "no-store",
          signal: request.signal,
        });
        const data = await response.json();
        if (!disposed && controller === request) {
          setState(response.ok && data?.ok === true ? "ready" : "unavailable");
        }
      } catch {
        if (!disposed && controller === request) setState("unavailable");
      } finally {
        if (!disposed && controller === request) {
          clearTimeout(timeout);
          nextCheck = setTimeout(check, 60_000);
        }
      }
    }

    function offline() {
      controller?.abort();
      controller = undefined;
      clearTimeout(nextCheck);
      clearTimeout(timeout);
      setState("unavailable");
    }

    void check();
    window.addEventListener("online", check);
    window.addEventListener("offline", offline);
    return () => {
      disposed = true;
      controller?.abort();
      clearTimeout(nextCheck);
      clearTimeout(timeout);
      window.removeEventListener("online", check);
      window.removeEventListener("offline", offline);
    };
  }, []);

  return (
    <div
      className={styles.status}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-state={state}
      title="สถานะการเชื่อมต่อเว็บแอป ไม่รวมฐานข้อมูล ตัวประมวลผล และบริการ AI"
    >
      <span className={styles.statusDot} aria-hidden="true" />
      {labels[state]}
    </div>
  );
}
