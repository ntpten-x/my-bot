"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Check, Clock3, Database, FileText, FlaskConical,
  History, Info, KeyRound, Layers3, MessageCircle, RotateCcw,
  Save, Send, ShieldCheck, Sparkles, Zap, type LucideIcon,
} from "lucide-react";
import { api } from "@/components/api";
import { type Plan, type PlanCatalog, priceLabel } from "@/lib/membership/catalog";
import styles from "./plan-editor.module.css";

const limitFields: { key: keyof Plan["limits"]; label: string; icon: LucideIcon; max: number; proOnly?: boolean }[] = [
  { key: "sources", label: "แหล่งข้อมูล", icon: Database, max: 100 },
  { key: "keywords", label: "คำสำคัญ", icon: KeyRound, max: 1000 },
  { key: "postsPerMonth", label: "โพสต์ต่อรอบ", icon: FileText, max: 100000 },
  { key: "historyDays", label: "ย้อนหลัง (วัน)", icon: History, max: 365 },
  { key: "commentsPerMonth", label: "คอมเมนต์ต่อรอบ", icon: MessageCircle, max: 10000, proOnly: true },
  { key: "templates", label: "ข้อความสำเร็จรูป", icon: Send, max: 1000, proOnly: true },
  { key: "rules", label: "กฎคอมเมนต์อัตโนมัติ", icon: Zap, max: 1000, proOnly: true },
];

const planLabels = { trial: "ทดลอง", starter: "เริ่มต้น", pro: "โปร" } as const;

export function PlanEditor({ initialCatalog }: { initialCatalog: PlanCatalog }) {
  const [catalog, setCatalog] = useState(initialCatalog);
  const [savedCatalog, setSavedCatalog] = useState(initialCatalog);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const dirty = JSON.stringify(catalog.plans) !== JSON.stringify(savedCatalog.plans);
  const trial = catalog.plans.find(plan => plan.id === "trial");

  function updatePlan(id: Plan["id"], change: (plan: Plan) => Plan) {
    setCatalog(current => ({ ...current, plans: current.plans.map(plan => plan.id === id ? change(plan) : plan) }));
    setNotice("");
    setError("");
  }

  function reset() {
    setCatalog(savedCatalog);
    setNotice("");
    setError("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !dirty) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = await api<PlanCatalog>("/api/admin/plans", { method: "PUT", body: JSON.stringify(catalog) });
      setCatalog(next);
      setSavedCatalog(next);
      setNotice("บันทึกการเปลี่ยนแปลงฉบับร่างแล้ว");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally {
      setBusy(false);
    }
  }

  return <div className={styles.page}>
    <header className={styles.header}>
      <div className={styles.heading}>
        <span className={styles.headingIcon} aria-hidden="true"><Layers3 size={24} strokeWidth={1.8} /></span>
        <div>
          <h1>แพ็กเกจสมาชิก</h1>
          <p>จัดราคา ระยะเวลา และขอบเขตการใช้งานของแต่ละแพ็กเกจ</p>
        </div>
      </div>
      <span className={styles.draftPill}><FlaskConical size={16} aria-hidden="true" /> ฉบับร่าง</span>
    </header>

    <div className={styles.notice} role="note">
      <Info size={18} aria-hidden="true" />
      <p><strong>ฉบับร่างสำหรับวางแผน</strong> ราคาและโควตาในหน้านี้ยังไม่เปิดขาย ไม่เก็บเงิน และไม่ปลดล็อกสิทธิ์ให้สมาชิก <Link className={styles.roleLink} href="/admin/roles">ตรวจสิทธิ์ตามบทบาท</Link></p>
    </div>

    <section className={styles.metrics} aria-label="ภาพรวมแพ็กเกจ">
      <div className={styles.metric}><span className={styles.metricIcon}><Layers3 size={22} aria-hidden="true" /></span><div><span>แพ็กเกจทั้งหมด</span><strong>{catalog.plans.length} แพ็กเกจ</strong></div></div>
      <div className={styles.metric}><span className={`${styles.metricIcon} ${styles.metricIconGreen}`}><Check size={22} aria-hidden="true" /></span><div><span>แพ็กเกจที่กำหนดราคา</span><strong>{catalog.plans.filter(plan => plan.priceSatang > 0).length} แพ็กเกจ</strong></div></div>
      <div className={styles.metric}><span className={`${styles.metricIcon} ${styles.metricIconPurple}`}><FlaskConical size={22} aria-hidden="true" /></span><div><span>ช่วงทดลองใช้</span><strong>{trial?.durationDays ?? 0} วัน</strong></div></div>
      <div className={styles.metric}><span className={`${styles.metricIcon} ${styles.metricIconBlue}`}><ShieldCheck size={22} aria-hidden="true" /></span><div><span>สถานะการเปิดขาย</span><strong>ยังไม่เปิดขาย</strong></div></div>
    </section>

    <form aria-busy={busy} onSubmit={event => void save(event)}>
      <fieldset className={styles.editorFields} disabled={busy}>
      <div className={styles.plans}>
        {catalog.plans.map(plan => {
          const isPro = plan.id === "pro";
          return <section key={plan.id} className={`${styles.plan} ${isPro ? styles.planFeatured : ""}`} aria-labelledby={`${plan.id}-heading`}>
            <div className={styles.planTop}>
              <div className={styles.planBadges}>
                <span className={`${styles.planBadge} ${styles[`planBadge_${plan.id}`]}`}>{planLabels[plan.id]}</span>
                {isPro ? <span className={styles.featuredBadge}><Sparkles size={12} aria-hidden="true" /> ฟีเจอร์ครบ</span> : null}
              </div>
              <h2 id={`${plan.id}-heading`}>{plan.name || planLabels[plan.id]}</h2>
              <p>{plan.description || "เพิ่มคำอธิบายแพ็กเกจ"}</p>
              <div className={styles.pricePreview}><strong>{priceLabel(plan.priceSatang)}</strong><span>/{plan.durationDays} วัน</span></div>
            </div>

            <div className={styles.fields}>
              <label className={styles.field} htmlFor={`${plan.id}-name`}><span>ชื่อแพ็กเกจ <b>*</b></span><input id={`${plan.id}-name`} required maxLength={40} value={plan.name} onChange={event => updatePlan(plan.id, current => ({ ...current, name: event.target.value }))} /></label>
              <label className={styles.field} htmlFor={`${plan.id}-description`}><span>คำอธิบาย</span><textarea id={`${plan.id}-description`} rows={2} maxLength={180} value={plan.description} onChange={event => updatePlan(plan.id, current => ({ ...current, description: event.target.value }))} /></label>
              <div className={styles.twoColumns}>
                <label className={styles.field} htmlFor={`${plan.id}-price`}><span>ราคา (บาท)</span><input id={`${plan.id}-price`} type="number" min={0} max={20000} step={1} disabled={plan.id === "trial"} value={plan.priceSatang / 100} onChange={event => updatePlan(plan.id, current => ({ ...current, priceSatang: Number(event.target.value) * 100 }))} /></label>
                {plan.id === "trial" ? <label className={styles.field} htmlFor="trial-days"><span>ระยะทดลอง (วัน)</span><div className={styles.inputWithIcon}><Clock3 size={16} aria-hidden="true" /><input id="trial-days" type="number" min={1} max={30} value={plan.durationDays} onChange={event => updatePlan(plan.id, current => ({ ...current, durationDays: Number(event.target.value) }))} /></div></label>
                  : <div className={styles.field}><span>รอบบิล</span><div className={styles.readOnlyValue}><Clock3 size={16} aria-hidden="true" /> รายเดือน (30 วัน)</div></div>}
              </div>
            </div>

            <fieldset className={styles.limits}>
              <legend><Layers3 size={15} aria-hidden="true" /> ขีดจำกัดการใช้งาน</legend>
              <div className={styles.limitGrid}>
                {limitFields.map(({ key, label, icon: Icon, max, proOnly }) => {
                  const disabled = !isPro && proOnly;
                  return <label className={`${styles.limitField} ${disabled ? styles.limitDisabled : ""}`} key={key} htmlFor={`${plan.id}-${key}`}>
                    <Icon size={15} aria-hidden="true" /><span>{label}</span>
                    <input id={`${plan.id}-${key}`} type="number" min={isPro && proOnly ? 1 : 0} max={max} step={1} disabled={disabled} value={plan.limits[key]} onChange={event => updatePlan(plan.id, current => ({ ...current, limits: { ...current.limits, [key]: Number(event.target.value) } }))} />
                  </label>;
                })}
              </div>
            </fieldset>

            <div className={styles.features}>
              <h3><Sparkles size={15} aria-hidden="true" /> ความสามารถในแพ็กเกจ</h3>
              <p><Check size={16} aria-hidden="true" /> ดึงฟีดและดูโพสต์</p>
              {isPro ? <p><Check size={16} aria-hidden="true" /> คอมเมนต์อัตโนมัติเมื่อเปิดใช้และยินยอมตามกฎ</p>
                : <p className={styles.unavailable}>คอมเมนต์อัตโนมัติไม่รวมในแพ็กเกจนี้</p>}
            </div>
          </section>;
        })}
      </div>
      </fieldset>

      <div className={styles.actionBar}>
        <p><Info size={16} aria-hidden="true" /> {dirty ? "มีการแก้ไขที่ยังไม่ได้บันทึก" : "แก้ไขแพ็กเกจแล้วกดบันทึกเพื่อเก็บฉบับร่าง"}</p>
        <div className={styles.actions}>
          <button className={styles.resetButton} type="button" onClick={reset} disabled={!dirty || busy}><RotateCcw size={16} aria-hidden="true" /> ยกเลิก</button>
          <button className={styles.saveButton} type="submit" disabled={!dirty || busy}><Save size={16} aria-hidden="true" /> {busy ? "กำลังบันทึก…" : "บันทึกการเปลี่ยนแปลง"}</button>
        </div>
      </div>
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
      {notice ? <p role="status" className={styles.success}>{notice}</p> : null}
    </form>
  </div>;
}
