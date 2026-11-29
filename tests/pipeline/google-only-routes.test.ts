import { afterEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ database: vi.fn(() => { throw new Error("Password path touched database"); }) }));
vi.mock("../../src/lib/prisma", () => ({ prisma: new Proxy({}, { get: () => new Proxy({}, { get: () => mock.database }) }) }));
vi.mock("../../src/lib/auth-rate", () => ({ authRateError: () => null, requestIdentity: () => "synthetic" }));
vi.mock("../../src/lib/auth-request", () => ({ authMutationError: () => null }));
vi.mock("../../src/lib/guard", () => ({ authed: async () => ({ session: { ownerId: "owner", authenticationMethod: "google" }, error: null }) }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
const routes = [
  "../../src/app/api/auth/login/route.ts",
  "../../src/app/api/auth/reset-password/route.ts",
  "../../src/app/api/auth/setup/route.ts",
  "../../src/app/api/auth/change-password/route.ts",
  "../../src/app/api/auth/step-up/route.ts",
  "../../src/app/api/auth/mfa/route.ts",
];
it.each(routes)("closes the server-side password surface before credentials/database work: %s", async route => {
  vi.stubEnv("AUTH_MODE", "google-only");
  const handler = await import(route);
  const response = await handler.POST(new Request("http://localhost:8001/api/auth/test", {
    method: "POST", headers: { "content-type": "application/json" }, body: "{}",
  }));
  expect(response.status).toBe(403);
  expect((await response.json()).code).toBe("PASSWORD_AUTH_DISABLED");
  expect(mock.database).not.toHaveBeenCalled();
});
