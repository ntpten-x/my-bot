import type { Plan, PlanCatalog, PlanId } from "./catalog";

export const PAYMENT_MODE = "preview" as const;

export function isPlanId(value: string | null): value is PlanId {
  return value === "trial" || value === "starter" || value === "pro";
}

export type CheckoutPreview = {
  mode: typeof PAYMENT_MODE;
  catalogRevision: number;
  plan: Plan;
  amountSatang: number;
  currency: "THB";
  periodDays: number;
  canPay: false;
  paymentReference: null;
};

// A quote is a snapshot for display only. A future checkout must load the
// current catalog again and persist its own immutable, server-priced order.
export function checkoutPreview(catalog: PlanCatalog, planId: PlanId): CheckoutPreview {
  const plan = catalog.plans.find(item => item.id === planId);
  if (!plan) throw new Error("Unknown plan");
  return {
    mode: PAYMENT_MODE,
    catalogRevision: catalog.revision,
    plan,
    amountSatang: plan.priceSatang,
    currency: "THB",
    periodDays: plan.durationDays,
    canPay: false,
    paymentReference: null,
  };
}
