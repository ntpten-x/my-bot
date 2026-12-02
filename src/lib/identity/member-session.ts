import { randomBytes, createHash } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "../prisma";
import { SESSION_ABSOLUTE_MS, SESSION_IDLE_MS } from "../session-policy";
import { IdentityError } from "./config";
import { effectivePermissions } from "./permissions";

export const MEMBER_COOKIE = "mybot_member_session";
export function requestCookie(request: Request, name: string) {
  const value = request.headers.get("cookie")?.split(";").map(value => value.trim()).find(value => value.startsWith(`${name}=`));
  if (!value) return "";
  try { return decodeURIComponent(value.slice(name.length + 1)); } catch { return ""; }
}
export function credentialHash(value: string) {
  return createHash("sha256").update(`mybot-identity-v1:${value}`).digest("hex");
}
export function isMemberCredential(value: string) { return /^mbr_[A-Za-z0-9_-]{43}$/.test(value); }

export async function createMemberSession(userId: string, authVersion: number) {
  const token = `mbr_${randomBytes(32).toString("base64url")}`;
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "AppUser" WHERE id=${userId} FOR UPDATE`;
    const user = await tx.appUser.findUnique({ where: { id: userId } });
    if (!user || user.status === "suspended" || user.authVersion !== authVersion) throw new IdentityError("suspended", "บัญชีเปลี่ยนแปลงระหว่างเข้าสู่ระบบ", 403);
    await tx.memberSession.create({ data: { tokenHash: credentialHash(token), userId, authVersion, expiresAt: new Date(Date.now() + SESSION_ABSOLUTE_MS) } });
  });
  return token;
}

export async function getMemberSession(request?: Request) {
  const token = request ? requestCookie(request, MEMBER_COOKIE) : (await cookies()).get(MEMBER_COOKIE)?.value || "";
  if (!isMemberCredential(token)) return null;
  const session = await prisma.memberSession.findUnique({ where: { tokenHash: credentialHash(token) }, include: {
    user: { include: { workspace: true, role: { include: { permissions: true } } } },
  } });
  const now = Date.now();
  if (!session || session.expiresAt.getTime() <= now || now - session.createdAt.getTime() >= SESSION_ABSOLUTE_MS
    || now - session.lastSeenAt.getTime() >= SESSION_IDLE_MS || session.user.status === "suspended" || session.authVersion !== session.user.authVersion) return null;
  if (now - session.lastSeenAt.getTime() > 60_000) {
    await prisma.memberSession.updateMany({ where: { tokenHash: session.tokenHash, authVersion: session.authVersion }, data: { lastSeenAt: new Date(now) } });
  }
  return {
    userId: session.userId, email: session.user.email, displayName: session.user.displayName,
    status: session.user.status, roleName: session.user.role.name, workspaceId: session.user.workspace?.id ?? null,
    assignedPermissions: session.user.role.permissions.map(item => item.permissionKey),
    permissions: effectivePermissions({ isOwner: false, status: session.user.status,
      userId: session.userId, workspaceId: session.user.workspace?.id, workspaceStatus: session.user.workspace?.status,
      permissions: session.user.role.permissions.map(item => item.permissionKey) }),
  };
}

export async function revokeMemberSession(request: Request) {
  const token = requestCookie(request, MEMBER_COOKIE);
  if (isMemberCredential(token)) await prisma.memberSession.deleteMany({ where: { tokenHash: credentialHash(token) } });
}
