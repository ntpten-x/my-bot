import { z } from "zod";
import { DEFAULT_CATALOG, type PlanCatalog } from "./catalog";

const commonLimits = {
  sources: z.number().int().min(0).max(100),
  keywords: z.number().int().min(0).max(1000),
  postsPerMonth: z.number().int().min(0).max(100000),
  historyDays: z.number().int().min(0).max(365),
};
const limitsSchema = z.object({
  ...commonLimits,
  commentsPerMonth: z.number().int().min(0).max(10000),
  templates: z.number().int().min(0).max(1000),
  rules: z.number().int().min(0).max(1000),
}).strict();
const featuresSchema = z.object({
  feedCollection: z.literal(true),
  autoComments: z.boolean(),
}).strict();
const planFields = {
  id: z.enum(["trial", "starter", "pro"]),
  name: z.string().trim().min(1).max(40),
  description: z.string().trim().max(180),
  priceSatang: z.number().int().min(0).max(2_000_000),
  durationDays: z.number().int().min(1).max(365),
};
export const planSchema = z.object({
  ...planFields,
  limits: limitsSchema,
  features: featuresSchema,
}).strict();
const catalogFields = {
  revision: z.number().int().positive(),
};
export const catalogSchema = z.object({ ...catalogFields, plans: z.array(planSchema).length(3) }).strict().superRefine((catalog, ctx) => {
  if (catalog.plans.map(plan => plan.id).join(",") !== "trial,starter,pro") {
    ctx.addIssue({ code: "custom", message: "ลำดับแพ็กเกจไม่ถูกต้อง", path: ["plans"] });
  }
  if (catalog.plans[0].priceSatang !== 0 || catalog.plans[0].durationDays > 30 ||
    catalog.plans[1].durationDays !== 30 || catalog.plans[2].durationDays !== 30) {
    ctx.addIssue({ code: "custom", message: "รอบแพ็กเกจหรือราคาทดลองไม่ถูกต้อง", path: ["plans"] });
  }
  for (const plan of catalog.plans) {
    const pro = plan.id === "pro";
    if (!plan.limits.sources || !plan.limits.keywords || !plan.limits.postsPerMonth || !plan.limits.historyDays) {
      ctx.addIssue({ code: "custom", message: "แพ็กเกจดึงฟีดต้องมีโควตาการใช้งานอย่างน้อย 1", path: ["plans"] });
    }
    if (plan.features.autoComments !== pro || (pro && (!plan.limits.commentsPerMonth || !plan.limits.templates || !plan.limits.rules)) ||
      (!pro && (plan.limits.commentsPerMonth || plan.limits.templates || plan.limits.rules))) {
      ctx.addIssue({ code: "custom", message: "แพ็กเริ่มต้นดึงฟีดอย่างเดียว และเฉพาะโปรใช้คอมเมนต์อัตโนมัติ", path: ["plans"] });
    }
  }
});

// A saved draft from the earlier catalog is converted on read. It is written in
// the new format only after the owner saves, so no database migration is needed.
const legacySchema = z.object({ ...catalogFields, plans: z.array(z.object({
  ...planFields,
  limits: z.object({ ...commonLimits, aiRunsPerMonth: z.number().int(), templates: z.number().int(), rules: z.number().int() }).strict(),
  features: z.object({ notifications: z.boolean(), assistedReplies: z.boolean(), export: z.boolean() }).strict(),
}).strict()).length(3) }).strict();

export function parsePersistedCatalog(input: unknown): PlanCatalog {
  const current = catalogSchema.safeParse(input);
  if (current.success) return current.data;
  const legacy = legacySchema.parse(input);
  if (legacy.plans.map(plan => plan.id).join(",") !== "trial,starter,pro") throw new Error("Invalid legacy catalog order");
  return catalogSchema.parse({
    revision: legacy.revision,
    plans: legacy.plans.map((plan, index) => {
      const pro = plan.id === "pro";
      const defaults = DEFAULT_CATALOG.plans[index];
      return {
        id: plan.id, name: plan.name,
        description: plan.description === "สำหรับเจ้าของร้านที่ติดตามลีดด้วยตนเอง" || plan.description === "สำหรับงานหลายแหล่งข้อมูลและต้องการกฎเพิ่ม"
          ? defaults.description : plan.description,
        priceSatang: plan.priceSatang, durationDays: plan.durationDays,
        limits: { sources: plan.limits.sources, keywords: plan.limits.keywords, postsPerMonth: plan.limits.postsPerMonth,
          historyDays: plan.limits.historyDays, commentsPerMonth: pro ? defaults.limits.commentsPerMonth : 0,
          templates: pro ? Math.max(1, plan.limits.templates) : 0, rules: pro ? Math.max(1, plan.limits.rules) : 0 },
        features: { feedCollection: true as const, autoComments: pro },
      };
    }),
  });
}
