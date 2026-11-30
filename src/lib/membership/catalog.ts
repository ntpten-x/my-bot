export type PlanId = "trial" | "starter" | "pro";
export type Plan = {
  id: PlanId;
  name: string;
  description: string;
  priceSatang: number;
  durationDays: number;
  limits: { sources: number; keywords: number; postsPerMonth: number; historyDays: number; commentsPerMonth: number; templates: number; rules: number };
  features: { feedCollection: true; autoComments: boolean };
};
export type PlanCatalog = { revision: number; plans: Plan[] };
export const DEFAULT_CATALOG: PlanCatalog = {
  revision: 1,
  plans: [
    { id: "trial", name: "ทดลองใช้", description: "ทดลองดึงฟีดในพื้นที่ส่วนตัว 14 วัน", priceSatang: 0, durationDays: 14,
      limits: { sources: 1, keywords: 5, postsPerMonth: 100, historyDays: 7, commentsPerMonth: 0, templates: 0, rules: 0 },
      features: { feedCollection: true, autoComments: false } },
    { id: "starter", name: "เริ่มต้น", description: "ดึงฟีดและดูโพสต์ด้วยตนเองเท่านั้น", priceSatang: 29_900, durationDays: 30,
      limits: { sources: 3, keywords: 30, postsPerMonth: 3_000, historyDays: 30, commentsPerMonth: 0, templates: 0, rules: 0 },
      features: { feedCollection: true, autoComments: false } },
    { id: "pro", name: "โปร", description: "ดึงฟีดและใช้คอมเมนต์อัตโนมัติภายใต้การอนุญาตของเจ้าของ", priceSatang: 69_900, durationDays: 30,
      limits: { sources: 10, keywords: 100, postsPerMonth: 15_000, historyDays: 90, commentsPerMonth: 300, templates: 50, rules: 30 },
      features: { feedCollection: true, autoComments: true } },
  ],
};

export function priceLabel(satang: number) {
  return new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", maximumFractionDigits: 0 }).format(satang / 100);
}
