// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const overviewHook = vi.hoisted(() => vi.fn());
vi.mock("@/components/system-overview", () => ({
  useSystemOverview: overviewHook,
}));
vi.mock("../../src/app/(app)/overview/overview.module.css", () => ({
  default: new Proxy({}, { get: (_, key) => String(key) }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) =>
    React.createElement("a", { href, ...props }, children),
}));

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        generatedAt: "2026-12-05T05:00:00.000Z",
        steps: [],
        extensions: [],
      }),
    ),
  );
});
afterEach(() => {
  vi.useRealTimers();
  overviewHook.mockReset();
  vi.unstubAllGlobals();
});

it("shows notification checks, opens an alert target, and uses actual source health", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const data = {
    generatedAt: "2026-12-05T05:00:00.000Z",
    overall: "bad",
    counts: { ok: 2, warn: 0, bad: 2, off: 0 },
    sections: [
      {
        id: "system",
        title: "ระบบอื่น ๆ",
        level: "bad",
        checks: [
          { key: "db", label: "ฐานข้อมูล", level: "ok", value: "เชื่อมต่อได้" },
          {
            key: "notify-discord",
            label: "Discord",
            level: "bad",
            value: "ส่งล่าสุดไม่สำเร็จ",
          },
          {
            key: "notify-line",
            label: "LINE",
            level: "ok",
            value: "ส่งสำเร็จล่าสุด",
          },
        ],
      },
    ],
    facebook: { loggedIn: null, loggedInCount: 0, accounts: [] },
    extension: { expectedVersion: "1.11.25", installs: [] },
    scrape: [
      {
        id: "group-1",
        name: "กลุ่มทดสอบ",
        enabled: true,
        lastError: "",
        lastRunAt: null,
        lastRunFound: 3,
        lastRunNew: 1,
        coverage: { label: "อาจตกหล่น", reasons: ["อ่านไม่ครบ"] },
        level: "bad",
      },
    ],
  };
  overviewHook.mockReturnValue({
    data,
    error: "",
    loading: false,
    reload: vi.fn(),
  });
  const { default: OverviewPage } = await import(
    "../../src/app/(app)/overview/page"
  );
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(React.createElement(OverviewPage)));
    expect(host.querySelector("h1")?.textContent).toContain("เชื่อม Chrome");
    expect(host.textContent).toContain("เริ่มใช้งาน 3 ขั้น");
    expect(host.querySelector("#system-health")).toBeNull();
    await act(async () => {
      (host.querySelector("#advanced > summary") as HTMLElement).click();
    });
    const health = [...host.querySelectorAll("section")].find(
      (section) => section.querySelector("h2")?.textContent === "สถานะระบบ",
    );
    expect(health?.textContent).toContain("Discord");
    expect(health?.textContent).toContain("LINE");
    const source = [...host.querySelectorAll("section")].find((section) =>
      section
        .querySelector("h2")
        ?.textContent?.includes("แหล่งข้อมูลที่ติดตาม"),
    );
    expect(source?.textContent).toContain("มีปัญหา");
    const sourceDetail = [...(source?.querySelectorAll("details") ?? [])].find(
      (item) =>
        item
          .querySelector("summary")
          ?.textContent?.includes("ผลอ่านและความครบ"),
    );
    expect(sourceDetail?.textContent).toContain("รอบล่าสุดพบ 3 / บันทึกใหม่ 1");
    expect(sourceDetail?.textContent).toContain("อ่านไม่ครบ");
    const alert = host.querySelector(
      'a[href="#detail-notify-discord"]',
    ) as HTMLAnchorElement;
    await act(async () => alert.click());
    expect(
      host.querySelector("#detail-notify-discord")?.closest("details")?.open,
    ).toBe(true);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it("coalesces repeated manual refresh clicks during the extension heartbeat wait", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const reload = vi.fn().mockResolvedValue(undefined);
  overviewHook.mockReturnValue({
    data: {
      generatedAt: "2026-12-05T05:00:00.000Z",
      overall: "ok",
      counts: { ok: 1, warn: 0, bad: 0, off: 0 },
      sections: [],
      scrape: [],
      facebook: { loggedIn: null, loggedInCount: 0, accounts: [] },
      extension: { expectedVersion: "1.11.25", installs: [] },
    },
    error: "",
    loading: false,
    reload,
  });
  const { default: OverviewPage } = await import(
    "../../src/app/(app)/overview/page"
  );
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(React.createElement(OverviewPage)));
    const button = [...host.querySelectorAll("button")].find((item) =>
      item.textContent?.includes("ตรวจใหม่"),
    )!;
    await act(async () => {
      button.click();
      button.click();
    });
    expect(button.disabled).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
    });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledWith(true);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it("shows only the next action and useful activity when setup is complete", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  overviewHook.mockReturnValue({
    data: {
      generatedAt: "2026-12-05T05:00:00.000Z",
      overall: "ok",
      counts: { ok: 4, warn: 0, bad: 0, off: 0 },
      sections: [
        {
          id: "system",
          title: "ระบบ",
          level: "ok",
          checks: [
            {
              key: "db",
              label: "ฐานข้อมูล",
              level: "ok",
              value: "เชื่อมต่อได้",
            },
            { key: "worker", label: "Worker", level: "ok", value: "ทำงาน" },
          ],
        },
      ],
      activity: { postsToday: 12, leadsToday: 3 },
      scrape: [
        {
          id: "group-1",
          name: "กลุ่มทดสอบ",
          kind: "group",
          enabled: true,
          level: "ok",
          lastRunAt: null,
        },
      ],
      facebook: { loggedIn: true, loggedInCount: 1, accounts: [] },
      extension: {
        expectedVersion: "1.11.25",
        installs: [
          {
            id: "device-1",
            level: "ok",
            enabled: true,
            version: "1.11.25",
            tabs: [],
            errorLog: [],
          },
        ],
      },
    },
    error: "",
    loading: false,
    reload: vi.fn(),
  });
  const { default: OverviewPage } = await import(
    "../../src/app/(app)/overview/page"
  );
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(React.createElement(OverviewPage)));
    expect(host.querySelector("h1")?.textContent).toContain(
      "กำลังติดตาม 1 แหล่งข้อมูล",
    );
    expect(host.textContent).not.toContain("เริ่มใช้งาน 3 ขั้น");
    expect(host.textContent).toContain("โพสต์ใหม่วันนี้12");
    expect(host.textContent).toContain("ลีดที่พบวันนี้3");
    expect(host.querySelector('.nextAction a[href="/feed"]')).not.toBeNull();
    expect(host.querySelector("#system-health")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it("explains a database outage without showing empty sources as a setup task", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  overviewHook.mockReturnValue({
    data: {
      generatedAt: "2026-12-05T05:00:00.000Z",
      overall: "bad",
      counts: { ok: 0, warn: 0, bad: 1, off: 0 },
      sections: [
        {
          id: "system",
          title: "ระบบ",
          level: "bad",
          checks: [
            {
              key: "db",
              label: "ฐานข้อมูล",
              level: "bad",
              value: "เชื่อมต่อไม่ได้",
              hint: "ตรวจอินเทอร์เน็ต",
            },
          ],
        },
      ],
      activity: null,
      scrape: [],
      facebook: { loggedIn: null, loggedInCount: 0, accounts: [] },
      extension: { expectedVersion: "1.11.25", installs: [] },
    },
    error: "",
    loading: false,
    reload: vi.fn(),
  });
  const { default: OverviewPage } = await import(
    "../../src/app/(app)/overview/page"
  );
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(React.createElement(OverviewPage)));
    expect(host.querySelector("h1")?.textContent).toContain(
      "เชื่อมต่อข้อมูลไม่ได้",
    );
    expect(host.textContent).not.toContain("เริ่มใช้งาน 3 ขั้น");
    expect(host.textContent).not.toContain("ยังไม่มีแหล่งข้อมูลที่เปิดใช้งาน");
    await act(async () => {
      (
        host.querySelector(
          '.nextAction a[href="#advanced"]',
        ) as HTMLAnchorElement
      ).click();
    });
    expect((host.querySelector("#advanced") as HTMLDetailsElement).open).toBe(
      true,
    );
    expect(host.textContent).toContain("ตรวจอินเทอร์เน็ต");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
