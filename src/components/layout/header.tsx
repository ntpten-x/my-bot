"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Bell, ChevronDown, LogOut, Menu, Settings, ShieldCheck, X } from "lucide-react";
import { BrandMark } from "./brand-mark";
import { ThemeToggle } from "./theme-toggle";
import styles from "./shell-chrome.module.css";

export function Header({
  open,
  onToggle,
  menuButtonRef,
  unread,
  ownerName,
  onLogout,
}: {
  open: boolean;
  onToggle: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  unread: number;
  ownerName: string;
  onLogout: () => void;
}) {
  const pathname = usePathname();
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { setProfileOpen(false); }, [pathname]);
  useEffect(() => {
    if (!profileOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (!profileRef.current?.contains(event.target as Node)) setProfileOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setProfileOpen(false);
        profileButtonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [profileOpen]);

  const name = ownerName.trim() || "Admin";
  return <header className={styles.header}>
    <div className={styles.headerMobileBrand}>
      <button ref={menuButtonRef} type="button" aria-expanded={open} aria-controls="mobile-nav"
        aria-label={open ? "ปิดเมนู" : "เปิดเมนู"} onClick={onToggle} className={styles.mobileMenuButton}>
        {open ? <X size={19} /> : <Menu size={19} />}
      </button>
      <BrandMark size={23} /><span>MY-BOT</span>
    </div>
    <div className={styles.headerActions}>
      <Link href="/notifications" prefetch={false} className={styles.notificationLink} aria-label={unread ? `การแจ้งเตือน ${unread} รายการ` : "การแจ้งเตือน"} title="การแจ้งเตือน">
        <Bell size={20} />{unread > 0 ? <span className={styles.notificationDot} /> : null}
      </Link>
      <div className={styles.profile} ref={profileRef}>
        <button ref={profileButtonRef} type="button" className={styles.profileTrigger} aria-label={`เมนูบัญชี ${name}`} aria-expanded={profileOpen} aria-haspopup="true" aria-controls={profileOpen ? "owner-profile-menu" : undefined} onClick={() => setProfileOpen(value => !value)}>
          <span className={styles.avatar}>{name.charAt(0).toLocaleUpperCase()}</span>
          <span className={styles.profileText}><strong>{name}</strong><small>Super Admin</small></span>
          <ChevronDown size={15} className={profileOpen ? styles.chevronUp : ""} />
        </button>
        {profileOpen ? <div id="owner-profile-menu" className={styles.profileMenu}>
          <div className={styles.profileMenuIntro}><strong>{name}</strong><span>เจ้าของระบบ</span></div>
          <Link href="/admin/roles" onClick={() => setProfileOpen(false)}><ShieldCheck size={16} />บทบาทและสิทธิ์</Link>
          <Link href="/settings" onClick={() => setProfileOpen(false)}><Settings size={16} />ตั้งค่าระบบ</Link>
          <div className={styles.themeRow}><span>ธีมหน้าจอ</span><ThemeToggle className={styles.headerThemeToggle} /></div>
          <button type="button" onClick={() => { setProfileOpen(false); onLogout(); }}><LogOut size={16} />ออกจากระบบ</button>
        </div> : null}
      </div>
    </div>
  </header>;
}
