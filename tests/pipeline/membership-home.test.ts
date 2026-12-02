import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const mock = vi.hoisted(() => ({ memberSession: vi.fn(), catalog: vi.fn(), redirect: vi.fn() }));
vi.mock("../../src/lib/identity/member-session", () => ({ getMemberSession: mock.memberSession }));
vi.mock("../../src/lib/membership/catalog-store", () => ({ getPlanCatalog: mock.catalog }));
vi.mock("next/navigation", () => ({ redirect: mock.redirect }));
vi.mock("../../src/app/account/account.module.css", () => ({ default: {} }));
vi.mock("../../src/app/account/home/home.module.css", () => ({ default: {} }));
vi.mock("../../src/components/layout/shell-chrome.module.css", () => ({ default: {} }));

import MemberHomePage from "../../src/app/account/home/page";
import { DEFAULT_CATALOG } from "../../src/lib/membership/catalog";
import { planIncludesMemberFeature } from "../../src/lib/membership/member-features";

beforeEach(() => {
  vi.resetAllMocks();
  mock.memberSession.mockResolvedValue({ email: "member@example.invalid", displayName: "สมาชิกตัวอย่าง" });
  mock.catalog.mockResolvedValue(DEFAULT_CATALOG);
  mock.redirect.mockImplementation(() => { throw new Error("LOGIN_REQUIRED"); });
});

it("requires a valid member session before loading member home", async () => {
  mock.memberSession.mockResolvedValue(null);
  await expect(MemberHomePage({ searchParams: Promise.resolve({ feature: "feed" }) })).rejects.toThrow("LOGIN_REQUIRED");
  expect(mock.redirect).toHaveBeenCalledWith("/login");
  expect(mock.catalog).not.toHaveBeenCalled();
});

it("shows a normal member feature page with a locked state and no sample content", async () => {
  const html = renderToStaticMarkup(await MemberHomePage({ searchParams: Promise.resolve({ feature: "feed" }) }));
  expect(html).toContain("ฟีดโพสต์ยังไม่เปิดใช้งาน");
  expect(html).toContain("ฟีเจอร์ยังล็อก");
  expect(html).toContain("ดูแพ็กเกจ");
  expect(html).toContain("/account/home?feature=feed&amp;gate=1");
  expect(html).not.toContain("Preview");
  expect(html).not.toContain("ตัวอย่าง:");
  expect(html).not.toContain("/api/posts");
});

it("renders the normal overview with actual member status and no owner business data", async () => {
  const html = renderToStaticMarkup(await MemberHomePage({ searchParams: Promise.resolve({}) }));
  expect(html).toContain("ภาพรวมระบบ");
  expect(html).toContain("สถานะรวม");
  expect(html).toContain("บอทตามกฎ");
  expect(html).toContain("บัญชี Facebook");
  expect(html).toContain("รอการอนุมัติ");
  expect(html).not.toContain("ข้อมูลตัวอย่าง");
  expect(html).not.toContain("/api/system/overview");
});

it("reflects the real approval state without marking pending accounts ready", async () => {
  mock.memberSession.mockResolvedValue({ email: "member@example.invalid", displayName: "สมาชิก", status: "active" });
  const html = renderToStaticMarkup(await MemberHomePage({ searchParams: Promise.resolve({}) }));
  expect(html).toContain("บัญชีอนุมัติแล้ว");
  expect(html).toContain("ยังไม่มีแพ็กเกจ");
});

it("matches feed plans and reserves automatic comments for Pro", () => {
  for (const plan of ["trial", "starter", "pro"] as const) {
    expect(planIncludesMemberFeature(plan, "feed")).toBe(true);
    expect(planIncludesMemberFeature(plan, "sources")).toBe(true);
    expect(planIncludesMemberFeature(plan, "keywords")).toBe(true);
    expect(planIncludesMemberFeature(plan, "comments")).toBe(plan === "pro");
  }
});
