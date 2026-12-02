import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  passport: vi.fn(), register: vi.fn(), createSession: vi.fn(), destroySession: vi.fn(), memberSession: vi.fn(), revokeMember: vi.fn(), challenge: vi.fn(),
}));
vi.mock("../../src/lib/prisma", () => ({ prisma: {} }));
vi.mock("../../src/lib/auth-rate", () => ({ authRateError: () => null }));
vi.mock("../../src/lib/auth", () => ({
  SESSION_COOKIE: "mybot_session", createSession: mock.createSession, destroySession: mock.destroySession,
  cookieOptions: () => ({ httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 28800 }),
}));
vi.mock("../../src/lib/identity/google-passport", () => ({
  googlePassport: mock.passport, GOOGLE_BROWSER_COOKIE: "mybot_google_browser", GOOGLE_TTL_MS: 300000,
}));
vi.mock("../../src/lib/identity/registry", () => ({ registerGoogleIdentity: mock.register }));
vi.mock("../../src/lib/identity/member-session", async importOriginal => {
  const actual = await importOriginal<typeof import("../../src/lib/identity/member-session")>();
  return { ...actual, createMemberSession: mock.memberSession, revokeMemberSession: mock.revokeMember };
});
vi.mock("../../src/lib/identity/google-login", async importOriginal => {
  const actual = await importOriginal<typeof import("../../src/lib/identity/google-login")>();
  return { ...actual, createGoogleChallenge: mock.challenge };
});
import { GET } from "../../src/app/api/auth/callback/google/route";
import { IdentityError } from "../../src/lib/identity/config";
const request = () => new Request("http://localhost:8001/api/auth/callback/google?code=synthetic-code&state=synthetic-state", {
  headers: { cookie: "mybot_session=old-owner-cookie; mybot_google_browser=synthetic-browser-binding" },
});
const user = { id: "app-user", authVersion: 1 };
const owner = { id: "owner", authVersion: 1, passwordHash: "synthetic-hash", mfaSecret: null };
beforeEach(() => {
  vi.resetAllMocks();
  for (const [key, value] of Object.entries({
    GOOGLE_LOGIN_ENABLED: "1", GOOGLE_CLIENT_ID: "synthetic-client", GOOGLE_CLIENT_SECRET: "synthetic-secret",
    GOOGLE_OWNER_EMAIL: "owner@example.invalid", AUTH_URL: "http://localhost:8001", GOOGLE_CALLBACK_URL: "",
    SECRET_STORE_DIRECTORY: "", SECURITY_RELEASE_READY: "0",
  })) vi.stubEnv(key, value);
  mock.passport.mockResolvedValue({ kind: "profile", profile: { subject: "synthetic-subject", email: "member@example.invalid", displayName: "Member" } });
  mock.memberSession.mockResolvedValue("mbr_" + "a".repeat(43));
  mock.createSession.mockResolvedValue("synthetic-new-owner-session");
  mock.challenge.mockResolvedValue("gmf_" + "a".repeat(43));
});
afterEach(() => vi.unstubAllEnvs());
it("registers a member without an owner session and clears any prior owner cookie", async () => {
  mock.register.mockResolvedValue({ isOwner: false, owner: null, user });
  const response = await GET(request());
  expect(response.headers.get("location")).toBe("http://localhost:8001/account/preview?welcome=1");
  expect(response.cookies.get("mybot_session")?.value).toBe("");
  expect(response.cookies.get("mybot_member_session")?.value).toMatch(/^mbr_/);
  expect(mock.destroySession).toHaveBeenCalledOnce();
  expect(mock.createSession).not.toHaveBeenCalled();
});
it("logs the pinned Google owner in without a second local MFA challenge", async () => {
  mock.register.mockResolvedValue({ isOwner: true, owner: { ...owner, mfaSecret: "synthetic-encrypted-secret" }, user });
  const response = await GET(request());
  expect(response.headers.get("location")).toBe("http://localhost:8001/feed");
  expect(response.cookies.get("mybot_session")?.value).toBe("synthetic-new-owner-session");
  expect(response.cookies.get("mybot_google_mfa")?.value).toBe("");
  expect(mock.challenge).not.toHaveBeenCalled();
  expect(mock.createSession).toHaveBeenCalledWith("owner", "synthetic-hash", undefined, { userId: "app-user", authVersion: 1, ownerVersion: 1 });
});
it("does not force Google owners into local MFA enrollment in security-release mode", async () => {
  vi.stubEnv("SECURITY_RELEASE_READY", "1");
  vi.stubEnv("SECURITY_REQUIRE_MFA", "1");
  mock.register.mockResolvedValue({ isOwner: true, owner, user });
  expect((await GET(request())).headers.get("location")).toBe("http://localhost:8001/feed");
});
it("uses the existing owner's session creation with identity and auth-version fencing", async () => {
  mock.register.mockResolvedValue({ isOwner: true, owner, user });
  const response = await GET(request());
  expect(response.headers.get("location")).toBe("http://localhost:8001/feed");
  expect(mock.createSession).toHaveBeenCalledWith("owner", "synthetic-hash", undefined, { userId: "app-user", authVersion: 1, ownerVersion: 1 });
  expect(response.cookies.get("mybot_member_session")?.value).toBe("");
  expect(response.cookies.get("mybot_session")?.value).toBe("synthetic-new-owner-session");
});
it("rejects bad state without revoking an existing authenticated session", async () => {
  mock.passport.mockRejectedValue(new IdentityError("state", "synthetic invalid state"));
  const response = await GET(request());
  expect(response.headers.get("location")).toBe("http://localhost:8001/login?google_error=state");
  expect(mock.destroySession).not.toHaveBeenCalled();
  expect(mock.register).not.toHaveBeenCalled();
  expect(response.cookies.get("mybot_session")).toBeUndefined();
});
it("never returns raw provider errors, secrets or authorization codes", async () => {
  mock.passport.mockRejectedValue(new Error("synthetic-private-provider-error"));
  const response = await GET(request());
  expect(response.headers.get("location")).toBe("http://localhost:8001/login?google_error=failed");
  expect(await response.text()).not.toContain("synthetic-private-provider-error");
  expect(response.headers.get("location")).not.toContain("synthetic-code");
});
