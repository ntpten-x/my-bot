import { NextResponse } from "next/server";
import { authRateError } from "@/lib/auth-rate";
import { cookieOptions } from "@/lib/auth";
import { googleConfig, googleRequestAllowed, IdentityError } from "@/lib/identity/config";
import { googlePassport, GOOGLE_BROWSER_COOKIE } from "@/lib/identity/google-passport";
import { clearGoogleCookies, clearLoginCookies, clearPreviousLogin, finishGoogleOwnerLogin } from "@/lib/identity/google-login";
import { createMemberSession, MEMBER_COOKIE, requestCookie } from "@/lib/identity/member-session";
import { registerGoogleIdentity } from "@/lib/identity/registry";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET(request: Request) {
  const rate = authRateError(request); if (rate) return rate;
  const config = googleConfig();
  if (!config) return NextResponse.redirect(new URL("/login?google_error=disabled", request.url), 303);
  try {
    if (!googleRequestAllowed(request, config)) throw new IdentityError("state", "Origin ไม่ตรงกัน");
    const params = new URL(request.url).searchParams;
    if (params.has("error")) throw new IdentityError(params.get("error") === "access_denied" ? "cancelled" : "failed", "Google ยกเลิกคำขอ");
    if (!params.get("code") || params.getAll("code").length !== 1 || params.getAll("state").length !== 1) throw new IdentityError("state", "คำขอไม่ถูกต้อง");
    const result = await googlePassport(request, config, requestCookie(request, GOOGLE_BROWSER_COOKIE));
    if (result.kind !== "profile") throw new IdentityError("state", "คำขอไม่ถูกต้อง");
    const identity = await registerGoogleIdentity(result.profile, config.ownerEmail);
    // Switching Google accounts must never leave an old owner's cookie active.
    await clearPreviousLogin(request);
    if (identity.isOwner && identity.owner) {
      return await finishGoogleOwnerLogin(request, config.origin, identity.owner, identity.user);
    }
    const token = await createMemberSession(identity.user.id, identity.user.authVersion);
    const response = NextResponse.redirect(new URL("/account/preview?welcome=1", config.origin), 303);
    clearLoginCookies(response, request); clearGoogleCookies(response, config.origin);
    response.cookies.set(MEMBER_COOKIE, token, cookieOptions(request));
    return response;
  } catch (error) {
    const allowed = ["state", "identity", "suspended", "cancelled", "setup"];
    const code = error instanceof IdentityError && allowed.includes(error.code) ? error.code : "failed";
    const response = NextResponse.redirect(new URL(`/login?google_error=${code}`, config.origin), 303);
    clearGoogleCookies(response, config.origin);
    return response;
  }
}
