import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const mock = vi.hoisted(() => ({ memberSession: vi.fn(), catalog: vi.fn(), redirect: vi.fn() }));
vi.mock("../../src/lib/identity/member-session", () => ({ getMemberSession: mock.memberSession }));
vi.mock("../../src/lib/membership/catalog-store", () => ({ getPlanCatalog: mock.catalog }));
vi.mock("next/navigation", () => ({ redirect: mock.redirect }));
vi.mock("../../src/app/account/account.module.css", () => ({ default: {} }));
vi.mock("../../src/app/account/home/home.module.css", () => ({ default: {} }));
vi.mock("../../src/components/layout/shell-chrome.module.css", () => ({ default: {} }));

import AccountPage from "../../src/app/account/page";
import BillingPage from "../../src/app/account/billing/page";
import { DEFAULT_CATALOG } from "../../src/lib/membership/catalog";

beforeEach(() => {
  vi.resetAllMocks();
  mock.memberSession.mockResolvedValue({ email: "member@example.invalid", displayName: "สมาชิก", roleName: "Member", status: "pending" });
  mock.catalog.mockResolvedValue(DEFAULT_CATALOG);
  mock.redirect.mockImplementation(() => { throw new Error("LOGIN_REQUIRED"); });
});

it("keeps the account page inside the member app with a visible account menu", async () => {
  const html = renderToStaticMarkup(await AccountPage());
  expect(html).toContain('href="/account/home"');
  expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/account"/);
  expect(html).toContain("บัญชีของคุณ");
  expect(html).toContain("แพ็กเกจสำหรับการใช้งาน");
  expect(html).not.toContain("เข้าสู่หน้าหลักของระบบ");
  expect(html.match(/<main\b/g)).toHaveLength(1);
});

it("keeps package details inside the same app navigation", async () => {
  const html = renderToStaticMarkup(await BillingPage({ searchParams: Promise.resolve({ plan: "pro" }) }));
  expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/account\/billing"/);
  expect(html).toContain("ตรวจสอบแพ็กเกจ");
  expect(html).toContain("โปร");
  expect(html.match(/<main\b/g)).toHaveLength(1);
});

it("requires a member session for the account page", async () => {
  mock.memberSession.mockResolvedValue(null);
  await expect(AccountPage()).rejects.toThrow("LOGIN_REQUIRED");
  expect(mock.redirect).toHaveBeenCalledWith("/login");
});
