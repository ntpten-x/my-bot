import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  memberSession: { findUnique: vi.fn(), updateMany: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
}));
vi.mock("../../src/lib/prisma", () => ({ prisma: db }));
import { getMemberSession, isMemberCredential, MEMBER_COOKIE } from "../../src/lib/identity/member-session";
import { validSessionToken } from "../../src/lib/auth";
const credential = "mbr_" + "a".repeat(43);
const request = () => new Request("http://localhost:8001/api/account/me", { headers: { cookie: `${MEMBER_COOKIE}=${credential}` } });
const now = new Date();
beforeEach(() => {
  vi.clearAllMocks();
  db.memberSession.findUnique.mockResolvedValue({ userId: "u", tokenHash: "h", authVersion: 1,
    expiresAt: new Date(Date.now() + 60000), createdAt: now, lastSeenAt: now,
    user: { authVersion: 1, status: "active", email: "member@example.invalid", displayName: "Member",
      workspace: { id: "private-workspace" }, role: { name: "Admin", permissions: [{ permissionKey: "platform.users.manage" }] } },
  });
});
it("uses credentials that cannot pass the existing owner's cookie/token verifier", () => {
  expect(isMemberCredential(credential)).toBe(true);
  expect(validSessionToken(credential)).toBe(false);
  expect(isMemberCredential("a".repeat(64) + "." + "a".repeat(64))).toBe(false);
});
it("does not query the registry for legacy sessions or missing member cookies", async () => {
  expect(await getMemberSession(new Request("http://localhost:8001/account"))).toBeNull();
  expect(db.memberSession.findUnique).not.toHaveBeenCalled();
});
it("provides only registration-account access even for a custom role named Admin", async () => {
  const session = await getMemberSession(request());
  expect(session?.workspaceId).toBe("private-workspace");
  expect(session?.permissions).toEqual([]);
  expect(session?.assignedPermissions).toEqual(["platform.users.manage"]);
});
it.each(["suspended", "version", "expired", "idle"])("rejects %s credentials on the next request", async reason => {
  const row = await db.memberSession.findUnique();
  if (reason === "suspended") row.user.status = "suspended";
  if (reason === "version") row.user.authVersion = 2;
  if (reason === "expired") row.expiresAt = new Date(0);
  if (reason === "idle") row.lastSeenAt = new Date(Date.now() - 31 * 60000);
  db.memberSession.findUnique.mockResolvedValue(row);
  expect(await getMemberSession(request())).toBeNull();
});
