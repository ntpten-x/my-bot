"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, Check, Crown, FlaskConical, Info, LockKeyhole, ShoppingBag, X, Zap } from "lucide-react";
import type { Plan, PlanId } from "@/lib/membership/catalog";
import { priceLabel } from "@/lib/membership/catalog";
import styles from "./home.module.css";

export function MemberPlanGate({ featureName, actionLabel, plans, supportedPlanIds, autoOpen = false }: {
  featureName: string;
  actionLabel: string;
  plans: Plan[];
  supportedPlanIds: PlanId[];
  autoOpen?: boolean;
}) {
  const [open, setDialogOpen] = useState(autoOpen);
  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>("pro");

  useEffect(() => {
    if (autoOpen) setDialogOpen(true);
  }, [autoOpen, featureName]);

  function highlights(plan: Plan) {
    return [
      plan.id === "trial" ? "ทดลองดูระบบดึงฟีด" : "ใช้งานระบบดึงฟีด",
      `แหล่งข้อมูล ${plan.limits.sources.toLocaleString("th-TH")} แห่ง`,
      `คำสำคัญ ${plan.limits.keywords.toLocaleString("th-TH")} คำ`,
      `โพสต์สูงสุด ${plan.limits.postsPerMonth.toLocaleString("th-TH")} รายการต่อรอบ`,
      ...(plan.features.autoComments ? [`คอมเมนต์อัตโนมัติสูงสุด ${plan.limits.commentsPerMonth.toLocaleString("th-TH")} ครั้งต่อรอบ`] : []),
    ];
  }

  return <>
    <button className={styles.useFeature} type="button" onClick={() => setDialogOpen(true)}><LockKeyhole size={17} aria-hidden="true" />{actionLabel}</button>
    <Dialog.Root open={open} onOpenChange={setDialogOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.modalOverlay} />
        <Dialog.Content className={styles.modalContent}>
          <Dialog.Close className={styles.modalClose} aria-label="ปิดหน้าต่างแพ็กเกจ"><X size={20} aria-hidden="true" /></Dialog.Close>
          <div className={styles.modalHeader}>
            <div className={styles.modalIcon}><ShoppingBag size={28} aria-hidden="true" /></div>
            <div><Dialog.Title className={styles.modalTitle}>เลือกแพ็กเกจสำหรับใช้งาน</Dialog.Title><Dialog.Description className={styles.modalDescription}>ฟีเจอร์ <strong>{featureName}</strong> ยังล็อกสำหรับบัญชีของคุณ เลือกดูแพ็กเกจที่รองรับได้ ระบบยังไม่เปิดรับสมัครหรือชำระเงิน</Dialog.Description></div>
          </div>
          <div className={styles.modalPlans}>{plans.map(plan => {
            const selected = selectedPlanId === plan.id;
            const Icon = plan.id === "trial" ? FlaskConical : plan.id === "starter" ? Zap : Crown;
            return <article key={plan.id} className={`${styles.modalPlan} ${selected ? styles.modalPlanSelected : ""}`}>
              <button type="button" className={styles.modalPlanSelect} aria-pressed={selected} aria-label={`เลือกดูแพ็กเกจ${plan.name}`} onClick={() => setSelectedPlanId(plan.id)}>
                <span className={styles.modalPlanIcon}><Icon size={23} aria-hidden="true" /></span><strong>{plan.name}</strong>{selected ? <span className={styles.modalSelectedBadge}><Check size={14} aria-hidden="true" />กำลังดู</span> : null}
              </button>
              <div className={styles.modalPlanPrice}><strong>{priceLabel(plan.priceSatang)}</strong><span>/ {plan.durationDays} วัน</span></div>
              <ul className={styles.modalHighlights}>{highlights(plan).map(item => <li key={item}><Check size={16} aria-hidden="true" />{item}</li>)}</ul>
              <p className={styles.modalSupport}>{supportedPlanIds.includes(plan.id) ? "รวมฟีเจอร์ที่คุณกำลังดู" : "ไม่รวมฟีเจอร์ที่คุณกำลังดู"}</p>
              <Link className={styles.modalPlanLink} href={`/account/billing?plan=${plan.id}`} onClick={() => setDialogOpen(false)}>ดูรายละเอียด <ArrowRight size={16} aria-hidden="true" /></Link>
            </article>;
          })}</div>
          <div className={styles.modalNotice}><Info size={21} aria-hidden="true" /><p><strong>หมายเหตุ:</strong> การเลือกแพ็กเกจตอนนี้ยังไม่ใช่การสมัคร ไม่เปิดสิทธิ์ และไม่มีการสร้างรายการชำระเงิน</p></div>
          <div className={styles.modalFooter}><Link className={styles.modalLater} href="/account" onClick={() => setDialogOpen(false)}>ไปหน้าบัญชี</Link><Dialog.Close className={styles.modalDismiss}>กลับไปหน้าระบบ <ArrowRight size={17} aria-hidden="true" /></Dialog.Close></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
