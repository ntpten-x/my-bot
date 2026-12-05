import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("../../src/app/(app)/overview/overview.module.css", () => ({
  default: new Proxy({}, { get: (_, key) => String(key) }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) =>
    React.createElement("a", { href, ...props }, children),
}));

import {
  ReadinessPanel,
  type ReadinessData,
} from "../../src/app/(app)/overview/readiness";

it("keeps setup steps, device state and comment safety on the overview page", () => {
  const steps = [
    ["secret", "ความปลอดภัยของคีย์", "/settings/security"],
    ["worker", "Worker", "/overview"],
    ["rules", "บอทตามกฎ", "/categories"],
    ["extension", "จับคู่ Extension", "/settings/extension"],
    ["facebook", "Facebook บนเครื่องอ่าน", "/overview"],
    ["sources", "กลุ่มเป้าหมาย", "/sources"],
    ["comments", "เครื่องส่งคอมเมนต์", "/auto-comment"],
  ].map(([key, title, href], index) => ({
    key,
    title,
    href,
    ready: index < 3,
    detail: "ตรวจการตั้งค่า",
  }));
  const data = {
    generatedAt: new Date().toISOString(),
    steps,
    extensions: [
      {
        id: "device-1",
        name: "Chrome ทดสอบ",
        online: true,
        runtimeCurrent: true,
        fbUserId: "12345",
        commentsEnabled: false,
        quietReason: "พักตามเวลาที่ตั้ง",
        commentPending: true,
        reading: { groupName: "กลุ่มทดสอบ", phase: "detail" },
        lastSeenAt: new Date().toISOString(),
      },
    ],
  } as unknown as ReadinessData;
  const html = renderToStaticMarkup(
    React.createElement(ReadinessPanel, {
      data,
      error: "",
      loading: false,
      onRefresh: () => undefined,
    }),
  );
  expect(html).toContain("เริ่มใช้งานและตรวจความพร้อม");
  expect(html).toContain("3");
  for (const step of steps) expect(html).toContain(step.title);
  expect(html).toContain('href="#system-health"');
  expect(html).toContain('href="#facebook-status"');
  expect(html).toContain("พักอ่าน: พักตามเวลาที่ตั้ง");
  expect(html).toContain("มีงานส่งที่ยังรอสรุปผล");
  expect(html).toContain("การตรวจความพร้อมไม่เริ่มส่งคอมเมนต์");
  expect(html).toContain('href="/auto-comment"');
  expect(html).not.toContain('href="/getting-started"');
});
