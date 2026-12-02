import Link from "next/link";
import { CalendarDays, CreditCard, Crown, Eye, Info, Layers3, Rocket, UserRound } from "lucide-react";
import { redirect } from "next/navigation";
import { getMemberSession } from "@/lib/identity/member-session";
import { getPlanCatalog } from "@/lib/membership/catalog-store";
import { priceLabel } from "@/lib/membership/catalog";
import { AccountFrame } from "./account-frame";
import { PlanFeatures } from "./plan-features";
import { AccountLogout } from "./sign-out";
import styles from "./account.module.css";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const session = await getMemberSession();
  if (!session) redirect("/login");
  const catalog = await getPlanCatalog();
  const name = session.displayName.trim() || session.email;
  const initial = [...name][0]?.toLocaleUpperCase("th-TH") || "ส";
  return <AccountFrame displayName={name}>
    <div className={styles.titleRow}>
      <span className={styles.titleIcon}><UserRound size={29} aria-hidden="true" /></span>
      <div><h1 className={styles.pageTitle}>บัญชีของคุณ</h1><p className={styles.subtitle}>ข้อมูลบัญชีและการใช้งานแพ็กเกจสมาชิกของคุณ</p></div>
    </div>

    <section className={styles.profileCard} aria-label="ข้อมูลบัญชี">
      <span className={styles.avatar} aria-hidden="true">{initial}</span>
      <div className={styles.profileIdentity}><strong>{name}</strong><span>{session.email}</span></div>
      <div className={styles.profileMeta}><small>บทบาท</small><strong>{session.roleName}</strong></div>
      <div className={styles.profileMeta}><small>สถานะบัญชี</small><strong className={`${styles.status} ${session.status === "active" ? styles.statusActive : styles.statusPending}`}>{session.status === "active" ? "อนุมัติแล้ว" : "รอการอนุมัติ"}</strong></div>
      <AccountLogout />
    </section>

    <section className={styles.section} aria-labelledby="account-summary-title">
      <div className={styles.sectionHeading}><Layers3 className={styles.sectionGlyph} size={30} aria-hidden="true" /><div><h2 id="account-summary-title">ภาพรวมแพ็กเกจ</h2><p>สถานะการสมัครและการชำระเงินของบัญชีนี้</p></div></div>
      <div className={styles.stats}>
        <div className={styles.statCard}><span className={styles.statIcon}><Crown size={27} aria-hidden="true" /></span><div><small>แพ็กเกจปัจจุบัน</small><strong>ยังไม่มีแพ็กเกจ</strong></div></div>
        <div className={styles.statCard}><span className={styles.statIcon}><CreditCard size={27} aria-hidden="true" /></span><div><small>สถานะการชำระเงิน</small><strong>ยังไม่เปิดรับชำระ</strong></div></div>
        <div className={styles.statCard}><span className={styles.statIcon}><CalendarDays size={27} aria-hidden="true" /></span><div><small>ระยะเวลาที่เหลือ</small><strong className={styles.statAccent}>ยังไม่เริ่มรอบ</strong></div></div>
      </div>
    </section>

    <aside className={styles.previewInvite} aria-label="ดูตัวอย่างระบบ"><Eye size={28} aria-hidden="true" /><div><strong>ดูตัวอย่างระบบก่อนเลือกแพ็กเกจ</strong><p>สำรวจหน้าฟีด แหล่งข้อมูล คำสำคัญ และคอมเมนต์อัตโนมัติด้วยข้อมูลสมมติ ทุกฟีเจอร์ล็อกการใช้งานจริง</p></div><Link href="/account/preview?welcome=1">เปิด Preview</Link></aside>

    <section className={styles.section} aria-labelledby="available-plans-title">
      <div className={styles.sectionHeading}><Rocket className={styles.sectionGlyph} size={30} aria-hidden="true" /><div><h2 id="available-plans-title">แพ็กเกจสำหรับการใช้งาน</h2><p>เลือกดูรายละเอียดแพ็กเกจที่เหมาะกับคุณ ยังไม่เปิดสมัครหรือรับชำระเงิน</p></div></div>
      <div className={styles.planGrid}>
        {catalog.plans.map(plan => <article key={plan.id} className={`${styles.planCard} ${plan.id === "pro" ? styles.planFeatured : ""}`}>
          <div className={styles.planTop}><h3 className={styles.planTitle}>{plan.name}</h3>{plan.id === "pro" ? <span className={styles.recommend}>แนะนำ</span> : null}</div>
          <p className={styles.planDescription}>{plan.description}</p>
          <div className={styles.price}><strong>{priceLabel(plan.priceSatang)}</strong><span>/ {plan.durationDays} วัน</span></div>
          <PlanFeatures plan={plan} />
          <Link className={styles.planLink} href={`/account/billing?plan=${plan.id}`}>{plan.id === "pro" ? "ดูแพ็กเกจโปร" : "ดูรายละเอียดแพ็กเกจ"}</Link>
        </article>)}
      </div>
    </section>

    <aside className={styles.noteCard} aria-label="หมายเหตุการใช้งาน"><Info size={24} aria-hidden="true" /><div><strong>หมายเหตุการใช้งาน</strong><p>แพ็กเกจและราคาเป็นข้อมูลเตรียมเปิดบริการ พื้นที่ส่วนตัวของสมาชิกยังอยู่ระหว่างแยกข้อมูลและตรวจสิทธิ์ จึงยังไม่เริ่มรอบการใช้งานหรือเปิดรับชำระเงิน</p></div></aside>
  </AccountFrame>;
}
