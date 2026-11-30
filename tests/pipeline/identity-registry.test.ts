import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(), owner: { findMany: vi.fn(), findUniqueOrThrow: vi.fn() },
    identityState: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
    userIdentity: { findUnique: vi.fn() },
    accessRole: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), upsert: vi.fn() },
    appUser: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    rolePermission: { deleteMany: vi.fn() }, memberSession: { deleteMany: vi.fn() },
    googleLoginChallenge: { deleteMany: vi.fn() }, personalWorkspace: { updateMany: vi.fn() },
  };
  return { tx, audit: vi.fn() };
});
vi.mock("../../src/lib/prisma", () => ({ prisma: { $transaction: (work: (tx: unknown) => unknown) => work(mock.tx) } }));
vi.mock("../../src/lib/security-audit", () => ({ appendSecurityAudit: mock.audit }));
import { deleteRole, registerGoogleIdentity, saveRole, setDefaultRole, updateUser } from "../../src/lib/identity/registry";

const state = { id: "platform", defaultRoleId: "member", ownerUserId: null, revision: 1 };
const owner = { id: "legacy-owner" };
const google = { subject: "synthetic-google-subject", email: "member@example.invalid", displayName: "Member" };
beforeEach(() => {
  vi.resetAllMocks();
  mock.tx.identityState.findUnique.mockResolvedValue({ ...state });
  mock.tx.userIdentity.findUnique.mockResolvedValue(null);
  mock.tx.owner.findMany.mockResolvedValue([owner]);
  mock.tx.accessRole.findUnique.mockResolvedValue({ id: "member", name: "Member", description: "", revision: 1, permissions: [] });
  mock.tx.accessRole.upsert.mockResolvedValue({ id: "builtin_owner", name: "Super Admin", revision: 1 });
  mock.tx.appUser.findUnique.mockResolvedValue(null);
  mock.tx.appUser.create.mockImplementation(async ({ data }) => ({ id: "new-user", authVersion: 1, ...data }));
});
it("registers ordinary Google accounts as pending with a private workspace and never a legacy owner session", async () => {
  const result = await registerGoogleIdentity(google, "owner@example.invalid");
  expect(result.isOwner).toBe(false);
  expect(result.owner).toBeNull();
  expect(result.user.status).toBe("pending");
  expect(mock.tx.appUser.create.mock.calls[0][0].data).toMatchObject({ roleId: "member", workspace: { create: { status: "pending" } } });
  expect(mock.tx.owner.findMany).not.toHaveBeenCalled();
  expect(mock.tx.identityState.update).not.toHaveBeenCalled();
});
it("binds only the configured verified email to the sole legacy owner", async () => {
  const result = await registerGoogleIdentity({ ...google, email: "Owner@Example.invalid" }, "owner@example.invalid");
  expect(result.isOwner).toBe(true);
  expect(result.user.legacyOwnerId).toBe(owner.id);
  expect(result.user.roleId).toBe("builtin_owner");
  expect(mock.tx.identityState.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ ownerUserId: "new-user" }) }));
});
it("never assigns the protected Super Admin role to other users or new registrations", async () => {
  await expect(setDefaultRole(owner.id, "builtin_owner", 1)).rejects.toMatchObject({ code: "protected" });
  await expect(updateUser(owner.id, "member-id", { revision: 1, roleId: "builtin_owner" })).rejects.toMatchObject({ code: "protected" });
  await expect(saveRole(owner.id, { id: "builtin_owner", revision: 1, name: "Super Admin", description: "", permissions: [] })).rejects.toMatchObject({ code: "protected" });
});
it("does not merge a different Google subject into an existing email", async () => {
  mock.tx.appUser.findUnique.mockResolvedValue({ id: "existing-user" });
  await expect(registerGoogleIdentity(google, "owner@example.invalid")).rejects.toMatchObject({ code: "identity" });
  expect(mock.tx.appUser.create).not.toHaveBeenCalled();
});
it("does not rebind an already pinned owner using email", async () => {
  mock.tx.identityState.findUnique.mockResolvedValue({ ...state, ownerUserId: "pinned-owner" });
  await expect(registerGoogleIdentity({ ...google, email: "owner@example.invalid" }, "owner@example.invalid")).rejects.toMatchObject({ code: "identity" });
});
it("cannot turn an existing Google member into owner by changing the configured email", async () => {
  mock.tx.userIdentity.findUnique.mockResolvedValue({ user: { id: "member-id", status: "pending", email: google.email } });
  mock.tx.appUser.update.mockResolvedValue({ id: "member-id", status: "pending" });
  const result = await registerGoogleIdentity(google, google.email);
  expect(result.isOwner).toBe(false);
  expect(mock.tx.identityState.update).not.toHaveBeenCalled();
});
it("rejects suspended accounts before creating credentials", async () => {
  mock.tx.userIdentity.findUnique.mockResolvedValue({ user: { id: "member-id", status: "suspended" } });
  await expect(registerGoogleIdentity(google, "owner@example.invalid")).rejects.toMatchObject({ code: "suspended" });
});
it("protects the owner against role/status/revocation changes", async () => {
  mock.tx.identityState.findUnique.mockResolvedValue({ ...state, ownerUserId: "owner-user" });
  mock.tx.appUser.findUnique.mockResolvedValue({ id: "owner-user", legacyOwnerId: owner.id, status: "active", revision: 1 });
  await expect(updateUser(owner.id, "owner-user", { revision: 1, status: "suspended" })).rejects.toMatchObject({ code: "protected" });
  expect(mock.tx.appUser.update).not.toHaveBeenCalled();
});
it("rejects stale user and role revisions", async () => {
  mock.tx.appUser.findUnique.mockResolvedValue({ id: "member-id", legacyOwnerId: null, revision: 2 });
  await expect(updateUser(owner.id, "member-id", { revision: 1, status: "active" })).rejects.toMatchObject({ code: "conflict" });
  await expect(saveRole(owner.id, { id: "member", revision: 2, name: "Member", description: "", permissions: [] })).rejects.toMatchObject({ code: "conflict" });
});
it("cannot delete a protected, assigned or default role", async () => {
  mock.tx.accessRole.findUnique.mockResolvedValue({ id: "member", revision: 1, protected: false, _count: { users: 0 } });
  await expect(deleteRole(owner.id, "member", 1)).rejects.toMatchObject({ code: "in_use" });
  mock.tx.accessRole.findUnique.mockResolvedValue({ id: "custom", revision: 1, protected: false, _count: { users: 1 } });
  await expect(deleteRole(owner.id, "custom", 1)).rejects.toMatchObject({ code: "in_use" });
});
it("checks the default-role revision and revokes member sessions after a role change", async () => {
  await expect(setDefaultRole(owner.id, "member", 2)).rejects.toMatchObject({ code: "conflict" });
  await saveRole(owner.id, { id: "member", revision: 1, name: "Member", description: "updated", permissions: ["posts.read"] });
  expect(mock.tx.memberSession.deleteMany).toHaveBeenCalledWith({ where: { user: { roleId: "member" } } });
  expect(mock.tx.appUser.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { roleId: "member", legacyOwnerId: null } }));
  expect(mock.audit).toHaveBeenCalledWith("identity.role_changed", owner.id, expect.any(String), mock.tx);
});
it("keeps sessions and revisions when a role save changes nothing", async () => {
  await saveRole(owner.id, { id: "member", revision: 1, name: "Member", description: "", permissions: [] });
  expect(mock.tx.accessRole.update).not.toHaveBeenCalled();
  expect(mock.tx.rolePermission.deleteMany).not.toHaveBeenCalled();
  expect(mock.tx.memberSession.deleteMany).not.toHaveBeenCalled();
  expect(mock.audit).not.toHaveBeenCalled();
});
it("keeps a member session when an account update changes nothing, but honors explicit revoke", async () => {
  mock.tx.appUser.findUnique.mockResolvedValue({ id: "member-id", legacyOwnerId: null, revision: 1, roleId: "member", status: "active" });
  await updateUser(owner.id, "member-id", { revision: 1, status: "active", roleId: "member" });
  expect(mock.tx.appUser.update).not.toHaveBeenCalled();
  expect(mock.tx.memberSession.deleteMany).not.toHaveBeenCalled();
  await updateUser(owner.id, "member-id", { revision: 1, revoke: true });
  expect(mock.tx.memberSession.deleteMany).toHaveBeenCalledWith({ where: { userId: "member-id" } });
});
it("activating a member leaves their workspace locked pending tenant isolation", async () => {
  mock.tx.appUser.findUnique.mockResolvedValue({ id: "member-id", legacyOwnerId: null, revision: 1 });
  await updateUser(owner.id, "member-id", { revision: 1, status: "active", roleId: "member" });
  expect(mock.tx.personalWorkspace.updateMany).toHaveBeenCalledWith({ where: { ownerUserId: "member-id" }, data: { status: "pending" } });
  expect(mock.tx.memberSession.deleteMany).toHaveBeenCalledWith({ where: { userId: "member-id" } });
});
