import { authMutationError } from "@/lib/auth-request";
import { getMemberSession } from "@/lib/identity/member-session";
import { json } from "@/lib/http";
import { getPlanCatalog } from "@/lib/membership/catalog-store";
import { checkoutPreview, isPlanId } from "@/lib/membership/checkout";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getMemberSession(request);
  if (!session) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  const planId = new URL(request.url).searchParams.get("plan");
  if (!isPlanId(planId)) return json({ error: "ไม่พบแพ็กเกจที่เลือก" }, 400);
  try { return json(checkoutPreview(await getPlanCatalog(), planId)); }
  catch { return json({ error: "โหลดราคาแพ็กเกจไม่สำเร็จ" }, 503); }
}

// No order, payment request, QR, bank redirect, subscription or entitlement is
// created until a bank integration and tenant isolation are deliberately shipped.
export async function POST(request: Request) {
  const mutation = authMutationError(request);
  if (mutation) return mutation;
  const session = await getMemberSession(request);
  if (!session) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  return json({ code: "PAYMENTS_NOT_CONFIGURED", error: "ยังไม่เปิดรับชำระเงิน" }, 503);
}
