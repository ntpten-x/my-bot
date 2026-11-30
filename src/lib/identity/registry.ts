import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { appendSecurityAudit } from "../security-audit";
import { BUILTIN_ROLES, OWNER_ROLE, TENANT_FEATURES_READY, validatePermissions } from "./permissions";
import { IdentityError, normalizeEmail } from "./config";

export type VerifiedGoogleUser = { subject: string; email: string; displayName: string };
type Tx = Prisma.TransactionClient;
async function identityLock(tx: Tx) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(71024, 12)`;
}

async function ensureIdentityRegistry(tx: Tx) {
  const existing = await tx.identityState.findUnique({ where: { id: "platform" } });
  if (existing) return existing;
  for (const role of BUILTIN_ROLES) {
    await tx.accessRole.create({ data: {
      id: role.id, name: role.name, description: role.description, protected: true,
      permissions: { create: validatePermissions(role.permissions).map(permissionKey => ({ permissionKey })) },
    } });
  }
  return tx.identityState.create({ data: { id: "platform", defaultRoleId: "builtin_member" } });
}

async function legacyOwner(tx: Tx) {
  const owners = await tx.owner.findMany({ take: 2 });
  if (owners.length !== 1) throw new IdentityError("setup", "ต้องตั้งค่าบัญชีเจ้าของเดิมให้เรียบร้อยก่อน", 409);
  return owners[0];
}

async function ensureOwnerRole(tx: Tx) {
  // Also handles an existing phase-1 registry on its next owner login.
  return tx.accessRole.upsert({
    where: { id: OWNER_ROLE.id }, update: {},
    create: { id: OWNER_ROLE.id, name: OWNER_ROLE.name, description: OWNER_ROLE.description, protected: true,
      permissions: { create: OWNER_ROLE.permissions.map(permissionKey => ({ permissionKey })) } },
  });
}

export async function registerGoogleIdentity(profile: VerifiedGoogleUser, ownerEmail: string) {
  const email = normalizeEmail(profile.email);
  return prisma.$transaction(async tx => {
    await identityLock(tx);
    const state = await ensureIdentityRegistry(tx);
    const existing = await tx.userIdentity.findUnique({
      where: { provider_subject: { provider: "google", subject: profile.subject } },
      include: { user: true },
    });
    if (existing) {
      if (existing.user.status === "suspended") throw new IdentityError("suspended", "บัญชีถูกระงับ", 403);
      const isOwner = state.ownerUserId === existing.user.id;
      if (isOwner && !existing.user.legacyOwnerId) throw new IdentityError("setup", "ต้องตรวจสอบการผูกบัญชีเจ้าของหลัง Restore", 409);
      const user = await tx.appUser.update({
        where: { id: existing.user.id },
        data: { displayName: profile.displayName, lastLoginAt: new Date(),
          ...(isOwner ? { roleId: (await ensureOwnerRole(tx)).id } : {}) },
      });
      return { user, isOwner, owner: isOwner ? await tx.owner.findUniqueOrThrow({ where: { id: user.legacyOwnerId! } }) : null };
    }
    // Email is NOT an account-linking mechanism. A new subject cannot take over
    // a previously registered user, even when Google's verified email matches.
    if (await tx.appUser.findUnique({ where: { email } })) {
      throw new IdentityError("identity", "อีเมลนี้ผูกกับบัญชีอื่นแล้ว", 409);
    }
    const ownerCandidate = email === normalizeEmail(ownerEmail);
    if (ownerCandidate && state.ownerUserId) throw new IdentityError("identity", "บัญชีเจ้าของถูกผูกไว้แล้ว", 409);
    const owner = ownerCandidate ? await legacyOwner(tx) : null;
    const role = owner ? await ensureOwnerRole(tx) : await tx.accessRole.findUnique({ where: { id: state.defaultRoleId } });
    if (!role) throw new IdentityError("setup", "ยังไม่มีบทบาทเริ่มต้นที่ใช้งานได้", 409);
    const user = await tx.appUser.create({ data: {
      email, displayName: profile.displayName, roleId: role.id,
      status: owner ? "active" : "pending", legacyOwnerId: owner?.id,
      lastLoginAt: new Date(),
      identities: { create: { provider: "google", subject: profile.subject, verifiedEmail: email } },
      workspace: { create: { status: "pending" } },
    } });
    if (owner) {
      await tx.identityState.update({ where: { id: "platform" }, data: { ownerUserId: user.id, revision: { increment: 1 } } });
    }
    await appendSecurityAudit("identity.registered", user.id, owner ? "owner_bound" : "pending", tx);
    return { user, isOwner: Boolean(owner), owner };
  });
}

async function asLegacyAdmin<T>(ownerId: string, work: (tx: Tx, state: Awaited<ReturnType<typeof ensureIdentityRegistry>>) => Promise<T>) {
  return prisma.$transaction(async tx => {
    await identityLock(tx);
    const owner = await legacyOwner(tx);
    if (owner.id !== ownerId) throw new IdentityError("forbidden", "เฉพาะเจ้าของระบบเท่านั้น", 403);
    const state = await ensureIdentityRegistry(tx);
    if (state.ownerUserId) {
      const bound = await tx.appUser.findUnique({ where: { id: state.ownerUserId } });
      if (!bound || bound.legacyOwnerId !== ownerId || bound.status !== "active") throw new IdentityError("forbidden", "การผูกบัญชีเจ้าของไม่ถูกต้อง", 403);
    }
    return work(tx, state);
  });
}

export async function listIdentityAdmin(ownerId: string, query = "", page = 1, filters: { roleId?: string; status?: "pending" | "active" | "suspended" } = {}) {
  // Reads do not need the advisory lock used by identity writes. An interactive
  // transaction pins these independent queries to one pooler connection and
  // makes every page load wait behind a Google login or role change.
  const [owners, state] = await Promise.all([
    prisma.owner.findMany({ take: 2, select: { id: true } }),
    prisma.identityState.findUnique({ where: { id: "platform" } }),
  ]);
  if (owners.length !== 1) throw new IdentityError("setup", "ต้องตั้งค่าบัญชีเจ้าของเดิมให้เรียบร้อยก่อน", 409);
  if (owners[0].id !== ownerId) throw new IdentityError("forbidden", "เฉพาะเจ้าของระบบเท่านั้น", 403);
  if (!state) {
    // First use still creates the protected roles under the writer lock.
    await asLegacyAdmin(ownerId, async () => undefined);
    return listIdentityAdmin(ownerId, query, page, filters);
  }
  if (state.ownerUserId) {
    const bound = await prisma.appUser.findUnique({
      where: { id: state.ownerUserId }, select: { legacyOwnerId: true, status: true },
    });
    if (!bound || bound.legacyOwnerId !== ownerId || bound.status !== "active") {
      throw new IdentityError("forbidden", "การผูกบัญชีเจ้าของไม่ถูกต้อง", 403);
    }
  }
  const where: Prisma.AppUserWhereInput = {
    ...(query ? { OR: [{ email: { contains: query, mode: "insensitive" as const } }, { displayName: { contains: query, mode: "insensitive" as const } }] } : {}),
    ...(filters.roleId ? { roleId: filters.roleId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  };
  const [users, total, roles, statusCounts] = await Promise.all([
    prisma.appUser.findMany({ where, skip: (page - 1) * 30, take: 30, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: { id: true, email: true, displayName: true, status: true, revision: true, roleId: true, createdAt: true, lastLoginAt: true } }),
    prisma.appUser.count({ where }),
    prisma.accessRole.findMany({ orderBy: [{ protected: "desc" }, { name: "asc" }], include: {
      permissions: { orderBy: { permissionKey: "asc" } }, _count: { select: { users: true } },
    } }),
    prisma.appUser.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const summary = { pending: 0, active: 0, suspended: 0 };
  for (const row of statusCounts) {
    if (row.status === "pending" || row.status === "active" || row.status === "suspended") summary[row.status] = row._count._all;
  }
  return {
    users: users.map(user => ({ ...user, isOwner: user.id === state.ownerUserId })),
    total, summary: { ...summary, total: summary.pending + summary.active + summary.suspended }, roles: roles.map(role => ({
      id: role.id, name: role.name, description: role.description, revision: role.revision,
      protected: role.protected, userCount: role._count.users, permissions: role.permissions.map(item => item.permissionKey),
    })),
    state: { revision: state.revision, defaultRoleId: state.defaultRoleId },
    tenantFeaturesReady: TENANT_FEATURES_READY,
  };
}

type RoleWrite = { id?: string; revision?: number; name: string; description: string; permissions: string[] };
export async function saveRole(ownerId: string, input: RoleWrite) {
  if (input.id === OWNER_ROLE.id) throw new IdentityError("protected", "บทบาทเจ้าของระบบมีสิทธิ์สูงสุดและแก้ไขไม่ได้", 403);
  const permissions = validatePermissions(input.permissions);
  const permissionSet = new Set<string>(permissions);
  return asLegacyAdmin(ownerId, async tx => {
    const existing = input.id ? await tx.accessRole.findUnique({ where: { id: input.id }, include: { permissions: true } }) : null;
    if (input.id && !existing) throw new IdentityError("missing", "ไม่พบบทบาท", 404);
    if (existing && existing.revision !== input.revision) throw new IdentityError("conflict", "บทบาทถูกแก้ไขแล้ว กรุณาโหลดใหม่", 409);
    if (existing?.protected && input.name !== existing.name) throw new IdentityError("protected", "เปลี่ยนชื่อบทบาทตั้งต้นไม่ได้ ให้ทำสำเนาแทน", 400);
    const duplicate = await tx.accessRole.findUnique({ where: { name: input.name } });
    if (duplicate && duplicate.id !== input.id) throw new IdentityError("duplicate", "ชื่อบทบาทนี้มีอยู่แล้ว", 409);
    if (existing && existing.name === input.name && existing.description === input.description &&
      existing.permissions.length === permissions.length &&
      existing.permissions.every(item => permissionSet.has(item.permissionKey))) return { id: existing.id };
    let id: string;
    if (existing) {
      id = existing.id;
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      await tx.accessRole.update({ where: { id }, data: {
        name: input.name, description: input.description, revision: { increment: 1 },
        permissions: { create: permissions.map(permissionKey => ({ permissionKey })) },
      } });
      // Revoke registry sessions rather than allowing cached role authority.
      await tx.appUser.updateMany({ where: { roleId: id, legacyOwnerId: null }, data: { authVersion: { increment: 1 } } });
      await tx.memberSession.deleteMany({ where: { user: { roleId: id } } });
    } else {
      id = (await tx.accessRole.create({ data: {
        name: input.name, description: input.description,
        permissions: { create: permissions.map(permissionKey => ({ permissionKey })) },
      } })).id;
    }
    await appendSecurityAudit("identity.role_changed", ownerId, JSON.stringify({ roleId: id, permissions }), tx);
    return { id };
  });
}

export function deleteRole(ownerId: string, roleId: string, revision: number) {
  return asLegacyAdmin(ownerId, async (tx, state) => {
    const role = await tx.accessRole.findUnique({ where: { id: roleId }, include: { _count: { select: { users: true } } } });
    if (!role) throw new IdentityError("missing", "ไม่พบบทบาท", 404);
    if (role.revision !== revision) throw new IdentityError("conflict", "บทบาทถูกแก้ไขแล้ว กรุณาโหลดใหม่", 409);
    if (role.protected || state.defaultRoleId === roleId || role._count.users) throw new IdentityError("in_use", "ลบบทบาทตั้งต้นหรือบทบาทที่ยังมีผู้ใช้ไม่ได้", 409);
    await tx.accessRole.delete({ where: { id: roleId } });
    await appendSecurityAudit("identity.role_changed", ownerId, JSON.stringify({ roleId, action: "delete" }), tx);
    return { ok: true };
  });
}

export async function setDefaultRole(ownerId: string, roleId: string, revision: number) {
  if (roleId === OWNER_ROLE.id) throw new IdentityError("protected", "บทบาทเจ้าของระบบใช้กับผู้สมัครใหม่ไม่ได้", 403);
  return asLegacyAdmin(ownerId, async (tx, state) => {
    if (state.revision !== revision) throw new IdentityError("conflict", "การตั้งค่าถูกแก้ไขแล้ว กรุณาโหลดใหม่", 409);
    if (!await tx.accessRole.findUnique({ where: { id: roleId } })) throw new IdentityError("missing", "ไม่พบบทบาท", 404);
    await tx.identityState.update({ where: { id: "platform" }, data: { defaultRoleId: roleId, revision: { increment: 1 } } });
    await appendSecurityAudit("identity.role_changed", ownerId, JSON.stringify({ roleId, action: "default" }), tx);
    return { ok: true };
  });
}

export async function updateUser(ownerId: string, id: string, input: { revision: number; roleId?: string; status?: "pending" | "active" | "suspended"; revoke?: boolean }) {
  if (input.roleId === OWNER_ROLE.id) throw new IdentityError("protected", "มอบบทบาทเจ้าของระบบให้บัญชีอื่นไม่ได้", 403);
  return asLegacyAdmin(ownerId, async (tx, state) => {
    const user = await tx.appUser.findUnique({ where: { id } });
    if (!user) throw new IdentityError("missing", "ไม่พบบัญชี", 404);
    if (id === state.ownerUserId || user.legacyOwnerId) throw new IdentityError("protected", "เปลี่ยนหรือระงับเจ้าของระบบผ่านหน้านี้ไม่ได้", 403);
    if (user.revision !== input.revision) throw new IdentityError("conflict", "บัญชีถูกแก้ไขแล้ว กรุณาโหลดใหม่", 409);
    if (input.roleId && !await tx.accessRole.findUnique({ where: { id: input.roleId } })) throw new IdentityError("missing", "ไม่พบบทบาท", 404);
    if (!input.revoke && (!input.roleId || input.roleId === user.roleId) && (!input.status || input.status === user.status)) return { ok: true };
    await tx.appUser.update({ where: { id }, data: {
      ...(input.roleId ? { roleId: input.roleId } : {}), ...(input.status ? { status: input.status } : {}),
      revision: { increment: 1 }, authVersion: { increment: 1 },
    } });
    await tx.memberSession.deleteMany({ where: { userId: id } });
    await tx.googleLoginChallenge.deleteMany({ where: { userId: id } });
    if (input.status === "suspended") await tx.personalWorkspace.updateMany({ where: { ownerUserId: id }, data: { status: "suspended" } });
    // Activating a user never activates the still-unscoped legacy data plane.
    if (input.status && input.status !== "suspended") await tx.personalWorkspace.updateMany({ where: { ownerUserId: id }, data: { status: "pending" } });
    await appendSecurityAudit("identity.user_changed", ownerId, JSON.stringify({ userId: id, ...input }), tx);
    return { ok: true };
  });
}
