import { z } from "zod";
import { authed } from "@/lib/guard";
import { authMutationError } from "@/lib/auth-request";
import { json } from "@/lib/http";
import { readJson } from "@/lib/request-body";
import { IdentityError } from "@/lib/identity/config";
import { PermissionError } from "@/lib/identity/permissions";
import { deleteRole, listIdentityAdmin, saveRole, setDefaultRole, updateUser } from "@/lib/identity/registry";

export const dynamic = "force-dynamic";
const revision = z.number().int().positive();
const id = z.string().min(1).max(100);
const mutationSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save_role"), id: id.optional(), revision: revision.optional(),
    name: z.string().trim().min(1).max(60), description: z.string().trim().max(300), permissions: z.array(z.string().max(80)).max(100) }).strict(),
  z.object({ action: z.literal("delete_role"), id, revision }).strict(),
  z.object({ action: z.literal("default_role"), id, revision }).strict(),
  z.object({ action: z.literal("update_user"), id, revision, roleId: id.optional(),
    status: z.enum(["pending", "active", "suspended"]).optional(), revoke: z.boolean().optional() }).strict(),
]);
function failure(error: unknown) {
  if (error instanceof IdentityError) return json({ error: error.message, code: error.code }, error.status);
  if (error instanceof PermissionError) return json({ error: error.message }, 400);
  const code = error && typeof error === "object" && "code" in error ? error.code : "";
  if (code === "P2021" || code === "P2022") return json({ error: "ยังไม่ได้ติดตั้งโครงสร้างผู้ใช้ใหม่ กรุณารัน db:migrate ตามคู่มือก่อนใช้งาน", code: "SCHEMA_NOT_READY" }, 503);
  if (code === "P2002") return json({ error: "รายการนี้มีอยู่แล้ว กรุณาโหลดข้อมูลใหม่" }, 409);
  return json({ error: "จัดการผู้ใช้หรือบทบาทไม่สำเร็จ กรุณาลองใหม่" }, 500);
}
export async function GET(request: Request) {
  const { session, error } = await authed(); if (error) return error;
  const params = new URL(request.url).searchParams;
  const page = Number(params.get("page") || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return json({ error: "หมายเลขหน้าไม่ถูกต้อง" }, 400);
  const roleId = (params.get("roleId") || "").trim();
  const status = params.get("status") || "";
  if (roleId.length > 100 || (status && status !== "pending" && status !== "active" && status !== "suspended")) return json({ error: "ตัวกรองผู้ใช้ไม่ถูกต้อง" }, 400);
  try { return json(await listIdentityAdmin(session.ownerId, (params.get("q") || "").trim().slice(0, 100), page,
    { roleId: roleId || undefined, status: status ? status as "pending" | "active" | "suspended" : undefined })); }
  catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  const mutation = authMutationError(request); if (mutation) return mutation;
  const { session, error } = await authed({ recent: true }); if (error) return error;
  const parsed = mutationSchema.safeParse(await readJson(request, 20_000).catch(() => null));
  if (!parsed.success) return json({ error: "ข้อมูลการเปลี่ยนสิทธิ์ไม่ถูกต้อง" }, 400);
  const input = parsed.data;
  try {
    switch (input.action) {
      case "save_role": return json(await saveRole(session.ownerId, input));
      case "delete_role": return json(await deleteRole(session.ownerId, input.id, input.revision));
      case "default_role": return json(await setDefaultRole(session.ownerId, input.id, input.revision));
      case "update_user": return json(await updateUser(session.ownerId, input.id, input));
    }
  } catch (error) { return failure(error); }
}
