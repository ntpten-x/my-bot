import { NextResponse } from "next/server";
import { z } from "zod";
import { authMutationError } from "@/lib/auth-request";
import { authRateError, requestIdentity } from "@/lib/auth-rate";
import { checkLogin, recordLogin } from "@/lib/login-guard";
import { dbGuardStore } from "@/lib/login-guard-db";
import { readJson } from "@/lib/request-body";
import { json } from "@/lib/http";
import { googleConfig, googleRequestAllowed, IdentityError } from "@/lib/identity/config";
import { consumeGoogleChallenge, finishGoogleOwnerLogin, GOOGLE_MFA_COOKIE } from "@/lib/identity/google-login";
import { requestCookie } from "@/lib/identity/member-session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const mutation = authMutationError(request); if (mutation) return mutation;
  const rate = authRateError(request); if (rate) return rate;
  const credential = requestCookie(request, GOOGLE_MFA_COOKIE);
  if (!/^gmf_[A-Za-z0-9_-]{43}$/.test(credential)) return json({ error: "กรุณาเริ่มเข้าสู่ระบบด้วย Google ใหม่", restart: true }, 401);
  const config = googleConfig();
  if (!config || !googleRequestAllowed(request, config)) return json({ error: "Google Login ยังไม่พร้อม กรุณาเริ่มใหม่", restart: true }, 409);
  const body = z.object({ code: z.string().trim().min(1).max(64) }).strict().safeParse(await readJson(request, 1024).catch(() => null));
  if (!body.success) return json({ error: "กรอกรหัส Authenticator หรือ Recovery Code" }, 400);
  try {
    // A fresh Google challenge must not reset the existing durable per-client
    // brute-force policy. Do not let an unknown caller globally lock the owner.
    const ip = `google-mfa:${requestIdentity(request)}`;
    const wait = await checkLogin(dbGuardStore, ip, new Date(), { global: false });
    if (wait > 0) {
      const response = json({ error: "ยืนยันผิดหลายครั้ง กรุณารอก่อนลองใหม่" }, 429);
      response.headers.set("Retry-After", String(Math.ceil(wait / 1000)));
      return response;
    }
    const result = await consumeGoogleChallenge(credential, body.data.code);
    if (!result) {
      await recordLogin(dbGuardStore, ip, false, new Date(), { global: false });
      return json({ error: "รหัสยืนยันไม่ถูกต้องหรือใช้ไปแล้ว" }, 401);
    }
    const redirect = await finishGoogleOwnerLogin(request, config.origin, result.owner, result.user, result.proof);
    await recordLogin(dbGuardStore, ip, true, new Date(), { global: false });
    const response = NextResponse.json({ ok: true, redirect: new URL(redirect.headers.get("location")!).pathname }, { headers: { "Cache-Control": "no-store" } });
    for (const cookie of redirect.cookies.getAll()) response.cookies.set(cookie);
    return response;
  } catch (error) {
    return json({ error: error instanceof IdentityError ? error.message : "เข้าสู่ระบบไม่สำเร็จ กรุณาเริ่มใหม่", restart: true }, error instanceof IdentityError ? error.status : 409);
  }
}
