// Read-only local browser acceptance. Every authentication request is mocked.
// Supports the actual local dev server or a built web-only server; uses an isolated browser profile.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "@playwright/test";

const origin = process.env.MYBOT_LOGIN_TEST_ORIGIN || "http://127.0.0.1:8137";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(origin).hostname), "Local test server required");
const artifacts = path.join(tmpdir(), "opencode", "mybot-login-ui");
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    || (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
  chromiumSandbox: true,
});
const context = await browser.newContext({ viewport: { width: 1448, height: 1086 } });
const page = await context.newPage();
const pageErrors = [];
const failedAssets = [];
page.on("pageerror", (error) => pageErrors.push(error.message));
page.on("response", (response) => {
  if (new URL(response.url()).pathname.startsWith("/_next/static/") && response.status() >= 400) {
    failedAssets.push(`${response.status()} ${new URL(response.url()).pathname}`);
  }
});
page.on("requestfailed", (request) => {
  if (new URL(request.url()).pathname.startsWith("/_next/static/")) {
    failedAssets.push(`${request.failure()?.errorText} ${new URL(request.url()).pathname}`);
  }
});
let loginRequests = 0;
let lastPayload;
let releaseLogin;
let holdLogin = false;
let healthFails = false;
let loginError = "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง";

await context.route("**/api/**", async (route) => {
  const pathname = new URL(route.request().url()).pathname;
  if (pathname === "/api/auth/status") {
    return route.fulfill({ json: { authenticated: false, needsSetup: false } });
  }
  if (pathname === "/api/auth/google/status") {
    return route.fulfill({ json: { enabled: false } });
  }
  if (pathname === "/api/v1/health") {
    return healthFails ? route.fulfill({ status: 503, json: { ok: false } }) : route.continue();
  }
  if (pathname === "/api/auth/login") {
    loginRequests++;
    lastPayload = route.request().postDataJSON();
    if (holdLogin) await new Promise((resolve) => { releaseLogin = resolve; });
    return route.fulfill({ status: 401, json: { error: loginError } });
  }
  return route.abort();
});

async function assertLayout() {
  const result = await page.evaluate(() => {
    const card = document.querySelector("[data-login-card]").getBoundingClientRect();
    const status = document.querySelector('[role="status"]').getBoundingClientRect();
    const theme = document.querySelector('button[aria-label*="โหมด"]').getBoundingClientRect();
    const input = document.querySelector("#username").getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      cardLeft: card.left,
      cardRight: card.right,
      cardTop: card.top,
      cardBottom: card.bottom,
      width: innerWidth,
      cardWidth: card.width,
      inputHeight: input.height,
      statusTop: status.top,
      themeBottom: theme.bottom,
    };
  });
  assert.equal(result.overflow, false, "No horizontal overflow");
  assert.ok(result.cardLeft >= 15 && result.cardRight <= result.width - 15, "Card stays inside viewport");
  assert.ok(result.cardWidth <= 440, "Card max width is 440px");
  assert.equal(result.inputHeight, 50, "Input stays touch-friendly");
  assert.ok(result.cardTop > result.themeBottom, "Theme control does not overlap the card");
  assert.ok(result.statusTop > result.cardBottom, "Status does not overlap the card");
}

async function waitForTheme(mode) {
  await page.mouse.move(0, 0);
  await page.waitForFunction((theme) => {
    const input = document.querySelector("#username");
    const toggle = document.querySelector('button[aria-label*="โหมด"]');
    return getComputedStyle(input).backgroundColor === (theme === "light" ? "rgb(248, 250, 252)" : "rgb(13, 19, 27)")
      && getComputedStyle(toggle).backgroundColor === (theme === "light" ? "rgb(255, 255, 255)" : "rgb(16, 22, 30)");
  }, mode);
}

try {
  const response = await page.goto(`${origin}/login`);
  assert.equal(response.status(), 200, "Built login page must respond successfully");
  const stylesheets = await page.locator('link[rel="stylesheet"]').evaluateAll((links) => links.map((link) => link.href));
  assert.ok(stylesheets.length > 0, "Login document must load its stylesheets");
  for (const url of stylesheets) {
    const stylesheet = await context.request.get(url);
    assert.equal(stylesheet.status(), 200, `Missing login stylesheet: ${new URL(url).pathname}`);
    assert.match(stylesheet.headers()["content-type"] || "", /text\/css/, "Stylesheets must be served as CSS");
  }
  assert.deepEqual(failedAssets, [], "All login CSS and JavaScript assets must load");
  await page.getByRole("button", { name: "สลับเป็นโหมดสว่าง" }).waitFor();
  await page.locator('[role="status"][data-state="ready"]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.deepEqual(await page.locator("#username").inputValue(), "");
  const colors = await page.locator("[data-login-card]").evaluate((card) => ({
    card: getComputedStyle(card).backgroundColor,
    page: getComputedStyle(card.closest("main").parentElement).backgroundColor,
    font: getComputedStyle(card).fontFamily,
  }));
  assert.equal(colors.card, "rgb(16, 22, 30)");
  assert.equal(colors.page, "rgb(8, 12, 18)");
  assert.match(colors.font, /Inter/);
  assert.match(colors.font, /Noto[ _]Sans[ _]Thai/);
  await assertLayout();
  await page.screenshot({ path: path.join(artifacts, "desktop-dark.png"), fullPage: true });

  await page.getByRole("button", { name: "สลับเป็นโหมดสว่าง" }).click();
  await waitForTheme("light");
  assert.equal(await page.evaluate(() => localStorage.getItem("theme")), "light");
  await page.reload();
  await page.getByRole("button", { name: "สลับเป็นโหมดมืด" }).waitFor();
  assert.equal(await page.locator("[data-login-card]").evaluate((el) => getComputedStyle(el).backgroundColor), "rgb(255, 255, 255)");
  await page.screenshot({ path: path.join(artifacts, "desktop-light.png"), fullPage: true });
  await page.getByRole("button", { name: "สลับเป็นโหมดมืด" }).click();
  await waitForTheme("dark");

  for (const viewport of [
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport);
    await assertLayout();
    assert.equal(await page.getByRole("button", { name: /Authenticator/ }).count(), 0);
    assert.equal(await page.locator('input[autocomplete="one-time-code"]').count(), 0);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(artifacts, "mobile-dark.png"), fullPage: true });
  await page.getByRole("button", { name: "สลับเป็นโหมดสว่าง" }).click();
  await waitForTheme("light");
  await assertLayout();
  await page.screenshot({ path: path.join(artifacts, "mobile-light.png"), fullPage: true });
  await page.getByRole("button", { name: "สลับเป็นโหมดมืด" }).click();
  await waitForTheme("dark");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.ok(await page.locator("#username").evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration) <= 0.001));

  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  assert.equal(loginRequests, 0, "Required fields block network submission");
  await page.locator("#username").fill("invalid name");
  await page.locator("#password").fill("synthetic-browser-password");
  await page.locator("#password").press("Enter");
  assert.equal(loginRequests, 0, "Username constraints block network submission");
  assert.equal(await page.locator("#username").evaluate((el) => el.validity.patternMismatch), true);
  await page.locator("#username").fill("test-owner");

  await page.locator("#username").focus();
  await page.keyboard.press("Tab");
  assert.equal(await page.locator("#password").evaluate((el) => el === document.activeElement), true);
  assert.equal(await page.locator("#password").evaluate((el) => getComputedStyle(el).outlineStyle), "solid");
  await page.keyboard.press("Tab");
  assert.equal(await page.getByRole("button", { name: "แสดงรหัสผ่าน" }).evaluate((el) => el === document.activeElement), true);
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#password").getAttribute("type"), "text");
  await page.getByRole("button", { name: "ซ่อนรหัสผ่าน" }).click();

  await page.getByRole("checkbox", { name: "จดจำการเข้าสู่ระบบ" }).check();
  holdLogin = true;
  await page.locator("#password").press("Enter");
  await page.getByRole("button", { name: "กำลังเข้าสู่ระบบ…" }).waitFor();
  await page.locator("#password").press("Enter");
  assert.equal(loginRequests, 1, "Enter cannot duplicate an in-flight request");
  assert.equal(await page.getByRole("button", { name: "กำลังเข้าสู่ระบบ…" }).isDisabled(), true);
  releaseLogin();
  await page.locator("#login-error").waitFor();
  assert.equal(await page.locator("#login-error").textContent(), "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
  assert.deepEqual(lastPayload, { username: "test-owner", password: "synthetic-browser-password" });
  assert.equal(await page.evaluate(() => localStorage.getItem("mybot.login.username")), "test-owner");
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes("synthetic-browser-password")), false);
  await assertLayout();
  await page.screenshot({ path: path.join(artifacts, "mobile-error.png"), fullPage: true });
  holdLogin = false;
  loginError = "กรอกรหัส Authenticator หรือ recovery code";
  await page.locator("#password").press("Enter");
  await page.getByText("กรุณาเข้าสู่ระบบด้วยปุ่ม Google ด้านบน", { exact: true }).waitFor();
  assert.equal(await page.locator("#otp").count(), 0, "Legacy MFA response never restores the removed field");
  assert.equal(await page.getByRole("button", { name: /Authenticator/ }).count(), 0);

  await page.reload();
  await page.waitForFunction(() => document.querySelector("#username")?.value === "test-owner");
  assert.equal(await page.locator("#username").inputValue(), "test-owner");
  assert.equal(await page.locator("#password").inputValue(), "");
  healthFails = true;
  await page.reload();
  await page.locator('[role="status"][data-state="unavailable"]').waitFor();
  assert.equal(pageErrors.length, 0, pageErrors.join("\n"));
  assert.deepEqual(failedAssets, [], "Assets remain available after reloads and theme switching");
  console.log("PASS: desktop/tablet/mobile/landscape, dark/light persistence, keyboard/Enter, validation, no local MFA controls, Google guidance, remember, duplicate guard, real health/error, reduced motion, no page errors");
  console.log(`Screenshots: ${artifacts}`);
} catch (error) {
  await page.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true });
  console.error("Page errors:", pageErrors);
  console.error("Failed assets:", failedAssets);
  throw error;
} finally {
  await context.close();
  await browser.close();
}
