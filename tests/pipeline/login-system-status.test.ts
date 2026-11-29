// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { SystemStatus } from "../../src/app/login/system-status";

vi.mock("../../src/app/login/login.module.css", () => ({ default: {} }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function renderStatus(response: () => Promise<Response>) {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const fetchMock = vi.fn(response);
  vi.stubGlobal("fetch", fetchMock);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(SystemStatus)));
  return { container, root, fetchMock };
}

it("does not claim readiness before public health responds and aborts on unmount", async () => {
  const { container, root, fetchMock } = await renderStatus(() => new Promise(() => undefined));
  try {
    expect(container.querySelector('[role="status"]')?.getAttribute("data-state")).toBe("checking");
    expect(container.textContent).not.toContain("ระบบพร้อมใช้งาน");
  } finally {
    await act(async () => root.unmount());
    const options = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0][1];
    expect(options.signal?.aborted).toBe(true);
    container.remove();
  }
});

it.each([
  { ok: true, status: 200, state: "ready" },
  { ok: false, status: 200, state: "unavailable" },
  { ok: true, status: 503, state: "unavailable" },
  { ok: undefined, status: 200, state: "unavailable" },
])("uses actual public health: %j", async ({ ok, status, state }) => {
  const { container, root, fetchMock } = await renderStatus(async () => Response.json({ ok }, { status }));
  try {
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/health", expect.objectContaining({ cache: "no-store" }));
    expect(container.querySelector('[role="status"]')?.getAttribute("data-state")).toBe(state);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("reports connection failures without blocking the form", async () => {
  const { container, root } = await renderStatus(async () => { throw new Error("offline"); });
  try {
    expect(container.textContent).toContain("ไม่สามารถเชื่อมต่อระบบ");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("refreshes availability, handles offline/online, and clears timers", async () => {
  vi.useFakeTimers();
  const { container, root, fetchMock } = await renderStatus(async () => Response.json({ ok: true }));
  try {
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(async () => window.dispatchEvent(new Event("offline")));
    expect(container.querySelector('[role="status"]')?.getAttribute("data-state")).toBe("unavailable");
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(container.querySelector('[role="status"]')?.getAttribute("data-state")).toBe("ready");
  } finally {
    await act(async () => root.unmount());
    expect(vi.getTimerCount()).toBe(0);
    container.remove();
  }
});

it("stops claiming readiness when the health request times out", async () => {
  vi.useFakeTimers();
  const { container, root } = await renderStatus(() => new Promise((_, reject) => {
    // The stub observes the same abort behavior as the browser fetch implementation.
    queueMicrotask(() => {
      const call = vi.mocked(fetch).mock.calls.at(-1)!;
      call[1]!.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    });
  }));
  try {
    await act(async () => vi.advanceTimersByTimeAsync(8000));
    expect(container.querySelector('[role="status"]')?.getAttribute("data-state")).toBe("unavailable");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
