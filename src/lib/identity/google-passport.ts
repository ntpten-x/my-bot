import { randomBytes } from "node:crypto";
import { Passport } from "passport";
import { Strategy, type Profile, type StrategyOptions } from "passport-google-oauth20";
import { prisma } from "../prisma";
import { encryptSecret, decryptSecret } from "../ai/secret-box";
import { credentialHash } from "./member-session";
import { IdentityError, normalizeEmail, type GoogleConfig } from "./config";
import type { VerifiedGoogleUser } from "./registry";

export const GOOGLE_BROWSER_COOKIE = "mybot_google_browser";
export const GOOGLE_TTL_MS = 5 * 60_000;

export function verifiedGoogleProfile(profile: Profile): VerifiedGoogleUser {
  const json = profile._json;
  if (profile.provider !== "google" || !json || !json.sub || profile.id !== json.sub
    || !/^[A-Za-z0-9_-]{1,255}$/.test(json.sub) || json.email_verified !== true || typeof json.email !== "string"
    || json.email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(json.email)) {
    throw new IdentityError("identity", "Google ยังไม่ได้ยืนยันข้อมูลบัญชีนี้", 403);
  }
  return { subject: json.sub, email: normalizeEmail(json.email), displayName: String(profile.displayName || json.email).replace(/[\u0000-\u001f]/g, "").slice(0, 100) };
}

// Passport calls these methods by arity. Keep store.length=5 and verify.length=4:
// the verified result is the PKCE verifier, NOT a Boolean (OAuth2 strategy API).
export class GoogleStateStore {
  constructor(private binding: string, private callbackUrl: string) {}
  store(_request: unknown, verifier: string, _state: unknown, _meta: unknown, done: (error: unknown, state?: string) => void) {
    void (async () => {
      if (!/^[A-Za-z0-9_-]{43}$/.test(this.binding) || !/^[A-Za-z0-9_-]{43}$/.test(verifier)) throw new IdentityError("state", "คำขอไม่ถูกต้อง");
      const state = randomBytes(32).toString("base64url");
      await prisma.googleOAuthAttempt.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - GOOGLE_TTL_MS) } } });
      await prisma.googleOAuthAttempt.create({ data: {
        stateHash: credentialHash(state), browserHash: credentialHash(this.binding), callbackUrl: this.callbackUrl,
        verifierEnc: encryptSecret(verifier), expiresAt: new Date(Date.now() + GOOGLE_TTL_MS),
      } });
      done(null, state);
    })().catch(error => done(error));
  }
  verify(_request: unknown, state: string, _meta: unknown, done: (error: unknown, verifier?: string | false) => void) {
    void (async () => {
      if (!/^[A-Za-z0-9_-]{43}$/.test(state || "") || !/^[A-Za-z0-9_-]{43}$/.test(this.binding)) return done(null, false);
      const where = { stateHash: credentialHash(state), browserHash: credentialHash(this.binding), callbackUrl: this.callbackUrl, consumedAt: null, expiresAt: { gt: new Date() } };
      const attempt = await prisma.googleOAuthAttempt.findFirst({ where });
      if (!attempt || (await prisma.googleOAuthAttempt.updateMany({ where, data: { consumedAt: new Date() } })).count !== 1) return done(null, false);
      done(null, decryptSecret(attempt.verifierEnc));
    })().catch(error => done(error));
  }
}

type Result = { kind: "redirect"; url: string } | { kind: "profile"; profile: VerifiedGoogleUser };
class MyBotGoogleStrategy extends Strategy {
  constructor(config: GoogleConfig, binding: string) {
    super({
      clientID: config.clientId, clientSecret: config.clientSecret, callbackURL: config.callbackUrl,
      authorizationURL: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenURL: "https://oauth2.googleapis.com/token",
      userProfileURL: "https://www.googleapis.com/oauth2/v3/userinfo",
      state: true, pkce: true,
      // @types/passport-oauth2 only describes non-PKCE stores; the runtime's
      // five/four-argument PKCE contract is covered by our strategy tests.
      store: new GoogleStateStore(binding, config.callbackUrl) as unknown as NonNullable<StrategyOptions["store"]>,
    }, (_accessToken, _refreshToken, profile, done) => {
      try { done(null, verifiedGoogleProfile(profile)); } catch (error) { done(error); }
    });
    // Do not put Google access tokens into userinfo URLs (and proxy URL logs).
    this._oauth2.useAuthorizationHeaderforGET(true);
  }
}
export async function googlePassport(request: Request, config: GoogleConfig, browserBinding: string): Promise<Result> {
  const passport = new Passport();
  passport.use(new MyBotGoogleStrategy(config, browserBinding));
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<Result>((resolve, reject) => {
      timer = setTimeout(() => reject(new IdentityError("failed", "Google ใช้เวลาตอบนานเกินไป", 503)), 20_000);
      let location = "";
      const middleware = passport.authenticate("google", { session: false, scope: ["openid", "profile", "email"], prompt: "select_account" },
        (error: unknown, user: unknown) => {
          if (error) return reject(error);
          if (!user) return reject(new IdentityError("state", "คำขอเข้าสู่ระบบไม่ถูกต้อง", 403));
          resolve({ kind: "profile", profile: user as VerifiedGoogleUser });
        });
      middleware({
        query: Object.fromEntries(new URL(request.url).searchParams), headers: Object.fromEntries(request.headers),
        url: request.url, method: request.method,
      } as Parameters<typeof middleware>[0], {
        setHeader(name: string, value: string) { if (name.toLowerCase() === "location") location = value; },
        end() { if (location) resolve({ kind: "redirect", url: location }); else reject(new IdentityError("failed", "Google ไม่ส่งหน้าการเข้าสู่ระบบ")); },
      } as unknown as Parameters<typeof middleware>[1], (error?: unknown) => reject(error || new IdentityError("failed", "เข้าสู่ระบบไม่สำเร็จ")));
    });
  } finally { clearTimeout(timer); }
}
