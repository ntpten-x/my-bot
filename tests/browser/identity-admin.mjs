import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";

const fixture = JSON.parse(await readFile(process.env.MYBOT_IDENTITY_FIXTURE || "", "utf8"));
assert.equal(fixture.kind, "synthetic-identity-acceptance");
assert.match(fixture.schema, /^test_identity_browser_[a-f0-9]+$/);
assert.equal(fixture.origin, "http://127.0.0.1:8138");
assert.ok(fixture.expiresAt > Date.now());
const origin = fixture.origin;
const artifacts = "/tmp/opencode/mybot-identity-ui";
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
  chromiumSandbox: true,
});
const owner = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const member = await browser.newContext({ viewport: { width: 390, height: 844 } });
const guest = await browser.newContext({ viewport: { width: 390, height: 844 } });
await owner.addCookies([{ name: "mybot_session", value: fixture.ownerToken, url: origin, httpOnly: true, sameSite: "Lax" }]);
await member.addCookies([{ name: "mybot_member_session", value: fixture.memberToken, url: origin, httpOnly: true, sameSite: "Lax" }]);
const page = await owner.newPage();
const memberPage = await member.newPage();
const guestPage = await guest.newPage();
const pageErrors = [];
page.on("pageerror", error => pageErrors.push(error.message));
memberPage.on("pageerror", error => pageErrors.push(error.message));
guestPage.on("pageerror", error => pageErrors.push(error.message));
async function noOverflow(target) {
  assert.equal(await target.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
}
try {
  const initial = await owner.request.get(`${origin}/api/admin/identity`);
  assert.equal(initial.status(), 200, "Synthetic owner must authenticate before any mutations");
  const data = await initial.json();
  assert.ok(data.users.some(user => user.id === fixture.ownerUserId && user.isOwner && user.email === "owner@example.invalid"));
  assert.ok(data.users.some(user => user.id === fixture.memberUserId && user.email === fixture.memberEmail));
  assert.deepEqual(data.summary, { pending: 1, active: 1, suspended: 0, total: 2 });
  const filteredUsers = await (await owner.request.get(`${origin}/api/admin/identity?roleId=builtin_member&status=pending&q=member%40example.invalid`)).json();
  assert.equal(filteredUsers.total, 1);
  assert.deepEqual(filteredUsers.users.map(user => user.id), [fixture.memberUserId]);
  assert.equal(filteredUsers.summary.total, 2, "Summary is global while table count follows filters");
  assert.equal(data.tenantFeaturesReady, false);
  await guestPage.goto(`${origin}/login`);
  await guestPage.getByText("เข้าสู่ระบบและสมัครบัญชีผ่าน Google เท่านั้น", { exact: true }).waitFor();
  assert.equal(await guestPage.locator("#password").count(), 0);
  assert.equal(await guestPage.locator('a[href="/reset-password"]').count(), 0);
  assert.equal(await guestPage.locator("#otp").count(), 0);
  await noOverflow(guestPage);
  await guestPage.screenshot({ path: `${artifacts}/google-only-login-mobile.png`, fullPage: true });
  assert.equal(data.users.find(user => user.isOwner).roleId, "builtin_owner");
  const mfa = await (await owner.request.get(`${origin}/api/auth/mfa`)).json();
  assert.equal(mfa.authenticationMethod, "google");
  assert.equal(mfa.required, false, "Verified Google owner must not require local MFA");
  for (const path of ["/api/auth/login", "/api/auth/setup", "/api/auth/reset-password", "/api/auth/change-password", "/api/auth/mfa", "/api/auth/step-up"]) {
    const response = await owner.request.post(origin + path, { headers: { origin }, data: {} });
    assert.equal(response.status(), 403, `Password surface closed in Google-only mode: ${path}`);
    assert.equal((await response.json()).code, "PASSWORD_AUTH_DISABLED");
  }
  await page.goto(`${origin}/settings/security`);
  await page.getByRole("heading", { name: "ยืนยันตัวตนด้วย Google", exact: true }).waitFor();
  assert.equal(await page.getByLabel("รหัสผ่านสำหรับยืนยันอีกครั้ง").count(), 0);

  await memberPage.goto(`${origin}/account`);
  await memberPage.getByRole("heading", { name: "บัญชีของคุณ" }).waitFor();
  await memberPage.getByRole("heading", { name: "พื้นที่ส่วนตัวยังไม่เปิดให้ใช้งาน" }).waitFor();
  await noOverflow(memberPage);
  await memberPage.screenshot({ path: `${artifacts}/member-account-mobile.png`, fullPage: true });
  for (const route of ["/api/posts", "/api/admin/identity", "/api/extension-devices"]) {
    assert.equal((await member.request.get(origin + route)).status(), 401, `Member denied: ${route}`);
  }
  await member.addCookies([{ name: "mybot_session", value: fixture.memberToken, url: origin, httpOnly: true, sameSite: "Lax" }]);
  assert.equal((await member.request.get(`${origin}/api/posts`)).status(), 401, "Member token cannot impersonate an owner cookie");

  await page.goto(`${origin}/admin/users`);
  await page.getByRole("heading", { name: "จัดการผู้ใช้", exact: true }).waitFor();
  const desktopNav = page.getByRole("navigation", { name: "เมนูหลัก" });
  assert.equal(await desktopNav.locator('a[href="/admin/users"]').getAttribute("aria-current"), "page");
  assert.equal(await desktopNav.locator('a[href="/admin/roles"]').getAttribute("aria-current"), null);
  const accountMenu = page.getByRole("button", { name: /^เมนูบัญชี / });
  await accountMenu.click();
  await page.getByRole("link", { name: "บทบาทและสิทธิ์" }).last().waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await accountMenu.getAttribute("aria-expanded"), "false");
  assert.equal(await page.getByRole("link", { name: "บทบาทและสิทธิ์" }).count(), 1);
  await page.getByRole("cell", { name: "Super Admin · เจ้าของระบบ", exact: true }).waitFor();
  await noOverflow(page);
  await page.screenshot({ path: `${artifacts}/users-desktop.png`, fullPage: true });
  await page.getByRole("searchbox", { name: "ค้นหาผู้ใช้" }).fill(fixture.memberEmail);
  await page.getByText("พบ 1 บัญชี", { exact: true }).waitFor();
  assert.equal(await page.getByRole("cell", { name: "Super Admin · เจ้าของระบบ", exact: true }).count(), 0);
  await page.getByLabel("กรองตามบทบาท").selectOption("builtin_member");
  await page.getByLabel("กรองตามสถานะ").selectOption("pending");
  await page.getByRole("row").filter({ hasText: fixture.memberEmail }).waitFor();
  await page.getByRole("searchbox", { name: "ค้นหาผู้ใช้" }).fill("no-such-account");
  await page.getByText("พบ 0 บัญชี", { exact: true }).waitFor();
  await page.getByRole("searchbox", { name: "ค้นหาผู้ใช้" }).fill("");
  await page.getByLabel("กรองตามบทบาท").selectOption("");
  await page.getByLabel("กรองตามสถานะ").selectOption("");
  await page.getByText("พบ 2 บัญชี", { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.getByRole("button", { name: "เปิดเมนู" }).click();
  const mobileNav = page.getByRole("dialog", { name: "เมนู" });
  await mobileNav.waitFor();
  assert.equal(await mobileNav.locator('a[href="/admin/users"]').getAttribute("aria-current"), "page");
  await page.waitForFunction(() => getComputedStyle(document.getElementById("mobile-nav")).transform === "matrix(1, 0, 0, 1, 0, 0)");
  await noOverflow(page);
  await page.screenshot({ path: `${artifacts}/mobile-menu-open.png`, fullPage: true });
  await page.keyboard.press("Escape");
  await mobileNav.waitFor({ state: "hidden" });
  await page.screenshot({ path: `${artifacts}/users-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${origin}/admin/roles`);
  await page.getByRole("heading", { name: "บทบาทและสิทธิ์", exact: true }).waitFor();
  assert.equal(await page.getByRole("navigation", { name: "เมนูหลัก" }).locator('a[href="/admin/roles"]').getAttribute("aria-current"), "page");
  await page.getByRole("button", { name: /^Super Admin/ }).click();
  assert.equal(await page.getByRole("button", { name: "ใช้กับผู้สมัครใหม่" }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "ทบทวนการเปลี่ยนแปลง" }).count(), 0);
  await page.getByRole("button", { name: "สร้างบทบาท", exact: true }).click();
  await page.getByLabel("ชื่อบทบาท", { exact: true }).fill("Synthetic Browser Reader");
  await page.getByLabel("คำอธิบาย", { exact: true }).fill("Synthetic local acceptance only");
  await page.getByRole("checkbox", { name: /ดูและค้นหาโพสต์/ }).check();
  await page.getByRole("button", { name: "ทบทวนการเปลี่ยนแปลง" }).click();
  await page.getByRole("button", { name: "ยืนยันและบันทึกบทบาท" }).click();
  await page.getByRole("button", { name: /^Synthetic Browser Reader/ }).waitFor();
  const updated = await (await owner.request.get(`${origin}/api/admin/identity`)).json();
  const role = updated.roles.find(role => role.name === "Synthetic Browser Reader");
  assert.deepEqual(role.permissions, ["posts.read"]);
  await page.getByRole("button", { name: /^Synthetic Browser Reader/ }).click();
  await page.getByRole("searchbox", { name: "ค้นหาสิทธิ์" }).fill("ดูและค้นหาโพสต์");
  await page.getByRole("button", { name: "ยกเลิกที่แสดง" }).click();
  assert.equal(await page.getByRole("checkbox", { name: /ดูและค้นหาโพสต์/ }).isChecked(), false);
  await page.getByRole("button", { name: "เลือกที่แสดง" }).click();
  await page.getByRole("searchbox", { name: "ค้นหาสิทธิ์" }).fill("");
  assert.equal(await page.locator('fieldset input[type="checkbox"]:checked').count(), 1, "Filtered bulk action must not grant hidden permissions");
  await page.getByRole("button", { name: "ใช้กับผู้สมัครใหม่" }).click();
  await page.getByText("เปลี่ยนบทบาทผู้สมัครใหม่แล้ว", { exact: true }).waitFor();
  await noOverflow(page);
  await page.screenshot({ path: `${artifacts}/roles-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.screenshot({ path: `${artifacts}/roles-mobile.png`, fullPage: true });

  await page.goto(`${origin}/admin/users`);
  const row = page.getByRole("row").filter({ hasText: fixture.memberEmail });
  await row.getByRole("button", { name: "จัดการ", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "ยืนยันและบันทึก", exact: true }).isDisabled(), true, "Unchanged form must not revoke a session");
  await page.getByLabel("บทบาท", { exact: true }).selectOption(role.id);
  await page.getByLabel("สถานะบัญชี", { exact: true }).selectOption("active");
  await page.getByRole("button", { name: "ยืนยันและบันทึก", exact: true }).click();
  await page.getByText("ปรับบัญชีและเพิกถอน Session แล้ว", { exact: true }).waitFor();
  assert.equal((await member.request.get(`${origin}/api/account/me`)).status(), 401, "Role/status changes revoke member sessions");
  assert.equal((await member.request.get(`${origin}/api/posts`)).status(), 401, "Approving an account does not open legacy business data");
  await page.getByRole("button", { name: "Synthetic Member", exact: false }).click();
  await page.getByRole("button", { name: "ระงับการใช้งาน", exact: true }).click();
  assert.equal(await page.getByLabel("สถานะบัญชี", { exact: true }).inputValue(), "suspended");
  const suspendedResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/api/admin/identity" && response.request().method() === "POST");
  await page.getByRole("button", { name: "ยืนยันและบันทึก", exact: true }).click();
  assert.equal((await suspendedResponse).status(), 200, "Suspension must finish before reading the database");
  const suspended = await (await owner.request.get(`${origin}/api/admin/identity`)).json();
  assert.equal(suspended.users.find(user => user.id === fixture.memberUserId).status, "suspended");
  assert.equal(suspended.summary.suspended, 1);
  const protectedOwner = await owner.request.post(`${origin}/api/admin/identity`, {
    headers: { origin }, data: { action: "update_user", id: fixture.ownerUserId, revision: 1, status: "suspended" },
  });
  assert.equal(protectedOwner.status(), 403, "Owner cannot be suspended through user management");
  assert.equal(pageErrors.length, 0, pageErrors.join("\n"));
  console.log("PASS synthetic production UI/API: restricted non-owner DB runtime without admin URL, Google-only password API denial, owner/member separation, roles/defaults, approval/revocation, owner protection and mobile layout");
  console.log(`Screenshots: ${artifacts}`);
} catch (error) {
  await page.screenshot({ path: `${artifacts}/failure.png`, fullPage: true });
  throw error;
} finally {
  await owner.close(); await member.close(); await guest.close(); await browser.close();
}
