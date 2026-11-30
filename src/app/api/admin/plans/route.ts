import { authed } from "@/lib/guard";
import { authMutationError } from "@/lib/auth-request";
import { json } from "@/lib/http";
import { readJson } from "@/lib/request-body";
import { IdentityError } from "@/lib/identity/config";
import { catalogSchema } from "@/lib/membership/catalog-schema";
import { getPlanCatalog, savePlanCatalog } from "@/lib/membership/catalog-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await authed();
  if (error) return error;
  try { return json(await getPlanCatalog()); }
  catch { return json({ error: "โหลดแพ็กเกจไม่สำเร็จ" }, 503); }
}

export async function PUT(request: Request) {
  const mutation = authMutationError(request);
  if (mutation) return mutation;
  const { session, error } = await authed({ recent: true });
  if (error) return error;
  const input = catalogSchema.safeParse(await readJson(request, 20_000).catch(() => null));
  if (!input.success) return json({ error: "ข้อมูลแพ็กเกจไม่ถูกต้อง" }, 400);
  try { return json(await savePlanCatalog(session.ownerId, input.data)); }
  catch (error) {
    if (error instanceof IdentityError) return json({ error: error.message, code: error.code }, error.status);
    return json({ error: "บันทึกแพ็กเกจไม่สำเร็จ" }, 500);
  }
}
