import Link from "next/link";
import { redirect } from "next/navigation";
import { Database, Hash, House, LockKeyhole, MessageCircle, Radio, ShieldCheck, UserRound } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";
import shellStyles from "@/components/layout/shell-chrome.module.css";
import { getMemberSession } from "@/lib/identity/member-session";
import { getPlanCatalog } from "@/lib/membership/catalog-store";
import { isMemberFeatureId, MEMBER_FEATURES, planIncludesMemberFeature, type MemberFeatureId } from "@/lib/membership/member-features";
import { MemberPlanGate } from "./plan-gate";
import styles from "./home.module.css";

export const dynamic = "force-dynamic";

const featureIcons = { overview: House, feed: Radio, sources: Database, keywords: Hash, comments: MessageCircle };
const actionLabels = { overview: "เริ่มใช้งานระบบ", feed: "เปิดฟีดโพสต์", sources: "เพิ่มแหล่งข้อมูล", keywords: "จัดการคำสำคัญ", comments: "ตั้งกฎคอมเมนต์" };

type StatusCheck = { label: string; value: string; detail: string; level: "ok" | "warn" | "off" };

function StatusCard({ check }: { check: StatusCheck }) {
  return <div className={`${styles.checkCard} ${styles[`check${check.level}`]}`}>
    <div className={styles.checkTop}><span className={styles.statusDot} /><span>{check.label}</span><small>{check.level === "ok" ? "พร้อม" : "ยังไม่เปิด"}</small></div>
    <strong>{check.value}</strong><p>{check.detail}</p>
  </div>;
}

function Overview({ accountApproved }: { accountApproved: boolean }) {
  const sections: { title: string; checks: StatusCheck[] }[] = [
    { title: "สถานะรวม", checks: [
      { label: "บัญชีของคุณ", value: accountApproved ? "อนุมัติแล้ว" : "รอการอนุมัติ", detail: accountApproved ? "บัญชีสมาชิกพร้อมสำหรับขั้นตอนถัดไป" : "รอเจ้าของระบบอนุมัติบัญชี", level: accountApproved ? "ok" : "warn" },
      { label: "แพ็กเกจสมาชิก", value: "ยังไม่มีแพ็กเกจ", detail: "ระบบยังไม่เปิดรับสมัครหรือชำระเงิน", level: "off" },
      { label: "ส่วนขยาย Chrome", value: "ยังไม่เปิดให้เชื่อม", detail: "จะเชื่อมได้เมื่อพื้นที่สมาชิกและสิทธิ์พร้อม", level: "off" },
      { label: "โพสต์ใหม่", value: "ยังไม่เปิดใช้งาน", detail: "ฟีดโพสต์ของบัญชีนี้ยังล็อก", level: "off" },
      { label: "คุณภาพการอ่านโพสต์", value: "ยังไม่มีข้อมูล", detail: "ต้องเริ่มดึงฟีดก่อนจึงจะแสดงผล", level: "off" },
      { label: "บอทตามกฎ", value: "ยังไม่เปิดใช้งาน", detail: "ฟีเจอร์คอมเมนต์อัตโนมัติอยู่ในแพ็กเกจโปร", level: "off" },
    ] },
    { title: "บอทตามกฎ", checks: [
      { label: "การจัดประเภทโพสต์", value: "ยังไม่เริ่ม", detail: "ระบบยังไม่ได้ประมวลผลโพสต์ของบัญชีนี้", level: "off" },
      { label: "ความแม่นยำย้อนหลัง", value: "ยังไม่มีข้อมูล", detail: "จะแสดงเมื่อมีผลการจัดประเภท", level: "off" },
      { label: "โพสต์ที่พบ", value: "ยังไม่เปิดฟีด", detail: "ยังไม่แสดงข้อมูลโพสต์ของบัญชีนี้", level: "off" },
    ] },
    { title: "บัญชี Facebook", checks: [
      { label: "การเชื่อมต่อ", value: "ยังไม่เปิดให้เชื่อม", detail: "ฟีเจอร์นี้ยังล็อกสำหรับบัญชีสมาชิก", level: "off" },
      { label: "การเก็บโพสต์", value: "ยังไม่เริ่ม", detail: "ต้องมีแพ็กเกจและพื้นที่ข้อมูลส่วนตัวก่อน", level: "off" },
    ] },
  ];
  return <>
    <div className={styles.statusPills}><span className={accountApproved ? styles.statusPillApproved : styles.statusPillPending}>{accountApproved ? "บัญชีอนุมัติแล้ว" : "รออนุมัติบัญชี"}</span><span>ยังไม่มีแพ็กเกจ</span><span>ฟีเจอร์ล็อก</span></div>
    {sections.map(section => <section key={section.title} className={styles.overviewSection} aria-label={section.title}>
      <h2><span className={`${styles.sectionDot} ${styles.dotoff}`} />{section.title}</h2>
      <div className={styles.checkGrid}>{section.checks.map(check => <StatusCard key={check.label} check={check} />)}</div>
    </section>)}
  </>;
}

function LockedFeature({ featureId }: { featureId: MemberFeatureId }) {
  const feature = MEMBER_FEATURES.find(item => item.id === featureId) ?? MEMBER_FEATURES[0];
  const Icon = featureIcons[featureId];
  return <section className={styles.lockedPanel} aria-label={`${feature.label}ยังล็อก`}>
    <span className={styles.lockedIcon}><Icon size={31} aria-hidden="true" /></span>
    <h2>{feature.label}ยังไม่เปิดใช้งาน</h2>
    <p>{feature.description} เมื่อบัญชีมีแพ็กเกจที่รองรับและระบบสมาชิกพร้อม ข้อมูลของคุณจะแสดงที่นี่</p>
    <span className={styles.lockedTag}><LockKeyhole size={14} aria-hidden="true" />ล็อกการใช้งาน</span>
  </section>;
}

function MemberNav({ selected }: { selected: MemberFeatureId }) {
  function item(id: MemberFeatureId) {
    const feature = MEMBER_FEATURES.find(entry => entry.id === id) ?? MEMBER_FEATURES[0];
    const Icon = featureIcons[id];
    return <Link key={id} href={id === "overview" ? "/account/home" : `/account/home?feature=${id}&gate=1`} aria-current={selected === id ? "page" : undefined} className={`${shellStyles.navLink} ${selected === id ? shellStyles.navLinkActive : ""}`}>
      <Icon size={17} aria-hidden="true" /><span className={shellStyles.navLinkText}>{id === "overview" ? "หน้าหลัก" : feature.label}</span>{id === "overview" ? null : <LockKeyhole size={12} aria-label="ล็อก" />}
    </Link>;
  }
  return <nav aria-label="เมนูหลัก" className={shellStyles.sidebarNav}><div className={shellStyles.navGroups}>
    <section className={shellStyles.quickLinks}>{item("overview")}</section>
    <section className={shellStyles.navSection}><h2 className={shellStyles.sectionLabel}>จัดการข้อมูล</h2><div className={shellStyles.sectionLinks}>{item("sources")}{item("keywords")}</div></section>
    <section className={shellStyles.navSection}><h2 className={shellStyles.sectionLabel}>ลีด</h2><div className={shellStyles.sectionLinks}>{item("feed")}</div></section>
    <section className={shellStyles.navSection}><h2 className={shellStyles.sectionLabel}>อัตโนมัติ</h2><div className={shellStyles.sectionLinks}>{item("comments")}</div></section>
  </div></nav>;
}

export default async function MemberHomePage({ searchParams }: { searchParams: Promise<{ feature?: string; welcome?: string; gate?: string }> }) {
  const session = await getMemberSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const selected = isMemberFeatureId(params.feature) ? params.feature : "overview";
  const feature = MEMBER_FEATURES.find(item => item.id === selected) ?? MEMBER_FEATURES[0];
  const catalog = await getPlanCatalog();
  const supportedPlans = catalog.plans.filter(plan => planIncludesMemberFeature(plan.id, selected));
  const name = session.displayName.trim() || session.email;
  const initial = [...name][0]?.toLocaleUpperCase("th-TH") || "ส";
  return <div className={styles.memberApp}>
    <aside className={shellStyles.sidebar}><div className={shellStyles.sidebarBrand}><BrandMark /><strong>MY-BOT</strong><span>Member</span></div><MemberNav selected={selected} /><div className={shellStyles.sidebarFooter}><Link href="/account" className={shellStyles.settingsShortcut}><UserRound size={18} aria-hidden="true" />บัญชีและแพ็กเกจ</Link></div></aside>
    <div className={styles.mainColumn}>
      <header className={shellStyles.header}><div className={styles.mobileBrand}><BrandMark size={22} /><strong>MY-BOT</strong></div><Link href="/account" className={styles.headerProfile}><span className={shellStyles.avatar}>{initial}</span><span><strong>{name}</strong><small>สมาชิก</small></span></Link></header>
      <nav className={styles.mobileNav} aria-label="เมนูหลักบนมือถือ">{MEMBER_FEATURES.map(item => { const Icon = featureIcons[item.id]; return <Link key={item.id} href={item.id === "overview" ? "/account/home" : `/account/home?feature=${item.id}&gate=1`} aria-current={selected === item.id ? "page" : undefined}><Icon size={16} aria-hidden="true" />{item.label}{item.id === "overview" ? null : <LockKeyhole size={12} aria-label="ล็อก" />}</Link>; })}</nav>
      <main className={styles.appMain}>
        <div className={styles.pageHeader}><div><h1><span className={styles.pageDot} />{selected === "overview" ? "ภาพรวมระบบ" : feature.label}</h1><p>{selected === "overview" ? "สถานะบัญชีและการใช้งาน MY-BOT ของคุณ" : feature.description}</p></div><div className={styles.toolbar}><MemberPlanGate featureName={feature.label} actionLabel={actionLabels[selected]} plans={catalog.plans} supportedPlanIds={supportedPlans.map(plan => plan.id)} autoOpen={params.welcome === "1" || params.gate === "1"} /></div></div>
        <div className={styles.readonlyBanner}><LockKeyhole size={19} aria-hidden="true" /><span><strong>ฟีเจอร์ยังล็อก</strong> บัญชีนี้ยังไม่มีแพ็กเกจ และระบบสมาชิกยังไม่เปิดใช้งานฟีเจอร์จริง</span><Link href="/account#available-plans-title">ดูแพ็กเกจ</Link></div>
        {selected === "overview" ? <Overview accountApproved={session.status === "active"} /> : <LockedFeature featureId={selected} />}
        {selected !== "overview" ? <div className={styles.coverage}><div><LockKeyhole size={20} aria-hidden="true" /><div><h3>แพ็กเกจที่มีฟีเจอร์นี้</h3><p>การเลือกดูแพ็กเกจยังไม่เปิดสิทธิ์ใช้งาน</p></div></div><div className={styles.planTags}>{supportedPlans.map(plan => <span key={plan.id}>{plan.name}</span>)}</div></div> : null}
        <div className={styles.bottomBar}><ShieldCheck size={22} aria-hidden="true" /><div><strong>ข้อมูลของบัญชีคุณ</strong><p>ส่วนที่ยังล็อกจะไม่อ่านข้อมูลธุรกิจหรือเริ่มทำงานแทนคุณ</p></div><Link href="/account">บัญชีและแพ็กเกจ</Link></div>
      </main>
    </div>
  </div>;
}
