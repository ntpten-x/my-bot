// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) =>
    React.createElement("a", { href, ...props }, children),
}));

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("runs a requested fresh check after a polling request already in flight", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let finishFirst!: (response: Response) => void;
  const first = new Promise<Response>(resolve => { finishFirst = resolve; });
  const fetchMock = vi.fn().mockReturnValueOnce(first).mockResolvedValue(Response.json({ generatedAt: "fresh" }));
  vi.stubGlobal("fetch", fetchMock);
  const { useSystemOverview } = await import("../../src/components/system-overview");
  let reload!: (fresh?: boolean) => Promise<void>;
  const Probe = () => { reload = useSystemOverview().reload; return null; };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(React.createElement(Probe)));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    let fresh!: Promise<void>;
    let sameFresh!: Promise<void>;
    await act(async () => { fresh = reload(true); sameFresh = reload(true); });
    expect(sameFresh).toBe(fresh);
    await act(async () => { finishFirst(Response.json({ generatedAt: "old" })); await fresh; });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe("/api/system/overview?fresh=1");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it("stops waiting when the overview request never responds", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
  }));
  vi.stubGlobal("fetch", fetchMock);
  const { useSystemOverview } = await import("../../src/components/system-overview");
  let error = "";
  const Probe = () => { error = useSystemOverview().error; return null; };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(React.createElement(Probe)));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toContain("หมดเวลา");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
