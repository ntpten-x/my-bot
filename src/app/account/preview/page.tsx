import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Bell, BookOpen, Database, Eye, Hash, House, LockKeyhole, MessageCircle, Radio, ShieldCheck, UserRound } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";
import shellStyles from "@/components/layout/shell-chrome.module.css";
import { getMemberSession } from "@/lib/identity/member-session";
import { getPlanCatalog } from "@/lib/membership/catalog-store";
import { isPreviewFeatureId, planIncludesPreviewFeature, PREVIEW_FEATURES, type PreviewFeatureId } from "@/lib/membership/preview";
import { PreviewPlanGate } from "./plan-gate";
import styles from "./preview.module.css";

export const dynamic = "force-dynamic";

const featureIcons = { overview: House, feed: Radio, sources: Database, keywords: Hash, comments: MessageCircle };
const actionLabels = { overview: "ตรวจใหม่ทั้งหมด", feed: "เปิดฟีดจริง", sources: "เพิ่มแหล่งข้อมูล", keywords: "จัดการคำสำคัญ", comments: "ตั้งกฎคอมเมนต์" };
const samplePosts = [
  { type: "ผู้ซื้อ", text: "ตัวอย่าง: มองหาร้านทำป้ายหน้าร้านในกรุงเทพฯ ขอคำแนะนำและช่วงราคา", source: "กลุ่มตัวอย่าง A", time: "10 นาทีที่แล้ว" },
  { type: "ผู้ขาย", text: "ตัวอย่าง: รับออกแบบโลโก้และสื่อสำหรับร้านขนาดเล็ก", source: "กลุ่มตัวอย่าง B", time: "28 นาทีที่แล้ว" },
  { type: "โฆษณา", text: "ตัวอย่าง: โปรโมชั่นอุปกรณ์สำนักงานประจำเดือน", source: "กลุ่มตัวอย่าง A", time: "1 ชั่วโมงที่แล้ว" },
] as const;

type SampleCheck = { label: string; value: string; detail: string; level: "ok" | "warn" | "off" };
const sampleSections: { title: string; level: SampleCheck["level"]; checks: SampleCheck[] }[] = [
  { title: "สถานะรวม", level: "warn", checks: [
    { label: "ฐานข้อมูล", value: "เชื่อมต่อปกติ · ตัวอย่าง", detail: "สถานะจำลองเพื่อแสดงหน้าตาระบบ", level: "ok" },
    { label: "ตัวทำงานเบื้องหลัง", value: "ทำงานปกติ · ตัวอย่าง", detail: "ยังไม่เริ่มงานสำหรับบัญชีนี้", level: "ok" },
    { label: "ส่วนขยาย Chrome", value: "รอเปิดใช้งาน", detail: "การเชื่อมต่อจริงยังล็อกไว้", level: "warn" },
    { label: "โพสต์ใหม่", value: "รอเริ่มดึงฟีด", detail: "ตัวเลขและสถานะจริงยังไม่เปิด", level: "off" },
    { label: "คุณภาพการอ่านโพสต์", value: "รอข้อมูลจริง", detail: "ต้องมีฟีดของบัญชีนี้ก่อน", level: "off" },
    { label: "บอทตามกฎ", value: "ยังไม่เปิดใช้งาน", detail: "คอมเมนต์อัตโนมัติอยู่ในแพ็กโปร", level: "warn" },
  ] },
  { title: "บอทตามกฎ", level: "off", checks: [
    { label: "การจัดประเภทโพสต์", value: "ตัวอย่างการคัดกรอง", detail: "ไม่ประมวลผลโพสต์จริงใน Preview", level: "ok" },
    { label: "ความแม่นยำย้อนหลัง", value: "รอข้อมูล", detail: "ไม่มีข้อมูลสมาชิกจริงให้ประเมิน", level: "off" },
    { label: "โพสต์ที่พบ", value: "0 โพสต์จริง", detail: "ตัวอย่างโพสต์อยู่ในเมนูฟีด", level: "off" },
  ] },
  { title: "บัญชี Facebook", level: "off", checks: [
    { label: "การเชื่อมต่อ", value: "ยังไม่เชื่อม", detail: "Preview ไม่แตะบัญชี Facebook ของคุณ", level: "off" },
    { label: "การเก็บโพสต์", value: "ยังไม่เริ่ม", detail: "ต้องเปิดสิทธิ์พื้นที่สมาชิกก่อน", level: "off" },
  ] },
];

function SampleCheckCard({ check }: { check: SampleCheck }) {
  return <div className={`${styles.checkCard} ${styles[`check${check.level}`]}`}><div className={styles.checkTop}><span className={styles.statusDot} /><span>{check.label}</span><small>{check.level === "ok" ? "ตัวอย่าง" : check.level === "warn" ? "รอเปิด" : "ยังไม่ใช้"}</small></div><strong>{check.value}</strong><p>{check.detail}</p></div>;
}

function OverviewSample() {
  return <>
    <div className={styles.statusPills}><span>ตัวอย่างการทำงาน</span><span>ข้อมูลจริง 0</span><span>ฟีเจอร์ล็อก</span><span>ยังไม่สมัครแพ็กเกจ</span></div>
    {sampleSections.map(section => <section key={section.title} className={styles.overviewSection} aria-label={section.title}><h2><span className={`${styles.sectionDot} ${styles[`dot${section.level}`]}`} />{section.title}<small>ข้อมูลตัวอย่าง</small></h2><div className={styles.checkGrid}>{section.checks.map(check => <SampleCheckCard key={check.label} check={check} />)}</div></section>)}
  </>;
}

function SamplePosts() {
  return <div className={styles.postList}>{samplePosts.map(post => <article key={post.text} className={styles.post}><div><span className={styles.postType}>{post.type}</span><small>{post.source} · {post.time}</small></div><p>{post.text}</p></article>)}</div>;
}

function FeatureSample({ featureId }: { featureId: PreviewFeatureId }) {
  if (featureId === "feed") return <div className={styles.demoBody}><p className={styles.demoIntro}>ตัวอย่างการจัดประเภทโพสต์ที่ระบบดึงมาเพื่อให้คุณอ่านและคัดกรอง</p><SamplePosts /></div>;
  if (featureId === "sources") return <div className={styles.demoBody}><p className={styles.demoIntro}>ตัวอย่างรายการแหล่งข้อมูลที่สมาชิกจะกำหนดได้ตามโควตาแพ็กเกจ</p><div className={styles.sourceList}><div><Database size={20} aria-hidden="true" /><span><strong>กลุ่มตัวอย่าง A</strong><small>กลุ่ม Facebook · ข้อมูลสมมติ</small></span><em>ตัวอย่าง</em></div><div><Database size={20} aria-hidden="true" /><span><strong>กลุ่มตัวอย่าง B</strong><small>กลุ่ม Facebook · ข้อมูลสมมติ</small></span><em>ตัวอย่าง</em></div></div></div>;
  if (featureId === "keywords") return <div className={styles.demoBody}><p className={styles.demoIntro}>ตัวอย่างคำที่ใช้จัดกลุ่มโพสต์ ฟีเจอร์นี้อยู่ในแพ็กเกจดึงฟีด</p><div className={styles.keywordList}>{["หาร้าน", "ขอราคา", "แนะนำร้าน", "รับทำ"].map(word => <span key={word}># {word}</span>)}</div><div className={styles.demoSection}><h3>ผลลัพธ์ที่คาดหวัง</h3><p>ระบบช่วยนำโพสต์ที่ตรงคำสำคัญมาอยู่ในฟีดเพื่อให้คุณอ่านต่อ ข้อมูลด้านบนเป็นตัวอย่างเท่านั้น</p></div></div>;
  return <div className={styles.demoBody}><p className={styles.demoIntro}>ตัวอย่างขั้นตอนของแพ็กเกจโปร การส่งจริงต้องเปิดระบบและยินยอมตามกฎเพิ่มเติม</p><div className={styles.commentFlow}><div><span>1</span><strong>เลือกโพสต์ที่เข้าเงื่อนไข</strong><small>ตรวจจากโพสต์ที่เก็บไว้</small></div><div><span>2</span><strong>ตรวจร่างและกฎ</strong><small>กำหนดข้อความ โควตา และกลุ่มที่อนุญาต</small></div><div><span>3</span><strong>อนุญาตการส่งแยกต่างหาก</strong><small>ยังไม่ส่งอะไรจากหน้า Preview</small></div></div></div>;
}

function PreviewNav({ selected }: { selected: PreviewFeatureId }) {
  return <nav aria-label="เมนูตัวอย่าง" className={shellStyles.sidebarNav}>
    <div className={shellStyles.navGroups}>
      <section className={shellStyles.quickLinks}><Link href="/account/preview" aria-current={selected === "overview" ? "page" : undefined} className={`${shellStyles.navLink} ${selected === "overview" ? shellStyles.navLinkActive : ""}`}><House size={17} aria-hidden="true" /><span className={shellStyles.navLinkText}>หน้าหลัก</span></Link></section>
      <section className={shellStyles.navSection}><h2 className={shellStyles.sectionLabel}>จัดการข้อมูล · ตัวอย่าง</h2><div className={shellStyles.sectionLinks}>{PREVIEW_FEATURES.filter(item => item.id === "sources" || item.id === "keywords").map(item => { const Icon = featureIcons[item.id]; return <Link key={item.id} href={`/account/preview?feature=${item.id}`} aria-current={selected === item.id ? "page" : undefined} className={`${shellStyles.navLink} ${selected === item.id ? shellStyles.navLinkActive : ""}`}><Icon size={17} aria-hidden="true" /><span className={shellStyles.navLinkText}>{item.label}</span><LockKeyhole size={12} aria-hidden="true" /></Link>; })}</div></section>
      <section className={shellStyles.navSection}><h2 className={shellStyles.sectionLabel}>ลีด · ตัวอย่าง</h2><div className={shellStyles.sectionLinks}><Link href="/account/preview?feature=feed" aria-current={selected === "feed" ? "page" : undefined} className={`${shellStyles.navLink} ${selected === "feed" ? shellStyles.navLinkActive : ""}`}><Radio size={17} aria-hidden="true" /><span className={shellStyles.navLinkText}>ฟีดโพสต์</span><LockKeyhole size={12} aria-hidden="true" /></Link></div></section>
      <section className={shellStyles.navSection}><h2 className={shellStyles.sectionLabel}>อัตโนมัติ · ตัวอย่าง</h2><div className={shellStyles.sectionLinks}><Link href="/account/preview?feature=comments" aria-current={selected === "comments" ? "page" : undefined} className={`${shellStyles.navLink} ${selected === "comments" ? shellStyles.navLinkActive : ""}`}><MessageCircle size={17} aria-hidden="true" /><span className={shellStyles.navLinkText}>คอมเมนต์อัตโนมัติ</span><LockKeyhole size={12} aria-hidden="true" /></Link></div></section>
    </div>
  </nav>;
}

export default async function MemberPreviewPage({ searchParams }: { searchParams: Promise<{ feature?: string; welcome?: string }> }) {
  const session = await getMemberSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const selected = isPreviewFeatureId(params.feature) ? params.feature : "overview";
  const feature = PREVIEW_FEATURES.find(item => item.id === selected) ?? PREVIEW_FEATURES[0];
  const catalog = await getPlanCatalog();
  const supportedPlans = catalog.plans.filter(plan => planIncludesPreviewFeature(plan.id, selected));
  const name = session.displayName.trim() || session.email;
  const initial = [...name][0]?.toLocaleUpperCase("th-TH") || "ส";
  return <div className={styles.previewApp}>
    <aside className={shellStyles.sidebar}><div className={shellStyles.sidebarBrand}><BrandMark /><strong>MY-BOT</strong><span>Preview</span></div><PreviewNav selected={selected} /><div className={shellStyles.sidebarFooter}><Link href="/account" className={shellStyles.settingsShortcut}><UserRound size={18} aria-hidden="true" />บัญชีและแพ็กเกจ</Link></div></aside>
    <div className={styles.mainColumn}>
      <header className={shellStyles.header}><div className={styles.mobileBrand}><BrandMark size={22} /><strong>MY-BOT</strong><span>Preview</span></div><div className={styles.headerNotice}><Eye size={15} aria-hidden="true" />ข้อมูลตัวอย่าง</div><span className={styles.headerBell}><Bell size={19} aria-hidden="true" /></span><Link href="/account" className={styles.headerProfile}><span className={shellStyles.avatar}>{initial}</span><span><strong>{name}</strong><small>สมาชิก · Preview</small></span></Link></header>
      <nav className={styles.mobileNav} aria-label="เมนูตัวอย่างบนมือถือ">{PREVIEW_FEATURES.map(item => { const Icon = featureIcons[item.id]; return <Link key={item.id} href={item.id === "overview" ? "/account/preview" : `/account/preview?feature=${item.id}`} aria-current={selected === item.id ? "page" : undefined}><Icon size={16} aria-hidden="true" />{item.label}</Link>; })}</nav>
      <main className={styles.appMain}>
        <div className={styles.pageHeader}><div><h1><span className={styles.pageDot} />{selected === "overview" ? "ภาพรวมระบบ" : feature.label}</h1><p>{selected === "overview" ? "หน้าตาตัวอย่างของ MY-BOT · ไม่มีการตรวจสถานะจริงหรือใช้ข้อมูลจากบัญชีอื่น" : `${feature.description} · แสดงข้อมูลตัวอย่างเท่านั้น`}</p></div><div className={styles.toolbar}><PreviewPlanGate featureName={feature.label} actionLabel={actionLabels[selected]} plans={catalog.plans} supportedPlanIds={supportedPlans.map(plan => plan.id)} autoOpen={params.welcome === "1"} /></div></div>
        <div className={styles.readonlyBanner}><Eye size={19} aria-hidden="true" /><span><strong>โหมดดูตัวอย่าง</strong> ข้อมูลทุกช่องเป็นข้อมูลสมมติ ฟีเจอร์จริงยังล็อกไว้จนกว่าระบบสมาชิกและแพ็กเกจจะพร้อม</span><Link href="/account#available-plans-title">ดูแพ็กเกจ</Link></div>
        {selected === "overview" ? <OverviewSample /> : <FeatureSample featureId={selected} />}
        {selected !== "overview" ? <div className={styles.coverage}><div><BookOpen size={20} aria-hidden="true" /><div><h3>แพ็กเกจที่มีฟีเจอร์นี้</h3><p>การเลือกแพ็กเกจยังไม่เปิดสิทธิ์จริง จนกว่าระบบสมาชิกจะพร้อม</p></div></div><div className={styles.planTags}>{supportedPlans.map(plan => <span key={plan.id}>{plan.name}</span>)}</div></div> : null}
        <div className={styles.bottomBar}><ShieldCheck size={22} aria-hidden="true" /><div><strong>Preview นี้อ่านได้อย่างเดียว</strong><p>ยังไม่เชื่อมข้อมูลธุรกิจ ไม่ดึงโพสต์ ไม่ตั้งกฎ และไม่ส่งคอมเมนต์จากหน้านี้</p></div><Link href="/account"><ArrowLeft size={16} aria-hidden="true" />กลับไปบัญชี</Link></div>
      </main>
    </div>
  </div>;
}
