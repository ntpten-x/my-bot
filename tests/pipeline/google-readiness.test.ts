import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../../src/lib/prisma", () => ({ prisma: { $queryRaw: mock.query } }));
import { GET } from "../../src/app/api/auth/google/status/route";
const names = ["AccessRole", "RolePermission", "AppUser", "PersonalWorkspace", "UserIdentity", "IdentityState", "GoogleOAuthAttempt", "GoogleLoginChallenge", "MemberSession"];
beforeEach(() => {
  vi.resetAllMocks();
  for (const [key, value] of Object.entries({
    GOOGLE_LOGIN_ENABLED: "1", GOOGLE_CLIENT_ID: "synthetic-client", GOOGLE_CLIENT_SECRET: "synthetic-secret",
    GOOGLE_OWNER_EMAIL: "owner@example.invalid", AUTH_URL: "http://localhost:8001", GOOGLE_CALLBACK_URL: "", SECRET_STORE_DIRECTORY: "",
  })) vi.stubEnv(key, value);
});
afterEach(() => vi.unstubAllEnvs());
it("reproduces configured OAuth with missing identity tables and keeps the button disabled", async () => {
  mock.query.mockResolvedValue([]);
  expect(await (await GET()).json()).toEqual({ enabled: false });
});
it("requires all nine tables rather than just one", async () => {
  mock.query.mockResolvedValue(names.slice(1).map(name => ({ name })));
  expect(await (await GET()).json()).toEqual({ enabled: false });
  mock.query.mockResolvedValue(names.map(name => ({ name })));
  expect(await (await GET()).json()).toEqual({ enabled: true });
});
it("fails closed without exposing database errors or credentials", async () => {
  mock.query.mockRejectedValue(new Error("synthetic-private-database-error"));
  expect(await (await GET()).json()).toEqual({ enabled: false });
});
it("does not query the database when OAuth is disabled", async () => {
  vi.stubEnv("GOOGLE_LOGIN_ENABLED", "0");
  expect(await (await GET()).json()).toEqual({ enabled: false });
  expect(mock.query).not.toHaveBeenCalled();
});
