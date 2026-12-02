import Link from "next/link";
import { Bot } from "lucide-react";
import styles from "./account.module.css";

export function AccountFrame({ displayName, children, wide = false }: { displayName: string; children: React.ReactNode; wide?: boolean }) {
  const name = displayName.trim() || "สมาชิก";
  const initial = [...name][0]?.toLocaleUpperCase("th-TH") || "ส";
  return <div className={styles.shell}>
    <header className={styles.topbar}>
      <div className={styles.topbarInner}>
        <Link href="/account" className={styles.brand}><Bot className={styles.brandIcon} size={30} aria-hidden="true" /><span>MY-BOT</span><span className={styles.brandSub}>ระบบจัดการและทำงานอัตโนมัติ</span></Link>
        <div className={styles.topUser} aria-label={`บัญชี ${name}`}><span className={styles.topAvatar}>{initial}</span><span>{name}</span></div>
      </div>
    </header>
    <main className={`${styles.content} ${wide ? styles.contentWide : ""}`}>{children}</main>
  </div>;
}
