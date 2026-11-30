import { z } from "zod";

const limitsSchema = z.object({
  sources: z.number().int().min(0).max(100),
  keywords: z.number().int().min(0).max(1000),
  postsPerMonth: z.number().int().min(0).max(100000),
  aiRunsPerMonth: z.number().int().min(0).max(10000),
  historyDays: z.number().int().min(0).max(365),
  templates: z.number().int().min(0).max(1000),
  rules: z.number().int().min(0).max(1000),
}).strict();
const featuresSchema = z.object({
  notifications: z.boolean(),
  assistedReplies: z.boolean(),
  export: z.boolean(),
}).strict();
const planSchema = z.object({
  id: z.enum(["trial", "starter", "pro"]),
  name: z.string().trim().min(1).max(40),
  description: z.string().trim().max(180),
  priceSatang: z.number().int().min(0).max(2_000_000),
  durationDays: z.number().int().min(1).max(365),
  limits: limitsSchema,
  features: featuresSchema,
}).strict();
export const catalogSchema = z.object({
  revision: z.number().int().positive(),
  plans: z.array(planSchema).length(3),
}).strict().superRefine((catalog, ctx) => {
  if (catalog.plans.map(plan => plan.id).join(",") !== "trial,starter,pro") {
    ctx.addIssue({ code: "custom", message: "ลำดับแพ็กเกจไม่ถูกต้อง", path: ["plans"] });
  }
  if (catalog.plans[0].priceSatang !== 0 || catalog.plans[0].durationDays > 30 ||
    catalog.plans[1].durationDays !== 30 || catalog.plans[2].durationDays !== 30) {
    ctx.addIssue({ code: "custom", message: "รอบแพ็กเกจหรือราคาทดลองไม่ถูกต้อง", path: ["plans"] });
  }
});
