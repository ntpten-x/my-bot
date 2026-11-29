"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { LogOut, Settings, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";
import { NavGroups } from "./nav-groups";
import styles from "./shell-chrome.module.css";

export function MobileNav({
  open,
  pathname,
  unread,
  onClose,
  onLogout,
  menuButtonRef,
}: {
  open: boolean;
  pathname: string;
  unread: number;
  onClose: () => void;
  onLogout: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!open) {
      setShown(false);
      if (wasOpen.current) {
        wasOpen.current = false;
        menuButtonRef.current?.focus();
      }
      return;
    }

    wasOpen.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => setShown(true));
    closeRef.current?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [...(panelRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? [])];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !panelRef.current?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !panelRef.current?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose, menuButtonRef]);

  if (!open) return null;

  return (
    <div className={styles.mobileOverlay}>
      <button
        type="button"
        aria-label="ปิดเมนู"
        className={cn(
          styles.mobileBackdrop,
          shown ? styles.mobileBackdropShown : "",
        )}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        id="mobile-nav"
        role="dialog"
        aria-modal="true"
        aria-label="เมนู"
        className={cn(
          styles.mobilePanel,
          shown ? styles.mobilePanelShown : "",
        )}
      >
        <div className={styles.sidebarBrand}>
          <BrandMark /><strong>MY-BOT</strong><span>Admin</span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="ปิดเมนู"
            className={styles.mobileClose}
          >
            <X size={18} />
          </button>
        </div>
        <nav className={styles.sidebarNav} aria-label="เมนูหลัก">
          <NavGroups pathname={pathname} unread={unread} onNavigate={onClose} />
        </nav>
        <div className={styles.mobileFooter}>
          <Link href="/settings" prefetch={false} onClick={onClose} className={styles.settingsShortcut}><Settings size={18} />ตั้งค่าระบบ</Link>
          <button
            type="button"
            onClick={onLogout}
            className={styles.mobileLogout}
          >
            <LogOut size={16} /> ออกจากระบบ
          </button>
        </div>
      </div>
    </div>
  );
}
