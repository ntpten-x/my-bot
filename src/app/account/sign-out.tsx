"use client";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui";
import { api } from "@/components/api";

export function AccountLogout() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <div>
    <Button variant="outline" disabled={busy} onClick={async () => {
      if (busy) return;
      setBusy(true); setError("");
      try { await api("/api/auth/logout", { method: "POST" }); window.location.assign("/login"); }
      catch { setError("ออกจากระบบไม่สำเร็จ กรุณาลองใหม่"); setBusy(false); }
    }}><LogOut size={16} aria-hidden="true" />{busy ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}</Button>
    {error ? <p role="alert" className="mt-2 text-sm text-danger">{error}</p> : null}
  </div>;
}
