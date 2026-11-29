import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authRateError } from "@/lib/auth-rate";
import { ownerExists } from "@/lib/auth";
import { googleConfig, googleRequestAllowed } from "@/lib/identity/config";
import { googlePassport, GOOGLE_BROWSER_COOKIE } from "@/lib/identity/google-passport";
import { googleCookieOptions } from "@/lib/identity/google-login";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET(request: Request) {
  const rate = authRateError(request); if (rate) return rate;
  const config = googleConfig();
  if (!config) return NextResponse.redirect(new URL("/login?google_error=disabled", request.url), 303);
  if (!googleRequestAllowed(request, config)) return NextResponse.redirect(new URL("/api/auth/google", config.origin), 303);
  try {
    if (!await ownerExists()) return NextResponse.redirect(new URL("/setup", config.origin), 303);
    const browser = randomBytes(32).toString("base64url");
    const result = await googlePassport(request, config, browser);
    if (result.kind !== "redirect") throw new Error("Invalid initiation");
    const destination = new URL(result.url);
    if (destination.origin !== "https://accounts.google.com") throw new Error("Invalid provider origin");
    const response = NextResponse.redirect(destination, 303);
    response.cookies.set(GOOGLE_BROWSER_COOKIE, browser, googleCookieOptions(config.origin));
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return NextResponse.redirect(new URL("/login?google_error=setup", config.origin), 303);
  }
}
