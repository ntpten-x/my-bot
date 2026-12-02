"use client";

import { useState } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, Check, LockKeyhole, X } from "lucide-react";
import type { Plan, PlanId } from "@/lib/membership/catalog";
import { priceLabel } from "@/lib/membership/catalog";
import styles from "./preview.module.css";

export function PreviewPlanGate({ featureName, actionLabel, plans, supportedPlanIds, autoOpen = false }: {
  featureName: string;
  actionLabel: string;
  plans: Plan[];
  supportedPlanIds: PlanId[];
  autoOpen?: boolean;
}) {
  const [open, setDialogOpen] = useState(autoOpen);

  return <>
    <button className={styles.useFeature} type="button" onClick={() => setDialogOpen(true)}><LockKeyhole size={17} aria-hidden="true" />{actionLabel}</button>
    <Dialog.Root open={open} onOpenChange={setDialogOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.modalOverlay} />
        <Dialog.Content className={styles.modalContent}>
          <Dialog.Close className={styles.modalClose} aria-label="ปิดหน้าต่างแพ็กเกจ"><X size={20} aria-hidden="true" /></Dialog.Close>
          <div className={styles.modalIcon}><LockKeyhole size={24} aria-hidden="true" /></div>
          <Dialog.Title className={styles.modalTitle}>เลือกแพ็กเกจสำหรับใช้งาน</Dialog.Title>
          <Dialog.Description className={styles.modalDescription}>ตอนนี้คุณกำลังดู <strong>{featureName}</strong> ในโหมดตัวอย่าง การใช้งานจริงยังล็อกไว้ และระบบยังไม่เปิดรับสมัครแพ็กเกจ</Dialog.Description>
          <div className={styles.modalPlans}>{plans.map(plan => <div key={plan.id} className={`${styles.modalPlan} ${supportedPlanIds.includes(plan.id) ? styles.modalPlanSupported : ""}`}>
            <div className={styles.modalPlanHead}><strong>{plan.name}</strong><span>{priceLabel(plan.priceSatang)} / {plan.durationDays} วัน</span></div>
            <p>{supportedPlanIds.includes(plan.id) ? <><Check size={15} aria-hidden="true" />รวมฟีเจอร์นี้เมื่อระบบเปิดใช้งาน</> : <><LockKeyhole size={15} aria-hidden="true" />ไม่รวมฟีเจอร์นี้</>}</p>
            <Link href={`/account/billing?plan=${plan.id}`} onClick={() => setDialogOpen(false)}>ดูรายละเอียด <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>)}</div>
          <div className={styles.modalFooter}><span>การเลือกแพ็กเกจตอนนี้ยังไม่เปิดสิทธิ์หรือสร้างรายการชำระเงิน</span><Dialog.Close className={styles.modalDismiss}>ดูตัวอย่างต่อ</Dialog.Close></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
