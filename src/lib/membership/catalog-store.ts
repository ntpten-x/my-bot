import { prisma } from "@/lib/prisma";
import { appendSecurityAudit } from "@/lib/security-audit";
import { IdentityError } from "@/lib/identity/config";
import { DEFAULT_CATALOG, type PlanCatalog } from "./catalog";
import { catalogSchema, parsePersistedCatalog } from "./catalog-schema";

const SETTING_KEY = "membership_plan_catalog_draft";

function parseCatalog(value: string): PlanCatalog {
  try { return parsePersistedCatalog(JSON.parse(value)); }
  catch { throw new IdentityError("catalog_invalid", "ข้อมูลแพ็กเกจไม่ถูกต้อง กรุณาตรวจฐานข้อมูล", 503); }
}

export async function getPlanCatalog(): Promise<PlanCatalog> {
  const row = await prisma.setting.findUnique({ where: { key: SETTING_KEY }, select: { value: true } });
  return row ? parseCatalog(row.value) : DEFAULT_CATALOG;
}

export async function savePlanCatalog(ownerId: string, input: PlanCatalog): Promise<PlanCatalog> {
  const parsed = catalogSchema.parse(input);
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(71024, 21)`;
    const owners = await tx.owner.findMany({ take: 2, select: { id: true } });
    if (owners.length !== 1 || owners[0].id !== ownerId) throw new IdentityError("forbidden", "เฉพาะเจ้าของระบบเท่านั้น", 403);
    const row = await tx.setting.findUnique({ where: { key: SETTING_KEY }, select: { value: true } });
    const current = row ? parseCatalog(row.value) : DEFAULT_CATALOG;
    if (current.revision !== parsed.revision) throw new IdentityError("conflict", "แพ็กเกจถูกแก้ไขแล้ว กรุณาโหลดใหม่", 409);
    const next = { ...parsed, revision: current.revision + 1 };
    await tx.setting.upsert({ where: { key: SETTING_KEY }, create: { key: SETTING_KEY, value: JSON.stringify(next) }, update: { value: JSON.stringify(next) } });
    await appendSecurityAudit("membership.catalog_changed", ownerId, JSON.stringify({ revision: next.revision }), tx);
    return next;
  });
}
