import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, BookOpen, Database, Eye, Hash, LayoutDashboard, LockKeyhole, MessageCircle, Radio, ShieldCheck, Sparkles } from "lucide-react";
import { getMemberSession } from "@/lib/identity/member-session";
import { getPlanCatalog } from "@/lib/membership/catalog-store";
import { isPreviewFeatureId, planIncludesPreviewFeature, PREVIEW_FEATURES, type PreviewFeatureId } from "@/lib/membership/preview";
import { AccountFrame } from "../account-frame";
import { PreviewPlanGate } from "./plan-gate";
import styles from "./preview.module.css";

export const dynamic = "force-dynamic";

const featureIcons = { overview: LayoutDashboard, feed: Radio, sources: Database, keywords: Hash, comments: MessageCircle };
const actionLabels = { overview: "เริ่มใช้งานระบบ", feed: "เปิดฟีดจริง", sources: "เพิ่มแหล่งข้อมูล", keywords: "จัดการคำสำคัญ", comments: "ตั้งกฎคอมเมนต์" };
const samplePosts = [
  { type: "ผู้ซื้อ", text: "ตัวอย่าง: มองหาร้านทำป้ายหน้าร้านในกรุงเทพฯ ขอคำแนะนำและช่วงราคา", source: "กลุ่มตัวอย่าง A", time: "10 นาทีที่แล้ว" },
  { type: "ผู้ขาย", text: "ตัวอย่าง: รับออกแบบโลโก้และสื่อสำหรับร้านขนาดเล็ก", source: "กลุ่มตัวอย่าง B", time: "28 นาทีที่แล้ว" },
  { type: "โฆษณา", text: "ตัวอย่าง: โปรโมชั่นอุปกรณ์สำนักงานประจำเดือน", source: "กลุ่มตัวอย่าง A", time: "1 ชั่วโมงที่แล้ว" },
] as const;

function PreviewBody({ featureId }: { featureId: PreviewFeatureId }) {
  if (featureId === "overview") return <div className={styles.demoBody}>
    <div className={styles.metricGrid}><div><small>โพสต์ที่พบ</small><strong>12</strong><span>ตัวเลขตัวอย่าง</span></div><div><small>โพสต์น่าสนใจ</small><strong>4</strong><span>ตัวเลขตัวอย่าง</span></div><div><small>แหล่งข้อมูล</small><strong>2</strong><span>ตัวเลขตัวอย่าง</span></div></div>
    <div className={styles.demoSection}><h3>โพสต์ตัวอย่างล่าสุด</h3><SamplePosts compact /></div>
  </div>;
  if (featureId === "feed") return <div className={styles.demoBody}><p className={styles.demoIntro}>ตัวอย่างการจัดประเภทโพสต์ที่ระบบดึงมาเพื่อให้คุณอ่านและคัดกรอง</p><SamplePosts /></div>;
  if (featureId === "sources") return <div className={styles.demoBody}><p className={styles.demoIntro}>ตัวอย่างรายการแหล่งข้อมูลที่สมาชิกจะกำหนดได้ตามโควตาแพ็กเกจ</p><div className={styles.sourceList}><div><Database size={20} aria-hidden="true" /><span><strong>กลุ่มตัวอย่าง A</strong><small>กลุ่ม Facebook · ข้อมูลสมมติ</small></span><em>ตัวอย่าง</em></div><div><Database size={20} aria-hidden="true" /><span><strong>กลุ่มตัวอย่าง B</strong><small>กลุ่ม Facebook · ข้อมูลสมมติ</small></span><em>ตัวอย่าง</em></div></div></div>;
  if (featureId === "keywords") return <div className={styles.demoBody}><p className={styles.demoIntro}>ตัวอย่างคำที่ใช้จัดกลุ่มโพสต์ ฟีเจอร์นี้อยู่ในแพ็กเกจดึงฟีด</p><div className={styles.keywordList}>{["หาร้าน", "ขอราคา", "แนะนำร้าน", "รับทำ"].map(word => <span key={word}># {word}</span>)}</div><div className={styles.demoSection}><h3>ผลลัพธ์ที่คาดหวัง</h3><p>ระบบช่วยนำโพสต์ที่ตรงคำสำคัญมาอยู่ในฟีดเพื่อให้คุณอ่านต่อ ข้อมูลด้านบนเป็นตัวอย่างเท่านั้น</p></div></div>;
  return <div className={styles.demoBody}><p className={styles.demoIntro}>ตัวอย่างขั้นตอนของแพ็กเกจโปร การส่งจริงต้องเปิดระบบและยินยอมตามกฎเพิ่มเติม</p><div className={styles.commentFlow}><div><span>1</span><strong>เลือกโพสต์ที่เข้าเงื่อนไข</strong><small>ตรวจจากโพสต์ที่เก็บไว้</small></div><div><span>2</span><strong>ตรวจร่างและกฎ</strong><small>กำหนดข้อความ โควตา และกลุ่มที่อนุญาต</small></div><div><span>3</span><strong>อนุญาตการส่งแยกต่างหาก</strong><small>ยังไม่ส่งอะไรจากหน้า Preview</small></div></div></div>;
}

function SamplePosts({ compact = false }: { compact?: boolean }) {
  return <div className={styles.postList}>{samplePosts.slice(0, compact ? 2 : 3).map(post => <article key={post.text} className={styles.post}><div><span className={styles.postType}>{post.type}</span><small>{post.source} · {post.time}</small></div><p>{post.text}</p></article>)}</div>;
}

export default async function MemberPreviewPage({ searchParams }: { searchParams: Promise<{ feature?: string; welcome?: string }> }) {
  const session = await getMemberSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const requested = params.feature;
  const selected = isPreviewFeatureId(requested) ? requested : "overview";
  const feature = PREVIEW_FEATURES.find(item => item.id === selected) ?? PREVIEW_FEATURES[0];
  const catalog = await getPlanCatalog();
  const supportedPlans = catalog.plans.filter(plan => planIncludesPreviewFeature(plan.id, selected));
  return <AccountFrame displayName={session.displayName.trim() || session.email} wide>
    <Link className={styles.backLink} href="/account"><ArrowLeft size={17} aria-hidden="true" />กลับไปบัญชีของคุณ</Link>
    <div className={styles.head}><div><span className={styles.eyebrow}><Eye size={16} aria-hidden="true" />โหมด Preview</span><h1>สำรวจฟีเจอร์ MY-BOT</h1><p>ดูตัวอย่างการใช้งานก่อนเลือกแพ็กเกจ ข้อมูลทุกชิ้นในหน้านี้เป็นข้อมูลสมมติ</p></div><span className={styles.lockBadge}><LockKeyhole size={16} aria-hidden="true" />ล็อกการใช้งานจริง</span></div>
    <div className={styles.previewShell}>
      <aside className={styles.sidebar}><div className={styles.sidebarTitle}><Sparkles size={21} aria-hidden="true" /><span>ตัวอย่างระบบ</span></div><nav aria-label="ฟีเจอร์ตัวอย่าง">{PREVIEW_FEATURES.map(item => { const Icon = featureIcons[item.id]; return <Link key={item.id} href={`/account/preview?feature=${item.id}`} aria-current={item.id === selected ? "page" : undefined} className={`${styles.navLink} ${item.id === selected ? styles.navActive : ""}`}><Icon size={18} aria-hidden="true" /><span>{item.label}</span>{item.id === "comments" ? <small>โปร</small> : null}</Link>; })}</nav><div className={styles.sidebarNote}><LockKeyhole size={16} aria-hidden="true" />เมนูนี้แสดงตัวอย่างเท่านั้น</div></aside>
      <div className={styles.workspace}>
        <div className={styles.workspaceBar}><span><Eye size={17} aria-hidden="true" />ข้อมูลตัวอย่าง ไม่มีข้อมูลบัญชีจริง</span><span>อ่านอย่างเดียว</span></div>
        <div className={styles.workspaceContent}>
          <div className={styles.featureHead}><div><h2>{feature.label}</h2><p>{feature.description}</p></div><span><LockKeyhole size={15} aria-hidden="true" />ยังล็อก</span></div>
          <PreviewBody featureId={selected} />
          <PreviewPlanGate featureName={feature.label} actionLabel={actionLabels[selected]} plans={catalog.plans} supportedPlanIds={supportedPlans.map(plan => plan.id)} autoOpen={params.welcome === "1"} />
          <div className={styles.coverage}><div><BookOpen size={20} aria-hidden="true" /><div><h3>แพ็กเกจที่มีฟีเจอร์นี้</h3><p>การเลือกแพ็กเกจยังไม่เปิดสิทธิ์จริง จนกว่าระบบสมาชิกจะพร้อม</p></div></div><div className={styles.planTags}>{supportedPlans.map(plan => <span key={plan.id}>{plan.name}</span>)}</div></div>
        </div>
      </div>
    </div>
    <div className={styles.bottomBar}><ShieldCheck size={22} aria-hidden="true" /><div><strong>Preview นี้อ่านได้อย่างเดียว</strong><p>ยังไม่เชื่อมข้อมูลธุรกิจ ไม่ดึงโพสต์ ไม่ตั้งกฎ และไม่ส่งคอมเมนต์จากหน้านี้</p></div><Link href="/account#available-plans-title">ดูแพ็กเกจ</Link></div>
  </AccountFrame>;
}
