"use client";

import { useState } from "react";
import { api } from "@/components/api";
import { Button, Card, Input, Label } from "@/components/ui";
import { type Plan, type PlanCatalog, priceLabel } from "@/lib/membership/catalog";

const limitFields: { key: keyof Plan["limits"]; label: string }[] = [
  { key: "sources", label: "แหล่งข้อมูล" },
  { key: "keywords", label: "คำสำคัญ" },
  { key: "postsPerMonth", label: "โพสต์ต่อรอบ" },
  { key: "aiRunsPerMonth", label: "ครั้งที่ใช้ AI ต่อรอบ" },
  { key: "historyDays", label: "ประวัติย้อนหลัง (วัน)" },
  { key: "templates", label: "ข้อความสำเร็จรูป" },
  { key: "rules", label: "กฎอัตโนมัติ" },
];
const featureFields: { key: keyof Plan["features"]; label: string }[] = [
  { key: "notifications", label: "การแจ้งเตือน" },
  { key: "assistedReplies", label: "คิวช่วยร่างคำตอบ" },
  { key: "export", label: "ส่งออกข้อมูล" },
];

export function PlanEditor({ initialCatalog }: { initialCatalog: PlanCatalog }) {
  const [catalog, setCatalog] = useState(initialCatalog);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  function updatePlan(id: Plan["id"], change: (plan: Plan) => Plan) {
    setCatalog(current => ({ ...current, plans: current.plans.map(plan => plan.id === id ? change(plan) : plan) }));
    setNotice("");
  }

  async function save() {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const next = await api<PlanCatalog>("/api/admin/plans", { method: "PUT", body: JSON.stringify(catalog) });
      setCatalog(next);
      setNotice("บันทึกราคาและขอบเขตแพ็กเกจฉบับร่างแล้ว");
    } catch (error) {
      setError(error instanceof Error ? error.message : "บันทึกไม่สำเร็จ");
    } finally { setBusy(false); }
  }

  return <div className="space-y-6">
    <header>
      <h1 className="text-2xl font-semibold">แพ็กเกจสมาชิก</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">กำหนดราคาและเพดานการใช้บริการราย 30 วัน ข้อมูลนี้เป็นฉบับร่างสำหรับตรวจข้อเสนอ ยังไม่เปิดซื้อ ต่ออายุ หรือปลดล็อกข้อมูลธุรกิจให้สมาชิก</p>
    </header>
    <Card className="p-4 text-sm leading-6">
      <strong>ก่อนเปิดขายจริง</strong>
      <p className="text-muted">ต้องแยกข้อมูลทุกบัญชีให้ครบ บังคับโควตาที่ API/Worker/อุปกรณ์ เชื่อมการชำระเงินและยืนยันจาก Server และกำหนดเงื่อนไขภาษี/คืนเงิน แพ็กเกจไม่ใช้แทนบทบาทหรือสิทธิ์ของผู้ใช้</p>
    </Card>
    <div className="grid gap-4 xl:grid-cols-3">
      {catalog.plans.map(plan => <Card key={plan.id} className="space-y-4 p-5">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-accent">{plan.id}</span>
          <h2 className="mt-1 text-xl font-semibold">{plan.name}</h2>
          <p className="mt-1 text-sm text-muted">{priceLabel(plan.priceSatang)} / {plan.durationDays} วัน</p>
        </div>
        <div className="space-y-1"><Label htmlFor={`${plan.id}-name`}>ชื่อแพ็กเกจ</Label><Input id={`${plan.id}-name`} maxLength={40} value={plan.name} onChange={event => updatePlan(plan.id, current => ({ ...current, name: event.target.value }))} /></div>
        <div className="space-y-1"><Label htmlFor={`${plan.id}-description`}>คำอธิบาย</Label><Input id={`${plan.id}-description`} maxLength={180} value={plan.description} onChange={event => updatePlan(plan.id, current => ({ ...current, description: event.target.value }))} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><Label htmlFor={`${plan.id}-price`}>ราคา (บาท)</Label><Input id={`${plan.id}-price`} type="number" min={0} max={20000} step={1} disabled={plan.id === "trial"} value={plan.priceSatang / 100} onChange={event => updatePlan(plan.id, current => ({ ...current, priceSatang: Number(event.target.value) * 100 }))} /></div>
          {plan.id === "trial" ? <div className="space-y-1"><Label htmlFor="trial-days">วันทดลอง</Label><Input id="trial-days" type="number" min={1} max={30} value={plan.durationDays} onChange={event => updatePlan(plan.id, current => ({ ...current, durationDays: Number(event.target.value) }))} /></div> : <p className="self-end pb-2 text-sm text-muted">รอบละ 30 วัน</p>}
        </div>
        <fieldset className="grid grid-cols-2 gap-3 border-t border-line pt-4">
          <legend className="pb-2 text-sm font-medium">เพดานใช้งาน</legend>
          {limitFields.map(({ key, label }) => <div className="space-y-1" key={key}><Label htmlFor={`${plan.id}-${key}`}>{label}</Label><Input id={`${plan.id}-${key}`} type="number" min={0} step={1} value={plan.limits[key]} onChange={event => updatePlan(plan.id, current => ({ ...current, limits: { ...current.limits, [key]: Number(event.target.value) } }))} /></div>)}
        </fieldset>
        <fieldset className="space-y-2 border-t border-line pt-4"><legend className="pb-2 text-sm font-medium">ความสามารถในแพ็กเกจ</legend>
          {featureFields.map(({ key, label }) => <label className="flex items-center gap-2 text-sm" key={key}><input type="checkbox" checked={plan.features[key]} onChange={event => updatePlan(plan.id, current => ({ ...current, features: { ...current.features, [key]: event.target.checked } }))} />{label}</label>)}
        </fieldset>
      </Card>)}
    </div>
    {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
    {notice ? <p role="status" className="text-sm text-ok">{notice}</p> : null}
    <div className="flex justify-end"><Button type="button" disabled={busy} onClick={() => void save()}>{busy ? "กำลังบันทึก…" : "บันทึกฉบับร่าง"}</Button></div>
  </div>;
}
