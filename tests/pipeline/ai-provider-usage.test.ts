// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../src/components/api", () => ({ api: mocks.request }));
import { AiProviderUsage } from "../../src/components/ai-provider-usage";

let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  mocks.request.mockResolvedValue({ providers: [] });
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("pauses the AI provider poll while hidden and refreshes when visible again", async () => {
  await act(async () => root.render(React.createElement(AiProviderUsage)));
  expect(mocks.request).toHaveBeenCalledTimes(1);

  await act(async () => {
    vi.advanceTimersByTime(30_000);
    await Promise.resolve();
  });
  expect(mocks.request).toHaveBeenCalledTimes(2);

  await act(async () => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(30_000);
    await Promise.resolve();
  });
  expect(mocks.request).toHaveBeenCalledTimes(2);

  await act(async () => {
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
  });
  expect(mocks.request).toHaveBeenCalledTimes(3);
});
