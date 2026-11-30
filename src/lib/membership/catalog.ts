export type PlanId = "trial" | "starter" | "pro";
export type Plan = {
  id: PlanId;
  name: string;
  description: string;
  priceSatang: number;
  durationDays: number;
  limits: { sources: number; keywords: number; postsPerMonth: number; aiRunsPerMonth: number; historyDays: number; templates: number; rules: number };
  features: { notifications: boolean; assistedReplies: boolean; export: boolean };
};
export type PlanCatalog = { revision: number; plans: Plan[] };
export const DEFAULT_CATALOG: PlanCatalog = {
  revision: 1,
  plans: [
    { id: "trial", name: "ทดลองใช้", description: "ทดลองดูวิธีทำงานในพื้นที่ส่วนตัว 14 วัน", priceSatang: 0, durationDays: 14,
      limits: { sources: 1, keywords: 5, postsPerMonth: 100, aiRunsPerMonth: 0, historyDays: 7, templates: 0, rules: 0 },
      features: { notifications: false, assistedReplies: false, export: false } },
    { id: "starter", name: "เริ่มต้น", description: "สำหรับเจ้าของร้านที่ติดตามลีดด้วยตนเอง", priceSatang: 29_900, durationDays: 30,
      limits: { sources: 3, keywords: 30, postsPerMonth: 3_000, aiRunsPerMonth: 300, historyDays: 30, templates: 10, rules: 5 },
      features: { notifications: true, assistedReplies: true, export: false } },
    { id: "pro", name: "โปร", description: "สำหรับงานหลายแหล่งข้อมูลและต้องการกฎเพิ่ม", priceSatang: 69_900, durationDays: 30,
      limits: { sources: 10, keywords: 100, postsPerMonth: 15_000, aiRunsPerMonth: 2_000, historyDays: 90, templates: 50, rules: 30 },
      features: { notifications: true, assistedReplies: true, export: true } },
  ],
};

export function priceLabel(satang: number) {
  return new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", maximumFractionDigits: 0 }).format(satang / 100);
}
