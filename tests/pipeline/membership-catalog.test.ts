import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(),
    owner: { findMany: vi.fn() },
    setting: { findUnique: vi.fn(), upsert: vi.fn() },
  };
  return { tx, setting: { findUnique: vi.fn() }, audit: vi.fn() };
});
vi.mock("../../src/lib/prisma", () => ({ prisma: {
  setting: mock.setting,
  $transaction: (work: (tx: unknown) => unknown) => work(mock.tx),
} }));
vi.mock("../../src/lib/security-audit", () => ({ appendSecurityAudit: mock.audit }));

import { DEFAULT_CATALOG, priceLabel } from "../../src/lib/membership/catalog";
import { catalogSchema, parsePersistedCatalog } from "../../src/lib/membership/catalog-schema";
import { getPlanCatalog, savePlanCatalog } from "../../src/lib/membership/catalog-store";

beforeEach(() => {
  vi.resetAllMocks();
  mock.tx.owner.findMany.mockResolvedValue([{ id: "owner" }]);
  mock.tx.setting.findUnique.mockResolvedValue(null);
  mock.setting.findUnique.mockResolvedValue(null);
});

it("provides a valid draft catalog with fixed plan identities and monthly paid periods", () => {
  expect(catalogSchema.parse(DEFAULT_CATALOG)).toEqual(DEFAULT_CATALOG);
  expect(DEFAULT_CATALOG.plans.map(plan => plan.id)).toEqual(["trial", "starter", "pro"]);
  expect(DEFAULT_CATALOG.plans.map(plan => plan.priceSatang)).toEqual([0, 29_900, 69_900]);
  expect(priceLabel(29_900)).toContain("299");
  expect(DEFAULT_CATALOG.plans.map(plan => plan.features.autoComments)).toEqual([false, false, true]);
  expect(DEFAULT_CATALOG.plans.map(plan => plan.limits.commentsPerMonth)).toEqual([0, 0, 300]);
});

it("rejects duplicate or reordered tiers and nonmonthly paid periods", () => {
  const plans = structuredClone(DEFAULT_CATALOG.plans);
  plans[1].id = "trial";
  expect(catalogSchema.safeParse({ ...DEFAULT_CATALOG, plans }).success).toBe(false);
  const paid = structuredClone(DEFAULT_CATALOG.plans);
  paid[2].durationDays = 31;
  expect(catalogSchema.safeParse({ ...DEFAULT_CATALOG, plans: paid }).success).toBe(false);
});

it("allows auto comments only in Pro with a usable comment, template, and rule quota", () => {
  const plans = structuredClone(DEFAULT_CATALOG.plans);
  plans[1].features.autoComments = true;
  plans[1].limits.commentsPerMonth = 10;
  expect(catalogSchema.safeParse({ ...DEFAULT_CATALOG, plans }).success).toBe(false);
  const pro = structuredClone(DEFAULT_CATALOG.plans);
  pro[2].features.autoComments = false;
  expect(catalogSchema.safeParse({ ...DEFAULT_CATALOG, plans: pro }).success).toBe(false);
  pro[2].features.autoComments = true;
  pro[2].limits.rules = 0;
  expect(catalogSchema.safeParse({ ...DEFAULT_CATALOG, plans: pro }).success).toBe(false);
});

it("rejects a feed plan whose advertised feature has no usable quota", () => {
  for (const key of ["sources", "keywords", "postsPerMonth", "historyDays"] as const) {
    const plans = structuredClone(DEFAULT_CATALOG.plans);
    plans[1].limits[key] = 0;
    expect(catalogSchema.safeParse({ ...DEFAULT_CATALOG, plans }).success).toBe(false);
  }
});

it("converts a saved older draft to feed-only Starter and comment-enabled Pro", () => {
  const older = { revision: 5, plans: DEFAULT_CATALOG.plans.map(plan => ({
    id: plan.id, name: plan.name, description: plan.description, priceSatang: plan.priceSatang, durationDays: plan.durationDays,
    limits: { sources: plan.limits.sources, keywords: plan.limits.keywords, postsPerMonth: plan.limits.postsPerMonth,
      aiRunsPerMonth: 300, historyDays: plan.limits.historyDays, templates: 10, rules: 5 },
    features: { notifications: true, assistedReplies: true, export: true },
  })) };
  const migrated = parsePersistedCatalog(older);
  expect(migrated.revision).toBe(5);
  expect(migrated.plans[1].limits).toMatchObject({ commentsPerMonth: 0, templates: 0, rules: 0 });
  expect(migrated.plans[1].features).toEqual({ feedCollection: true, autoComments: false });
  expect(migrated.plans[2].limits.commentsPerMonth).toBe(300);
  expect(migrated.plans[2].features.autoComments).toBe(true);
});

it("reads the default catalog without writing to the database", async () => {
  expect(await getPlanCatalog()).toEqual(DEFAULT_CATALOG);
  expect(mock.tx.setting.upsert).not.toHaveBeenCalled();
});

it("saves a revisioned owner draft and audits the change", async () => {
  const result = await savePlanCatalog("owner", DEFAULT_CATALOG);
  expect(result.revision).toBe(2);
  expect(mock.tx.setting.upsert).toHaveBeenCalledWith(expect.objectContaining({
    create: expect.objectContaining({ key: "membership_plan_catalog_draft" }),
  }));
  expect(mock.audit).toHaveBeenCalledWith("membership.catalog_changed", "owner", expect.any(String), mock.tx);
});

it("rejects stale revisions and nonowner writes", async () => {
  mock.tx.setting.findUnique.mockResolvedValue({ value: JSON.stringify({ ...DEFAULT_CATALOG, revision: 2 }) });
  await expect(savePlanCatalog("owner", DEFAULT_CATALOG)).rejects.toMatchObject({ code: "conflict" });
  mock.tx.owner.findMany.mockResolvedValue([{ id: "someone-else" }]);
  await expect(savePlanCatalog("owner", { ...DEFAULT_CATALOG, revision: 2 })).rejects.toMatchObject({ code: "forbidden" });
  expect(mock.tx.setting.upsert).not.toHaveBeenCalled();
});

it("fails closed on corrupted stored pricing", async () => {
  mock.setting.findUnique.mockResolvedValue({ value: '{"revision":1,"plans":[]}' });
  await expect(getPlanCatalog()).rejects.toMatchObject({ code: "catalog_invalid" });
});
