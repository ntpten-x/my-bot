import Link from "next/link";
import { CreditCard, Database, Hash, House, LockKeyhole, MessageCircle, Radio, UserRound } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";
import shellStyles from "@/components/layout/shell-chrome.module.css";
import { MEMBER_FEATURES, type MemberFeatureId } from "@/lib/membership/member-features";
import styles from "./home/home.module.css";

type MemberSection = MemberFeatureId | "account" | "billing";
const featureIcons = { overview: House, feed: Radio, sources: Database, keywords: Hash, comments: MessageCircle };

function MemberNav({ selected }: { selected: MemberSection }) {
  function featureLink(id: MemberFeatureId) {
    const feature = MEMBER_FEATURES.find(entry => entry.id === id) ?? MEMBER_FEATURES[0];
    const Icon = featureIcons[id];
    return <Link key={id} href={id === "overview" ? "/account/home" : `/account/home?feature=${id}&gate=1`} aria-current={selected === id ? "page" : undefined} className={`${shellStyles.navLink} ${selected === id ? shellStyles.navLinkActive : ""}`}>
      <Icon size={17} aria-hidden="true" /><span className={shellStyles.navLinkText}>{id === "overview" ? "หน้าหลัก" : feature.label}</span>{id === "overview" ? null : <LockKeyhole size={12} aria-label="ล็อก" />}
    </Link>;
  }
  function accountLink(href: string, label: string, Icon: typeof UserRound, active: boolean) {
    return <Link href={href} aria-current={active ? "page" : undefined} className={`${shellStyles.navLink} ${active ? shellStyles.navLinkActive : ""}`}>
      <Icon size={17} aria-hidden="true" /><span className={shellStyles.navLinkText}>{label}</span>
    </Link>;
  }
  return <nav aria-label="เมนูหลัก" className={shellStyles.sidebarNav}><div className={shellStyles.navGroups}>
    <section className={shellStyles.quickLinks}>{featureLink("overview")}</section>
    <section className={shellStyles.navSection}><h2 className={shellStyles.sectionLabel}>บัญชีและแพ็กเกจ</h2><div className={shellStyles.sectionLinks}>{accountLink("/account", "บัญชีของคุณ", UserRound, selected === "account")}{accountLink("/account/billing", "ตรวจสอบแพ็กเกจ", CreditCard, selected === "billing")}</div></section>
    <section className={shellStyles.navSection}><h2 className={shellStyles.sectionLabel}>จัดการข้อมูล</h2><div className={shellStyles.sectionLinks}>{featureLink("sources")}{featureLink("keywords")}</div></section>
    <section className={shellStyles.navSection}><h2 className={shellStyles.sectionLabel}>ลีด</h2><div className={shellStyles.sectionLinks}>{featureLink("feed")}</div></section>
    <section className={shellStyles.navSection}><h2 className={shellStyles.sectionLabel}>อัตโนมัติ</h2><div className={shellStyles.sectionLinks}>{featureLink("comments")}</div></section>
  </div></nav>;
}

export function MemberAppFrame({ displayName, selected, mainClassName, children }: {
  displayName: string;
  selected: MemberSection;
  mainClassName?: string;
  children: React.ReactNode;
}) {
  const name = displayName.trim() || "สมาชิก";
  const initial = [...name][0]?.toLocaleUpperCase("th-TH") || "ส";
  return <div className={styles.memberApp}>
    <aside className={shellStyles.sidebar}><div className={shellStyles.sidebarBrand}><BrandMark /><strong>MY-BOT</strong><span>สมาชิก</span></div><MemberNav selected={selected} /></aside>
    <div className={styles.mainColumn}>
      <header className={shellStyles.header}><div className={styles.mobileBrand}><BrandMark size={22} /><strong>MY-BOT</strong></div><Link href="/account" className={styles.headerProfile}><span className={shellStyles.avatar}>{initial}</span><span><strong>{name}</strong><small>สมาชิก</small></span></Link></header>
      <nav className={styles.mobileNav} aria-label="เมนูหลักบนมือถือ">
        <Link href="/account/home" aria-current={selected === "overview" ? "page" : undefined}><House size={16} aria-hidden="true" />หน้าหลัก</Link>
        <Link href="/account" aria-current={selected === "account" ? "page" : undefined}><UserRound size={16} aria-hidden="true" />บัญชีของคุณ</Link>
        <Link href="/account/billing" aria-current={selected === "billing" ? "page" : undefined}><CreditCard size={16} aria-hidden="true" />แพ็กเกจ</Link>
        {MEMBER_FEATURES.filter(item => item.id !== "overview").map(item => { const Icon = featureIcons[item.id]; return <Link key={item.id} href={`/account/home?feature=${item.id}&gate=1`} aria-current={selected === item.id ? "page" : undefined}><Icon size={16} aria-hidden="true" />{item.label}<LockKeyhole size={12} aria-label="ล็อก" /></Link>; })}
      </nav>
      <main className={mainClassName ?? styles.appMain}>{children}</main>
    </div>
  </div>;
}
