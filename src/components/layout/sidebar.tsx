"use client";

import Link from "next/link";
import { Settings } from "lucide-react";
import { BrandMark } from "./brand-mark";
import { NavGroups } from "./nav-groups";
import styles from "./shell-chrome.module.css";

export function Sidebar({
  pathname,
  unread,
}: {
  pathname: string;
  unread: number;
}) {
  return (
    <aside className={styles.sidebar}>
      <div className={styles.sidebarBrand}>
        <BrandMark /><strong>MY-BOT</strong><span>Admin</span>
      </div>
      <nav className={styles.sidebarNav} aria-label="เมนูหลัก">
        <NavGroups pathname={pathname} unread={unread} />
      </nav>
      <div className={styles.sidebarFooter}>
        <Link href="/settings" prefetch={false} className={styles.settingsShortcut}><Settings size={18} />ตั้งค่าระบบ</Link>
      </div>
    </aside>
  );
}
