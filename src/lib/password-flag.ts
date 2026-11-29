import { prisma } from "./prisma";

const KEY = "security_password_weak";

export async function setPasswordWeak(weak: boolean) {
  const value = String(weak);
  await prisma.$executeRaw`
    INSERT INTO "Setting" ("key", "value", "updatedAt") VALUES (${KEY}, ${value}, CURRENT_TIMESTAMP)
    ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = CURRENT_TIMESTAMP
    WHERE "Setting"."value" IS DISTINCT FROM EXCLUDED."value"
  `.catch(() => undefined);
}

export async function isPasswordWeakFlagged() {
  const row = await prisma.setting.findUnique({ where: { key: KEY } }).catch(() => null);
  return row?.value === "true";
}
