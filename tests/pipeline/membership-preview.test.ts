import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const mock = vi.hoisted(() => ({ memberSession: vi.fn(), catalog: vi.fn(), redirect: vi.fn() }));
vi.mock("../../src/lib/identity/member-session", () => ({ getMemberSession: mock.memberSession }));
vi.mock("../../src/lib/membership/catalog-store", () => ({ getPlanCatalog: mock.catalog }));
vi.mock("next/navigation", () => ({ redirect: mock.redirect }));
vi.mock("../../src/app/account/account.module.css", () => ({ default: {} }));
vi.mock("../../src/app/account/preview/preview.module.css", () => ({ default: {} }));

import MemberPreviewPage from "../../src/app/account/preview/page";
import { DEFAULT_CATALOG } from "../../src/lib/membership/catalog";
import { planIncludesPreviewFeature } from "../../src/lib/membership/preview";

beforeEach(() => {
  vi.resetAllMocks();
  mock.memberSession.mockResolvedValue({ email: "member@example.invalid", displayName: "สมาชิกตัวอย่าง" });
  mock.catalog.mockResolvedValue(DEFAULT_CATALOG);
  mock.redirect.mockImplementation(() => { throw new Error("LOGIN_REQUIRED"); });
});

it("requires a valid member session before loading preview pricing", async () => {
  mock.memberSession.mockResolvedValue(null);
  await expect(MemberPreviewPage({ searchParams: Promise.resolve({ feature: "feed" }) })).rejects.toThrow("LOGIN_REQUIRED");
  expect(mock.redirect).toHaveBeenCalledWith("/login");
  expect(mock.catalog).not.toHaveBeenCalled();
});

it("shows only synthetic sample content and a locked state", async () => {
  const html = renderToStaticMarkup(await MemberPreviewPage({ searchParams: Promise.resolve({ feature: "feed" }) }));
  expect(html).toContain("ข้อมูลตัวอย่าง ไม่มีข้อมูลบัญชีจริง");
  expect(html).toContain("ตัวอย่าง: มองหาร้านทำป้าย");
  expect(html).toContain("ยังล็อก");
  expect(html).toContain("ดูแพ็กเกจ");
  expect(html).not.toContain("/api/posts");
});

it("matches feed plans and reserves automatic comments for Pro", () => {
  for (const plan of ["trial", "starter", "pro"] as const) {
    expect(planIncludesPreviewFeature(plan, "feed")).toBe(true);
    expect(planIncludesPreviewFeature(plan, "sources")).toBe(true);
    expect(planIncludesPreviewFeature(plan, "keywords")).toBe(true);
    expect(planIncludesPreviewFeature(plan, "comments")).toBe(plan === "pro");
  }
});
