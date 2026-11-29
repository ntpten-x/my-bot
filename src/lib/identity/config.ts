import { serverSecret } from "../server-secret";

export type GoogleConfig = { clientId: string; clientSecret: string; ownerEmail: string; origin: string; callbackUrl: string };
export function normalizeEmail(email: string) { return email.trim().toLowerCase(); }

export function googleConfig(env: NodeJS.ProcessEnv = process.env): GoogleConfig | null {
  if (env.GOOGLE_LOGIN_ENABLED !== "1") return null;
  const clientId = env.GOOGLE_CLIENT_ID?.trim() || "";
  const clientSecret = env === process.env ? serverSecret("GOOGLE_CLIENT_SECRET") : env.GOOGLE_CLIENT_SECRET || "";
  const ownerEmail = normalizeEmail(env.GOOGLE_OWNER_EMAIL || "");
  if (!clientId || !clientSecret || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ownerEmail) || !env.AUTH_URL) return null;
  try {
    const origin = new URL(env.AUTH_URL);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
    if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== "/"
      || (origin.protocol !== "https:" && !(local && origin.protocol === "http:"))) return null;
    const callback = new URL(env.GOOGLE_CALLBACK_URL || "/api/auth/callback/google", origin);
    if (callback.origin !== origin.origin || callback.pathname !== "/api/auth/callback/google" || callback.search || callback.hash || callback.username || callback.password) return null;
    return { clientId, clientSecret, ownerEmail, origin: origin.origin, callbackUrl: callback.href };
  } catch { return null; }
}

export function googleRequestAllowed(request: Request, config: GoogleConfig) {
  const actual = new URL(request.url);
  if (actual.origin === config.origin) return true;
  const expected = new URL(config.origin);
  // Render may forward HTTPS to Next over HTTP. Pin the configured Host and
  // external protocol; never take a callback/redirect origin from forwarded data.
  return expected.protocol === "https:" && actual.protocol === "http:"
    && request.headers.get("host") === expected.host
    && request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
}

export class IdentityError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}
