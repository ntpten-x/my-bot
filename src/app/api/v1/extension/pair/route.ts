import { readJson } from "@/lib/request-body";
import { z } from "zod";
import { json } from "@/lib/http";
import { redeemPairingCode } from "@/lib/extension-devices";
import { checkLogin, recordLogin } from "@/lib/login-guard";
import { dbGuardStore } from "@/lib/login-guard-db";
import { transportAllowed } from "@/lib/request-security";
import { authRateError, requestIdentity } from "@/lib/auth-rate";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ code: z.string().min(4).max(20), name: z.string().max(60).optional() });

/** The extension trades a one-time pairing code (shown on the web page) for its own device token. */
export async function POST(request: Request) {
  if (!transportAllowed(request.headers, request.url)) return json({ error: "ต้องเชื่อมต่อผ่าน HTTPS" }, 403);
  const rate = authRateError(request); if (rate) return rate;
  const ip = `pair:${requestIdentity(request)}`;
  if ((await checkLogin(dbGuardStore, ip, new Date(), { global: false })) > 0) return json({ error: "ลองบ่อยเกินไป รอสักครู่แล้วลองใหม่" }, 429);
  const parsed = bodySchema.safeParse(await readJson(request, 2_048).catch(() => null));
  if (!parsed.success) return json({ error: "ใส่รหัสจับคู่ 8 ตัว" }, 400);
  const result = await redeemPairingCode(parsed.data.code, parsed.data.name ?? "Chrome", ip);
  await recordLogin(dbGuardStore, ip, Boolean(result), new Date(), { global: false });
  if (!result) return json({ error: "รหัสจับคู่ไม่ถูกต้อง หมดอายุ หรือใช้ไปแล้ว" }, 401);
  return json({ ok: true, token: result.token, deviceId: result.deviceId });
}
