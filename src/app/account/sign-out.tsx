"use client";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { api } from "@/components/api";
import styles from "./account.module.css";

export function AccountLogout() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <div>
    <button type="button" className={styles.logout} disabled={busy} onClick={async () => {
      if (busy) return;
      setBusy(true); setError("");
      try { await api("/api/auth/logout", { method: "POST" }); window.location.assign("/login"); }
      catch { setError("ออกจากระบบไม่สำเร็จ กรุณาลองใหม่"); setBusy(false); }
    }}><LogOut size={16} aria-hidden="true" />{busy ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}</button>
    {error ? <p role="alert" className={styles.logoutError}>{error}</p> : null}
  </div>;
}
