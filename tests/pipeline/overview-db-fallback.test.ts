import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: vi.fn().mockRejectedValue(new Error("offline")),
  settings: vi.fn().mockRejectedValue(new Error("offline")),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query } }));
vi.mock("@/lib/settings", () => ({ getSettings: mocks.settings }));

it("collector returns a database failure board when the probe fails before settings", async () => {
  const { collectSystemOverview } = await import("@/lib/system-overview");
  const result = await collectSystemOverview();
  expect(result.overall).toBe("bad");
  expect(result.sections[0].checks[0].key).toBe("db");
  expect(mocks.settings).not.toHaveBeenCalled();
});
