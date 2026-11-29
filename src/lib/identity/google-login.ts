import { randomBytes } from "node:crypto";
import type { Owner, AppUser } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "../prisma";
import { cookieOptions, createSession, destroySession, SESSION_COOKIE } from "../auth";
import { consumeSecondFactor } from "../mfa";
import { appendSecurityAudit } from "../security-audit";
import { GOOGLE_BROWSER_COOKIE, GOOGLE_TTL_MS } from "./google-passport";
import { credentialHash, MEMBER_COOKIE, revokeMemberSession } from "./member-session";
import { IdentityError } from "./config";

export const GOOGLE_MFA_COOKIE = "mybot_google_mfa";
export function googleCookieOptions(origin: string) {
  return { httpOnly: true, sameSite: "lax" as const, secure: new URL(origin).protocol === "https:", path: "/api/auth", maxAge: GOOGLE_TTL_MS / 1000 };
}

export async function clearPreviousLogin(request: Request) {
  await destroySession();
  await revokeMemberSession(request);
}
export function clearLoginCookies(response: NextResponse, request: Request) {
  response.cookies.set(SESSION_COOKIE, "", { ...cookieOptions(request), maxAge: 0 });
  response.cookies.set(MEMBER_COOKIE, "", { ...cookieOptions(request), maxAge: 0 });
}
export function clearGoogleCookies(response: NextResponse, origin: string) {
  response.cookies.set(GOOGLE_BROWSER_COOKIE, "", { ...googleCookieOptions(origin), maxAge: 0 });
  response.cookies.set(GOOGLE_MFA_COOKIE, "", { ...googleCookieOptions(origin), maxAge: 0 });
}
export async function createGoogleChallenge(owner: Owner, user: AppUser) {
  const token = `gmf_${randomBytes(32).toString("base64url")}`;
  await prisma.googleLoginChallenge.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.googleLoginChallenge.create({ data: {
    tokenHash: credentialHash(token), ownerId: owner.id, userId: user.id,
    expectedAuthVersion: owner.authVersion, userAuthVersion: user.authVersion, expiresAt: new Date(Date.now() + GOOGLE_TTL_MS),
  } });
  return token;
}

export async function finishGoogleOwnerLogin(request: Request, origin: string, owner: Owner, user: Pick<AppUser, "id" | "authVersion">, proof?: { version: number; mfaVerifiedAt: Date }) {
  const token = await createSession(owner.id, owner.passwordHash, proof, { userId: user.id, authVersion: user.authVersion, ownerVersion: owner.authVersion });
  const response = NextResponse.redirect(new URL("/feed", origin), 303);
  clearLoginCookies(response, request);
  clearGoogleCookies(response, origin);
  response.cookies.set(SESSION_COOKIE, token, cookieOptions(request));
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function consumeGoogleChallenge(token: string, code: string) {
  if (!/^gmf_[A-Za-z0-9_-]{43}$/.test(token)) throw new IdentityError("state", "คำขอหมดอายุ กรุณาเข้าสู่ระบบด้วย Google ใหม่", 401);
  return prisma.$transaction(async tx => {
    const hash = credentialHash(token);
    await tx.$queryRaw`SELECT "tokenHash" FROM "GoogleLoginChallenge" WHERE "tokenHash"=${hash} FOR UPDATE`;
    const challenge = await tx.googleLoginChallenge.findUnique({ where: { tokenHash: hash } });
    if (!challenge || challenge.consumedAt || challenge.expiresAt.getTime() <= Date.now() || challenge.attempts >= 5) throw new IdentityError("state", "คำขอหมดอายุ กรุณาเข้าสู่ระบบด้วย Google ใหม่", 401);
    await tx.$queryRaw`SELECT id FROM "Owner" WHERE id=${challenge.ownerId} FOR UPDATE`;
    const [owner, user, state] = await Promise.all([
      tx.owner.findUnique({ where: { id: challenge.ownerId } }), tx.appUser.findUnique({ where: { id: challenge.userId } }),
      tx.identityState.findUnique({ where: { id: "platform" } }),
    ]);
    if (!owner?.mfaSecret || owner.authVersion !== challenge.expectedAuthVersion || !user || user.status !== "active"
      || user.authVersion !== challenge.userAuthVersion || user.legacyOwnerId !== owner.id || state?.ownerUserId !== user.id) {
      throw new IdentityError("state", "บัญชีเปลี่ยนแปลง กรุณาเข้าสู่ระบบด้วย Google ใหม่", 401);
    }
    await tx.googleLoginChallenge.update({ where: { tokenHash: hash }, data: { attempts: { increment: 1 } } });
    if (!await consumeSecondFactor(tx, owner, code)) {
      await appendSecurityAudit("login.failed", owner.id, "google_second_factor_rejected", tx);
      return null;
    }
    await tx.googleLoginChallenge.update({ where: { tokenHash: hash }, data: { consumedAt: new Date() } });
    return { owner, user, proof: { version: owner.authVersion, mfaVerifiedAt: new Date() } };
  });
}
