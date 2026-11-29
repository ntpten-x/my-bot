import { NextResponse } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  check: vi.fn(), record: vi.fn(), consume: vi.fn(), finish: vi.fn(),
}));
vi.mock("../../src/lib/prisma", () => ({ prisma: {} }));
vi.mock("../../src/lib/auth-request", () => ({ authMutationError: () => null }));
vi.mock("../../src/lib/auth-rate", () => ({ authRateError: () => null, requestIdentity: () => "synthetic-client" }));
vi.mock("../../src/lib/login-guard", () => ({ checkLogin: mock.check, recordLogin: mock.record }));
vi.mock("../../src/lib/login-guard-db", () => ({ dbGuardStore: {} }));
vi.mock("../../src/lib/identity/config", () => ({
  googleConfig: () => ({ origin: "http://localhost:8001" }), googleRequestAllowed: () => true,
  IdentityError: class extends Error {},
}));
vi.mock("../../src/lib/identity/google-login", () => ({
  GOOGLE_MFA_COOKIE: "mybot_google_mfa", consumeGoogleChallenge: mock.consume, finishGoogleOwnerLogin: mock.finish,
}));
import { POST } from "../../src/app/api/auth/google/mfa/route";
const request = (cookie = true) => new Request("http://localhost:8001/api/auth/google/mfa", {
  method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie: "mybot_google_mfa=gmf_" + "a".repeat(43) } : {}) },
  body: JSON.stringify({ code: "123456" }),
});
beforeEach(() => {
  vi.resetAllMocks();
  mock.check.mockResolvedValue(0);
  mock.consume.mockResolvedValue(null);
});
it("denies absent challenges before database/brute-force work", async () => {
  expect((await POST(request(false))).status).toBe(401);
  expect(mock.check).not.toHaveBeenCalled();
  expect(mock.consume).not.toHaveBeenCalled();
});
it("honors the durable per-client lock across fresh Google challenges", async () => {
  mock.check.mockResolvedValue(60000);
  const response = await POST(request());
  expect(response.status).toBe(429);
  expect(response.headers.get("retry-after")).toBe("60");
  expect(mock.check).toHaveBeenCalledWith({}, "google-mfa:synthetic-client", expect.any(Date), { global: false });
  expect(mock.consume).not.toHaveBeenCalled();
});
it("records invalid second factors without globally locking the owner", async () => {
  expect((await POST(request())).status).toBe(401);
  expect(mock.record).toHaveBeenCalledWith({}, "google-mfa:synthetic-client", false, expect.any(Date), { global: false });
  expect(mock.finish).not.toHaveBeenCalled();
});
it("only copies the session cookies after proof succeeds and clears that client's guard", async () => {
  mock.consume.mockResolvedValue({ owner: { id: "owner" }, user: { id: "user" }, proof: { version: 1 } });
  const redirect = NextResponse.redirect("http://localhost:8001/feed");
  redirect.cookies.set("mybot_session", "synthetic-session", { httpOnly: true });
  mock.finish.mockResolvedValue(redirect);
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(response.cookies.get("mybot_session")?.httpOnly).toBe(true);
  expect(mock.record).toHaveBeenCalledWith({}, "google-mfa:synthetic-client", true, expect.any(Date), { global: false });
  expect(await response.json()).toEqual({ ok: true, redirect: "/feed" });
});
