import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CircleCheck, CreditCard, Crown, FileText, Info, Layers3, LockKeyhole, Send, ShieldCheck, Zap } from "lucide-react";
import { getMemberSession } from "@/lib/identity/member-session";
import { getPlanCatalog } from "@/lib/membership/catalog-store";
import { priceLabel } from "@/lib/membership/catalog";
import { checkoutPreview, isPlanId } from "@/lib/membership/checkout";
import { AccountFrame } from "../account-frame";
import { PlanFeatures } from "../plan-features";
import styles from "../account.module.css";

export const dynamic = "force-dynamic";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const session = await getMemberSession();
  if (!session) redirect("/login");
  const catalog = await getPlanCatalog();
  const requested = (await searchParams).plan ?? "starter";
  const selected = isPlanId(requested) ? requested : "starter";
  const quote = checkoutPreview(catalog, selected);
  return <AccountFrame displayName={session.displayName.trim() || session.email} section="billing">
    <Link href="/account" className={styles.backLink}><ArrowLeft size={18} aria-hidden="true" />กลับไปบัญชีของคุณ</Link>
    <div className={styles.billingGrid}>
      <div className={styles.billingMain}>
        <div className={`${styles.titleRow} ${styles.billingTitle}`}><span className={styles.titleIcon}><CreditCard size={29} aria-hidden="true" /></span><div><h1 className={styles.pageTitle}>ตรวจสอบแพ็กเกจ</h1><p className={styles.subtitle}>เลือกแพ็กเกจและตรวจสอบรายละเอียดก่อนเปิดรับชำระเงิน</p></div></div>
        <section className={styles.selectionCard} aria-labelledby="choose-plan-title">
          <h2 id="choose-plan-title"><Layers3 size={26} aria-hidden="true" />แพ็กเกจที่ต้องการ</h2>
          <div className={styles.optionGrid}>{catalog.plans.map(plan => <Link key={plan.id} href={`/account/billing?plan=${plan.id}`} aria-current={plan.id === selected ? "true" : undefined} className={`${styles.option} ${plan.id === selected ? styles.optionSelected : ""}`}>
            {plan.id === "trial" ? <Send className={styles.optionIcon} size={23} aria-hidden="true" /> : plan.id === "starter" ? <Zap className={styles.optionIcon} size={23} aria-hidden="true" /> : <Crown className={styles.optionIcon} size={23} aria-hidden="true" />}
            {plan.id === selected ? <span className={styles.optionCheck}><CircleCheck size={16} aria-hidden="true" /></span> : null}
            <span className={styles.optionName}>{plan.name}</span><span className={styles.optionPrice}>{priceLabel(plan.priceSatang)}</span><span className={styles.optionDays}>{plan.durationDays} วัน</span>
          </Link>)}</div>
          <div className={styles.included}><h3>สิ่งที่รวมในแพ็กเกจ {quote.plan.name}</h3><PlanFeatures plan={quote.plan} detailed /></div>
          <div className={styles.paymentInfo}><Info size={23} aria-hidden="true" /><div><strong>อยู่ระหว่างเตรียมระบบชำระเงิน</strong><p>หน้านี้ใช้ตรวจสอบราคาและรายละเอียดแพ็กเกจเท่านั้น ยังไม่มีการสร้างรายการชำระหรือเริ่มใช้งานแพ็กเกจ</p></div></div>
        </section>
      </div>
      <aside className={styles.summaryCard} aria-label="สรุปยอด">
        <h2><FileText size={26} aria-hidden="true" />สรุปยอด</h2>
        <dl><div><dt>แพ็กเกจ</dt><dd>{quote.plan.name}</dd></div><div><dt>ระยะเวลา</dt><dd>{quote.periodDays} วัน</dd></div><div className={styles.summaryTotal}><dt>ราคาตามแพ็กเกจ</dt><dd>{priceLabel(quote.amountSatang)}</dd></div></dl>
        <div className={styles.paymentBox}><LockKeyhole size={22} aria-hidden="true" /><div><strong>ยังไม่เปิดรับชำระเงินจริง</strong><p>ขณะนี้ยังไม่มี QR หรือช่องทางชำระเงิน การเลือกแพ็กเกจไม่เปิดสิทธิ์การใช้งาน</p></div></div>
        <button type="button" disabled className={styles.disabledPay} aria-describedby="payment-unavailable">{quote.amountSatang === 0 ? "ยังไม่เปิดทดลองใช้" : "ยังไม่เปิดชำระเงิน"}</button>
        <p id="payment-unavailable" className={styles.paymentFoot}>เมื่อระบบสมาชิกและการชำระเงินพร้อมใช้งาน จึงจะเริ่มสมัครแพ็กเกจได้ ราคาและเงื่อนไขอาจเปลี่ยนก่อนเปิดจริง</p>
        <div className={styles.safeFoot}><ShieldCheck size={18} aria-hidden="true" />ไม่มีการตัดเงินหรือเริ่มรอบอัตโนมัติ</div>
      </aside>
    </div>
  </AccountFrame>;
}
