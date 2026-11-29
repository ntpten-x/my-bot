import { authRateError } from "@/lib/auth-rate";
import { getSession, ownerExists } from "@/lib/auth";
import { json } from "@/lib/http";
import { getMemberSession } from "@/lib/identity/member-session";
import { passwordLoginEnabled } from "@/lib/auth-mode";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const rate = authRateError(request); if (rate) return rate;
  const [needsSetup, session] = await Promise.all([ownerExists().then((exists) => !exists), getSession()]);
  const member = session ? null : await getMemberSession(request);
  const response = json({ needsSetup, authenticated: Boolean(session), memberAuthenticated: Boolean(member), passwordLoginEnabled: passwordLoginEnabled(),
    ...(session ? { authenticationMethod: session.authenticationMethod } : {}) });
  response.headers.set("Cache-Control", "no-store"); return response;
}
