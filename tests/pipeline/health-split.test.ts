import { describe, expect, it, vi } from "vitest";
vi.mock("../../src/lib/public-health-server", () => ({
  healthResponse: async () => Response.json({ status: "ok", version: "test", checks: {} }),
}));
import { GET as live, HEAD as liveHead } from "../../src/app/api/health/live/route";
import { GET as ready } from "../../src/app/api/health/ready/route";

describe("health liveness and readiness split", () => {
  it("keeps liveness independent of database and worker checks", async () => {
    const response = live();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, version: expect.any(String) });
    expect(liveHead().status).toBe(200);
  });

  it("keeps the existing readiness contract on the new alias", async () => {
    const response = await ready();
    const body = await response.json();
    expect([200, 503]).toContain(response.status);
    expect(body).toMatchObject({ status: expect.any(String), version: expect.any(String), checks: expect.any(Object) });
  });
});
