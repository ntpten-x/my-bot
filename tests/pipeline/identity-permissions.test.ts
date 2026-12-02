import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_ROLES, effectivePermissions, memberPermissionsForVerifiedSubscription, OWNER_ROLE, PERMISSIONS, TENANT_FEATURES_READY, validatePermissions } from "../../src/lib/identity/permissions";
import { googleConfig, googleRequestAllowed, normalizeEmail } from "../../src/lib/identity/config";

afterEach(() => vi.unstubAllEnvs());
describe("permission catalog and safe rollout", () => {
  it.each(BUILTIN_ROLES)("validates the $name template", role => {
    expect(validatePermissions(role.permissions).length).toBe(role.permissions.length);
    expect(role.permissions.some(key => key.startsWith("platform."))).toBe(false);
    if (role.id === "builtin_member") expect(role.permissions).toContain("comments.control");
    else expect(role.permissions).not.toContain("comments.control");
    expect(role.permissions).not.toContain("summaries.send");
  });
  it("rejects wildcards, invented keys and missing read dependencies", () => {
    expect(() => validatePermissions(["*"])).toThrow();
    expect(() => validatePermissions(["owner"])).toThrow();
    expect(() => validatePermissions(["posts.delete"])).toThrow();
    expect(validatePermissions(["posts.read", "posts.delete", "posts.read"])).toEqual(["posts.delete", "posts.read"]);
  });
  it("never opens the legacy data plane through a role, status or environment flag", () => {
    vi.stubEnv("MULTI_USER_READY", "1");
    expect(TENANT_FEATURES_READY).toBe(false);
    expect(effectivePermissions({ isOwner: false, status: "active", permissions: PERMISSIONS.map(([key]) => key) })).toEqual([]);
    expect(effectivePermissions({ isOwner: false, status: "pending", permissions: ["posts.read"] })).toEqual([]);
  });
  it("keeps owner authority separate from the name or contents of a custom role", () => {
    expect(effectivePermissions({ isOwner: true, status: "active", permissions: [] })).toHaveLength(PERMISSIONS.length);
    expect(effectivePermissions({ isOwner: true, status: "suspended", permissions: [] })).toEqual([]);
    expect(effectivePermissions({ isOwner: true, status: "pending", permissions: [] })).toEqual([]);
  });
});

describe("verified member entitlement policy", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const base = {
    userId: "member-a", workspaceId: "workspace-a", workspaceStatus: "active", status: "active",
    permissions: OWNER_ROLE.permissions, now,
    subscription: { userId: "member-a", workspaceId: "workspace-a", planId: "pro" as const,
      status: "active" as const, activationSource: "verified_payment" as const,
      startsAt: new Date("2026-12-01T00:00:00Z"), endsAt: new Date("2026-12-31T00:00:00Z") },
  };
  it("requires the same active user and workspace and a verified active period", () => {
    expect(memberPermissionsForVerifiedSubscription(base)).toContain("comments.control");
    expect(memberPermissionsForVerifiedSubscription({ ...base, workspaceId: "workspace-b" })).toEqual([]);
    expect(memberPermissionsForVerifiedSubscription({ ...base, userId: "member-b" })).toEqual([]);
    expect(memberPermissionsForVerifiedSubscription({ ...base, workspaceStatus: "suspended" })).toEqual([]);
    expect(memberPermissionsForVerifiedSubscription({ ...base, status: "pending" })).toEqual([]);
    expect(memberPermissionsForVerifiedSubscription({ ...base, subscription: { ...base.subscription, status: "canceled" } })).toEqual([]);
    expect(memberPermissionsForVerifiedSubscription({ ...base, now: base.subscription.endsAt })).toEqual([]);
    expect(memberPermissionsForVerifiedSubscription({ ...base, subscription: null })).toEqual([]);
    expect(memberPermissionsForVerifiedSubscription({ ...base, subscription: { ...base.subscription, activationSource: "issued_trial" } })).toEqual([]);
  });
  it("intersects plan and role and requires explicit trial issuance", () => {
    const starter = memberPermissionsForVerifiedSubscription({ ...base, subscription: { ...base.subscription, planId: "starter" } });
    expect(starter).toContain("collector.ingest");
    expect(starter).not.toContain("comments.control");
    expect(starter.some(key => key.startsWith("platform."))).toBe(false);
    expect(memberPermissionsForVerifiedSubscription({ ...base, permissions: ["posts.read"] })).toEqual(["posts.read"]);
    expect(memberPermissionsForVerifiedSubscription({ ...base, subscription: { ...base.subscription, planId: "trial", activationSource: "issued_trial" } })).toContain("posts.read");
  });
});

describe("Google configuration", () => {
  const env = { GOOGLE_LOGIN_ENABLED: "1", GOOGLE_CLIENT_ID: "synthetic-client", GOOGLE_CLIENT_SECRET: "synthetic-secret",
    GOOGLE_OWNER_EMAIL: "Owner@Example.invalid", AUTH_URL: "http://localhost:8001" };
  it("is opt-in and fails closed with missing configuration", () => {
    expect(googleConfig({})).toBeNull();
    expect(googleConfig({ ...env, GOOGLE_CLIENT_SECRET: "" })).toBeNull();
    expect(googleConfig({ ...env, GOOGLE_OWNER_EMAIL: "" })).toBeNull();
    expect(googleConfig({ ...env, AUTH_URL: "" })).toBeNull();
  });
  it("uses the exact configured owner email, without Gmail alias normalization", () => {
    expect(googleConfig(env)?.ownerEmail).toBe("owner@example.invalid");
    expect(normalizeEmail(" A.B+tag@gmail.com ")).toBe("a.b+tag@gmail.com");
  });
  it("pins the exact callback and origin; rejects insecure public or credential-bearing URLs", () => {
    expect(googleConfig(env)?.callbackUrl).toBe("http://localhost:8001/api/auth/callback/google");
    expect(googleConfig({ ...env, GOOGLE_CALLBACK_URL: "https://evil.invalid/api/auth/callback/google" })).toBeNull();
    expect(googleConfig({ ...env, GOOGLE_CALLBACK_URL: "http://localhost:8001/other" })).toBeNull();
    expect(googleConfig({ ...env, AUTH_URL: "http://public.invalid" })).toBeNull();
    expect(googleConfig({ ...env, AUTH_URL: "https://user:pass@public.invalid" })).toBeNull();
    expect(googleConfig({ ...env, AUTH_URL: "https://public.invalid" })?.origin).toBe("https://public.invalid");
  });
  it("accepts the configured HTTPS origin behind a proxy without accepting another Host", () => {
    const config = googleConfig({ ...env, AUTH_URL: "https://app.example.invalid" })!;
    expect(googleRequestAllowed(new Request("https://app.example.invalid/api/auth/callback/google"), config)).toBe(true);
    expect(googleRequestAllowed(new Request("http://app.example.invalid/api/auth/callback/google", {
      headers: { host: "app.example.invalid", "x-forwarded-proto": "https" },
    }), config)).toBe(true);
    expect(googleRequestAllowed(new Request("http://evil.invalid/api/auth/callback/google", {
      headers: { host: "evil.invalid", "x-forwarded-proto": "https" },
    }), config)).toBe(false);
  });
});
