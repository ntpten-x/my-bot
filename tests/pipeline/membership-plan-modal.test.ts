// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../../src/app/account/home/home.module.css", () => ({ default: {} }));

import { MemberPlanGate } from "../../src/app/account/home/plan-gate";
import { DEFAULT_CATALOG } from "../../src/lib/membership/catalog";

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("opens the plan modal on member entry and reopens it when a locked action is pressed", async () => {
  await act(async () => root.render(React.createElement(MemberPlanGate, { featureName: "คอมเมนต์อัตโนมัติ", actionLabel: "ตั้งกฎคอมเมนต์", plans: DEFAULT_CATALOG.plans, supportedPlanIds: ["pro"], autoOpen: true })));
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("ระบบยังไม่เปิดรับสมัครหรือชำระเงิน");
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("โปร");
  expect(document.querySelector('button[aria-label="เลือกดูแพ็กเกจโปร"]')?.getAttribute("aria-pressed")).toBe("true");
  await act(async () => (document.querySelector('button[aria-label="เลือกดูแพ็กเกจเริ่มต้น"]') as HTMLButtonElement).click());
  expect(document.querySelector('button[aria-label="เลือกดูแพ็กเกจเริ่มต้น"]')?.getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("ยังไม่ใช่การสมัคร ไม่เปิดสิทธิ์");
  await act(async () => (document.querySelector('button[aria-label="ปิดหน้าต่างแพ็กเกจ"]') as HTMLButtonElement).click());
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  await act(async () => (container.querySelector("button") as HTMLButtonElement).click());
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
});
