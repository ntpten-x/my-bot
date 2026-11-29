import { execFileSync } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const helper = process.getBuiltinModule("node:module").createRequire(`${process.cwd()}/package.json`)("./tests/helpers/pg-test-db.cjs");
  const result = helper.setupTestDatabase("test_identity");
  process.env.AI_KEY_SECRET = "synthetic-identity-database-key-only";
  process.env.SECURITY_AUDIT_KEY = "synthetic-identity-audit-key-only";
  process.env.SESSION_SIGNING_KEY = "synthetic-identity-session-key-only";
  process.env.SECRET_STORE_DIRECTORY = "";
  process.env.SECURITY_AUDIT_PREVIOUS_KEYS = "[]";
  return { ...result, drop: helper.dropTestSchema };
});
const browser = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({
  get: (name: string) => name === "mybot_session" && browser.token ? { value: browser.token } : undefined,
}) }));
import { prisma } from "../../src/lib/prisma";
import { createSession, getSession, validSessionToken } from "../../src/lib/auth";
import { authed } from "../../src/lib/guard";
import { createMemberSession, getMemberSession, MEMBER_COOKIE } from "../../src/lib/identity/member-session";
import { registerGoogleIdentity, saveRole, updateUser } from "../../src/lib/identity/registry";
import { consumeGoogleChallenge, createGoogleChallenge } from "../../src/lib/identity/google-login";
import { encryptSecret } from "../../src/lib/ai/secret-box";
import { ownerTotp } from "../../src/lib/mfa";
import { restoreDatabase, snapshotDatabase } from "../../src/lib/backup-format";
import { verifySecurityAudit } from "../../src/lib/security-audit";

const ownerEmail = "owner@example.invalid";
const ownerProfile = { subject: "synthetic-owner-subject", email: ownerEmail, displayName: "Synthetic Owner" };
const memberProfile = { subject: "synthetic-member-subject", email: "member@example.invalid", displayName: "Synthetic Member" };
beforeAll(() => {
  if (fixture.enabled) execFileSync(process.execPath, [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"], { stdio: "pipe" });
}, 180000);
beforeEach(async () => {
  if (!fixture.enabled) return;
  browser.token = "";
  await prisma.googleLoginChallenge.deleteMany();
  await prisma.memberSession.deleteMany();
  await prisma.googleOAuthAttempt.deleteMany();
  await prisma.identityState.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.userIdentity.deleteMany();
  await prisma.personalWorkspace.deleteMany();
  await prisma.appUser.deleteMany();
  await prisma.accessRole.deleteMany();
  await prisma.session.deleteMany();
  await prisma.owner.deleteMany();
  // The real audit trigger is append-only. Keep the chain across test cases;
  // dropping the disposable test_* schema is the only cleanup of audit rows.
  await prisma.owner.create({ data: { id: "synthetic-legacy-owner", username: "synthetic-owner", passwordHash: "synthetic-non-password-hash" } });
});
afterAll(async () => {
  if (fixture.enabled) { await fixture.drop(prisma, fixture.schema); await prisma.$disconnect(); }
});

describe.skipIf(!fixture.enabled)("Google identity foundation on disposable PostgreSQL", () => {
  it("applies RLS to every new identity table in the migrated schema", async () => {
    const names = ["AccessRole", "RolePermission", "AppUser", "PersonalWorkspace", "UserIdentity", "IdentityState", "GoogleOAuthAttempt", "GoogleLoginChallenge", "MemberSession"];
    const tables = await prisma.$queryRaw<{ name: string; enabled: boolean }[]>`
      SELECT c.relname AS name, c.relrowsecurity AS enabled
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ${fixture.schema} AND c.relname = ANY(${names}::text[])
    `;
    expect(tables).toHaveLength(names.length);
    expect(tables.every(table => table.enabled)).toBe(true);
  });
  it("serializes concurrent registration without duplicate users, workspaces or identities", async () => {
    const [a, b] = await Promise.all([
      registerGoogleIdentity(memberProfile, ownerEmail), registerGoogleIdentity(memberProfile, ownerEmail),
    ]);
    expect(a.user.id).toBe(b.user.id);
    expect(await prisma.appUser.count()).toBe(1);
    expect(await prisma.personalWorkspace.count()).toBe(1);
    expect(await prisma.userIdentity.count()).toBe(1);
    expect((await prisma.identityState.findUniqueOrThrow({ where: { id: "platform" } })).ownerUserId).toBeNull();
  });
  it("pins the configured owner, keeps every member out of owner sessions, and preserves audit signatures", async () => {
    const member = await registerGoogleIdentity(memberProfile, ownerEmail);
    const owner = await registerGoogleIdentity(ownerProfile, ownerEmail);
    expect(owner.isOwner).toBe(true);
    expect(owner.user.roleId).toBe("builtin_owner");
    expect(member.user.legacyOwnerId).toBeNull();
    const token = await createMemberSession(member.user.id, member.user.authVersion);
    expect(validSessionToken(token)).toBe(false);
    expect(await prisma.session.count()).toBe(0);
    const session = await getMemberSession(new Request("http://localhost:8001/account", { headers: { cookie: `${MEMBER_COOKIE}=${token}` } }));
    expect(session?.workspaceId).not.toBeNull();
    expect(session?.permissions).toEqual([]);
    await expect(createSession(owner.owner!.id, owner.owner!.passwordHash, undefined, {
      userId: member.user.id, authVersion: member.user.authVersion, ownerVersion: owner.owner!.authVersion,
    })).rejects.toThrow(/identity changed/);
    expect(await prisma.session.count()).toBe(0);
    expect((await verifySecurityAudit()).valid).toBe(true);
  });
  it("protects owner state, invalidates stale role writes and revokes member credentials", async () => {
    const owner = await registerGoogleIdentity(ownerProfile, ownerEmail);
    const member = await registerGoogleIdentity(memberProfile, ownerEmail);
    await expect(updateUser(owner.owner!.id, owner.user.id, { revision: 1, status: "suspended" })).rejects.toMatchObject({ code: "protected" });
    const role = await saveRole(owner.owner!.id, { name: "Synthetic Reader", description: "", permissions: ["posts.read"] });
    const attempts = await Promise.allSettled([
      saveRole(owner.owner!.id, { id: role.id, revision: 1, name: "Synthetic Reader", description: "one", permissions: ["posts.read"] }),
      saveRole(owner.owner!.id, { id: role.id, revision: 1, name: "Synthetic Reader", description: "two", permissions: ["posts.read"] }),
    ]);
    expect(attempts.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const token = await createMemberSession(member.user.id, member.user.authVersion);
    await updateUser(owner.owner!.id, member.user.id, { revision: 1, status: "active", roleId: role.id });
    expect(await getMemberSession(new Request("http://localhost:8001/account", { headers: { cookie: `${MEMBER_COOKIE}=${token}` } }))).toBeNull();
    expect((await prisma.personalWorkspace.findUniqueOrThrow({ where: { ownerUserId: member.user.id } })).status).toBe("pending");
    const updated = await prisma.appUser.findUniqueOrThrow({ where: { id: member.user.id } });
    await updateUser(owner.owner!.id, member.user.id, { revision: updated.revision, status: "suspended" });
    await expect(createMemberSession(member.user.id, updated.authVersion)).rejects.toMatchObject({ code: "suspended" });
  });
  it("preserves optional password TOTP and atomically consumes legacy Google MFA challenges", async () => {
    const secret = "JBSWY3DPEHPK3PXP"; // synthetic, never used outside this disposable database
    await prisma.owner.update({ where: { id: "synthetic-legacy-owner" }, data: { mfaSecret: encryptSecret(secret) } });
    const result = await registerGoogleIdentity(ownerProfile, ownerEmail);
    const token = await createGoogleChallenge(result.owner!, result.user);
    await expect(createSession(result.owner!.id, result.owner!.passwordHash)).rejects.toThrow(/Second factor/);
    const code = ownerTotp(secret, result.owner!.username).generate();
    const outcomes = await Promise.allSettled([consumeGoogleChallenge(token, code), consumeGoogleChallenge(token, code)]);
    const successful = outcomes.filter(outcome => outcome.status === "fulfilled" && outcome.value !== null);
    expect(successful).toHaveLength(1);
    const proof = successful[0];
    if (proof.status !== "fulfilled" || !proof.value) throw new Error("Missing proof");
    const session = await createSession(result.owner!.id, result.owner!.passwordHash, proof.value.proof, {
      userId: result.user.id, authVersion: result.user.authVersion, ownerVersion: result.owner!.authVersion,
    });
    expect(validSessionToken(session)).toBe(true);
  });
  it("uses signed Google identity sessions without local MFA, while fencing tampering, revocation and owner changes", async () => {
    const previous = { ready: process.env.SECURITY_RELEASE_READY, mfa: process.env.SECURITY_REQUIRE_MFA };
    process.env.SECURITY_RELEASE_READY = "1"; process.env.SECURITY_REQUIRE_MFA = "1";
    try {
      await prisma.owner.update({ where: { id: "synthetic-legacy-owner" }, data: { mfaSecret: encryptSecret("JBSWY3DPEHPK3PXP") } });
      const owner = await registerGoogleIdentity(ownerProfile, ownerEmail);
      const token = await createSession(owner.owner!.id, owner.owner!.passwordHash, undefined, {
        userId: owner.user.id, authVersion: owner.user.authVersion, ownerVersion: owner.owner!.authVersion,
      });
      expect(validSessionToken(token)).toBe(true);
      expect((await prisma.session.findFirstOrThrow()).mfaVerifiedAt).toBeNull();
      browser.token = token;
      expect(await getSession()).toMatchObject({ authenticationMethod: "google", mfaEnabled: true });
      expect((await authed({ recent: true })).error).toBeNull();
      const tampered = token.replace(":1:", ":2:");
      expect(validSessionToken(tampered)).toBe(false);
      browser.token = tampered;
      expect(await getSession()).toBeNull();
      browser.token = token;
      await prisma.appUser.update({ where: { id: owner.user.id }, data: { authVersion: { increment: 1 } } });
      expect(await getSession()).toBeNull();
      await prisma.appUser.update({ where: { id: owner.user.id }, data: { authVersion: owner.user.authVersion } });
      expect(await getSession()).not.toBeNull();
      await prisma.identityState.update({ where: { id: "platform" }, data: { ownerUserId: null } });
      expect(await getSession()).toBeNull();
      await expect(createSession(owner.owner!.id)).rejects.toThrow(/Second factor/);
    } finally {
      if (previous.ready === undefined) delete process.env.SECURITY_RELEASE_READY; else process.env.SECURITY_RELEASE_READY = previous.ready;
      if (previous.mfa === undefined) delete process.env.SECURITY_REQUIRE_MFA; else process.env.SECURITY_REQUIRE_MFA = previous.mfa;
    }
  });
  it("commits the five-attempt limit even when the second factor is invalid", async () => {
    await prisma.owner.update({ where: { id: "synthetic-legacy-owner" }, data: { mfaSecret: encryptSecret("JBSWY3DPEHPK3PXP") } });
    const result = await registerGoogleIdentity(ownerProfile, ownerEmail);
    const token = await createGoogleChallenge(result.owner!, result.user);
    for (let i = 0; i < 5; i++) expect(await consumeGoogleChallenge(token, "invalid-synthetic-code")).toBeNull();
    await expect(consumeGoogleChallenge(token, "invalid-synthetic-code")).rejects.toMatchObject({ code: "state" });
    expect(await prisma.session.count()).toBe(0);
  });
  it("cuts off existing password sessions while preserving a fenced Google session in Google-only mode", async () => {
    const result = await registerGoogleIdentity(ownerProfile, ownerEmail);
    const password = await createSession(result.owner!.id);
    const google = await createSession(result.owner!.id, result.owner!.passwordHash, undefined, {
      userId: result.user.id, authVersion: result.user.authVersion, ownerVersion: result.owner!.authVersion,
    });
    expect(await prisma.securityAudit.findFirst({ where: { actorId: result.owner!.id, event: "login.success", outcome: "google" } })).not.toBeNull();
    const previous = process.env.AUTH_MODE;
    process.env.AUTH_MODE = "google-only";
    try {
      browser.token = password; expect(await getSession()).toBeNull();
      browser.token = google; expect(await getSession()).toMatchObject({ authenticationMethod: "google" });
      await expect(createSession(result.owner!.id)).rejects.toThrow(/disabled/);
    } finally {
      if (previous === undefined) delete process.env.AUTH_MODE; else process.env.AUTH_MODE = previous;
    }
  });
  it("restores v3 identities/roles but never restores member sessions or activates tenant data", async () => {
    const owner = await registerGoogleIdentity(ownerProfile, ownerEmail);
    const member = await registerGoogleIdentity(memberProfile, ownerEmail);
    await createMemberSession(member.user.id, member.user.authVersion);
    const snapshot = JSON.parse(JSON.stringify(await snapshotDatabase(prisma)));
    expect(snapshot.version).toBe(3);
    expect(snapshot.tables.UserIdentity).toHaveLength(2);
    expect(snapshot.tables.MemberSession).toBeUndefined();
    await restoreDatabase(prisma, snapshot);
    expect(await prisma.memberSession.count()).toBe(0);
    expect((await prisma.appUser.findUniqueOrThrow({ where: { id: owner.user.id } })).status).toBe("active");
    expect((await prisma.appUser.findUniqueOrThrow({ where: { id: member.user.id } })).status).toBe("pending");
    expect((await prisma.identityState.findUniqueOrThrow({ where: { id: "platform" } })).ownerUserId).toBe(owner.user.id);
    expect((await verifySecurityAudit()).valid).toBe(true);
  });
});
