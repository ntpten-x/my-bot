import { Check } from "lucide-react";
import type { Plan } from "@/lib/membership/catalog";
import styles from "./account.module.css";

export function PlanFeatures({ plan, detailed = false }: { plan: Plan; detailed?: boolean }) {
  const features = [
    `ดึงฟีดจาก ${plan.limits.sources.toLocaleString("th-TH")} แหล่งข้อมูล`,
    `คำสำคัญ ${plan.limits.keywords.toLocaleString("th-TH")} คำ`,
    `โพสต์สูงสุด ${plan.limits.postsPerMonth.toLocaleString("th-TH")} รายการต่อรอบ`,
    `ประวัติย้อนหลัง ${plan.limits.historyDays.toLocaleString("th-TH")} วัน`,
    ...(plan.features.autoComments ? [`คอมเมนต์อัตโนมัติสูงสุด ${plan.limits.commentsPerMonth.toLocaleString("th-TH")} ครั้งต่อรอบ เมื่อเปิดใช้และยินยอมตามกฎ`] : []),
    ...(detailed && plan.features.autoComments ? [`ข้อความสำเร็จรูป ${plan.limits.templates.toLocaleString("th-TH")} ชุด และกฎ ${plan.limits.rules.toLocaleString("th-TH")} ข้อ`] : []),
  ];
  return <ul className={styles.featureList}>{features.map(feature => <li key={feature}><Check size={15} strokeWidth={2.5} aria-hidden="true" /><span>{feature}</span></li>)}</ul>;
}
