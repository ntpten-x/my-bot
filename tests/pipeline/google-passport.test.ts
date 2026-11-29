import { createHash } from "node:crypto";
import { OAuth2 } from "oauth";
import { Strategy, type Profile } from "passport-google-oauth20";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  create: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn(),
}));
vi.mock("../../src/lib/prisma", () => ({ prisma: { googleOAuthAttempt: db } }));
import { googlePassport, GoogleStateStore, verifiedGoogleProfile } from "../../src/lib/identity/google-passport";
import { decryptSecret } from "../../src/lib/ai/secret-box";

const config = { clientId: "synthetic-client", clientSecret: "synthetic-secret", ownerEmail: "owner@example.invalid",
  origin: "http://localhost:8001", callbackUrl: "http://localhost:8001/api/auth/callback/google" };
const binding = "b".repeat(43);
const profile = { provider: "google", id: "12345", displayName: "Synthetic User",
  _json: { sub: "12345", email: "synthetic@example.invalid", email_verified: true } } as unknown as Profile;

beforeEach(() => {
  vi.stubEnv("AI_KEY_SECRET", "synthetic-google-passport-test-key-only");
  db.rows.clear();
  db.create.mockImplementation(async ({ data }) => { db.rows.set(data.stateHash, { ...data }); return data; });
  db.deleteMany.mockResolvedValue({ count: 0 });
  const match = (where: Record<string, unknown>) => {
    const row = db.rows.get(String(where.stateHash));
    return row && row.browserHash === where.browserHash && row.callbackUrl === where.callbackUrl && row.consumedAt == null
      && (row.expiresAt as Date).getTime() > Date.now() ? row : null;
  };
  db.findFirst.mockImplementation(async ({ where }) => match(where));
  db.updateMany.mockImplementation(async ({ where, data }) => { const row = match(where); if (!row) return { count: 0 }; Object.assign(row, data); return { count: 1 }; });
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllEnvs(); });

it("uses the real Passport Google strategy with PKCE S256, durable state and no Express session", async () => {
  const result = await googlePassport(new Request("http://localhost:8001/api/auth/google"), config, binding);
  expect(result.kind).toBe("redirect");
  if (result.kind !== "redirect") throw new Error("Missing redirect");
  const url = new URL(result.url);
  expect(url.origin).toBe("https://accounts.google.com");
  expect(url.searchParams.get("scope")).toBe("openid profile email");
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  expect(url.searchParams.get("redirect_uri")).toBe(config.callbackUrl);
  const row = [...db.rows.values()][0];
  const verifier = decryptSecret(String(row.verifierEnc));
  expect(url.searchParams.get("code_challenge")).toBe(createHash("sha256").update(verifier).digest("base64url"));
  expect(JSON.stringify(row)).not.toContain(verifier);
  expect(new GoogleStateStore(binding, config.callbackUrl).store.length).toBe(5);
  expect(new GoogleStateStore(binding, config.callbackUrl).verify.length).toBe(4);
});

it("exchanges a code only for the bound browser, consumes state once and supplies the PKCE verifier", async () => {
  const start = await googlePassport(new Request("http://localhost:8001/api/auth/google"), config, binding);
  if (start.kind !== "redirect") throw new Error("Missing redirect");
  const state = new URL(start.url).searchParams.get("state")!;
  const exchange = vi.spyOn(OAuth2.prototype, "getOAuthAccessToken").mockImplementation((_code, _params, done) => done(null, "synthetic-access-token", "", {}));
  vi.spyOn(Strategy.prototype, "userProfile").mockImplementation((_token, done) => done(null, profile));
  const request = new Request(`${config.callbackUrl}?code=synthetic-code&state=${state}`);
  await expect(googlePassport(request, config, "c".repeat(43))).rejects.toMatchObject({ code: "state" });
  expect(exchange).not.toHaveBeenCalled();
  const result = await googlePassport(request, config, binding);
  expect(result).toEqual({ kind: "profile", profile: { subject: "12345", email: "synthetic@example.invalid", displayName: "Synthetic User" } });
  expect(exchange.mock.calls[0][1]).toMatchObject({ grant_type: "authorization_code", redirect_uri: config.callbackUrl, code_verifier: expect.any(String) });
  await expect(googlePassport(request, config, binding)).rejects.toMatchObject({ code: "state" });
  expect(exchange).toHaveBeenCalledTimes(1);
});

it("rejects expired or concurrent replayed state before contacting Google", async () => {
  const start = await googlePassport(new Request("http://localhost:8001/api/auth/google"), config, binding);
  if (start.kind !== "redirect") throw new Error("Missing redirect");
  const state = new URL(start.url).searchParams.get("state")!;
  const row = [...db.rows.values()][0];
  row.expiresAt = new Date(Date.now() - 1);
  const exchange = vi.spyOn(OAuth2.prototype, "getOAuthAccessToken");
  await expect(googlePassport(new Request(`${config.callbackUrl}?code=synthetic&state=${state}`), config, binding)).rejects.toMatchObject({ code: "state" });
  expect(exchange).not.toHaveBeenCalled();
});

it("accepts only server-fetched Google profiles with verified email and a matching stable subject", () => {
  expect(verifiedGoogleProfile(profile).subject).toBe("12345");
  expect(() => verifiedGoogleProfile({ ...profile, _json: { ...profile._json, email_verified: false } })).toThrow();
  expect(() => verifiedGoogleProfile({ ...profile, id: "other-subject" })).toThrow();
  expect(() => verifiedGoogleProfile({ ...profile, provider: "other" } as unknown as Profile)).toThrow();
});
