import { getMemberSession } from "@/lib/identity/member-session";
import { TENANT_FEATURES_READY } from "@/lib/identity/permissions";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const session = await getMemberSession(request);
  if (!session) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  return json({ ...session, tenantFeaturesReady: TENANT_FEATURES_READY });
}
