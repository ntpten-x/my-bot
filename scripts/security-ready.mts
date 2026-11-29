import "../src/lib/load-env";
import { Prisma, PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { readSecurityStage, stageArgument, validBackupProof } from "./lib/security-stage.mts";
let db: PrismaClient | undefined;
let auditDb: { $disconnect(): Promise<void> } | undefined;
let step = "private-stage";
try {
  const directory = stageArgument();
  const { overlay, stage } = readSecurityStage(directory);
  step = "owner-attestations";
  for (const flag of ["--confirm-google-secret-rotated", "--confirm-recovery-saved", "--confirm-hosting-reviewed"]) {
    if (!process.argv.includes(flag)) throw new Error("Owner attestations required");
  }
  step = "internal-keys";
  if ([overlay.BOOTSTRAP_TOKEN, overlay.SECURITY_AUDIT_KEY, overlay.BACKUP_ENCRYPTION_KEY].some(value => !value || value.length < 32)) throw new Error("Strong internal keys required");
  step = "verified-backup-and-restore";
  const proof = JSON.parse(readFileSync(path.join(directory, "backup-verified.json"), "utf8"));
  if (!validBackupProof(proof, overlay)) {
    throw new Error("Run staged backup + restore verification first");
  }
  Object.assign(process.env, overlay, { SECRET_STORE_DIRECTORY: "" });
  step = "private-off-host-object";
  const { ensurePrivateBackupBucket, verifySupabaseBackupObject } = await import("../src/lib/supabase-backup");
  await ensurePrivateBackupBucket(undefined, false);
  await verifySupabaseBackupObject(proof.remote);
  step = "google-configuration";
  const { googleConfig } = await import("../src/lib/identity/config");
  if (!googleConfig()) throw new Error("Google configuration is incomplete");
  db = new PrismaClient({ datasourceUrl: overlay.DATABASE_URL, log: [] });
  step = "restricted-runtime-role-and-rls";
  await db.$transaction(async tx => {
    await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
    const [role] = await tx.$queryRaw<{ name: string; privileged: boolean; owns: boolean; creates: boolean }[]>`
      SELECT r.rolname AS name, r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb AS privileged,
        EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname=current_schema() AND c.relowner=r.oid AND c.relkind='r') AS owns,
        has_schema_privilege(current_user, current_schema(), 'CREATE') AS creates
      FROM pg_roles r WHERE r.rolname=current_user
    `;
    if (!role || role.name !== stage.login || role.privileged || role.owns || role.creates) throw new Error("Runtime role is not restricted");
    const tables = await tx.$queryRaw<{ name: string; enabled: boolean }[]>`
      SELECT c.relname AS name, c.relrowsecurity AS enabled FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=current_schema() AND c.relkind='r'
    `;
    if (Prisma.dmmf.datamodel.models.some(model => !tables.some(table => table.name === model.name && table.enabled))) throw new Error("RLS coverage incomplete");
    step = "fresh-real-google-owner-login";
    const state = await tx.identityState.findUnique({ where: { id: "platform" } });
    const user = state?.ownerUserId ? await tx.appUser.findUnique({ where: { id: state.ownerUserId }, include: { identities: true } }) : null;
    if (!user || user.status !== "active" || !user.legacyOwnerId || !user.identities.some(identity => identity.provider === "google")) throw new Error("Google owner is not bound");
    const owner = await tx.owner.findUniqueOrThrow({ where: { id: user.legacyOwnerId } });
    const fresh = await tx.securityAudit.findFirst({ where: {
      actorId: owner.id, event: "login.success", outcome: "google", at: { gte: new Date(Date.now() - 5 * 60000), lte: new Date() },
    }, orderBy: { sequence: "desc" } });
    if (!fresh || !await tx.session.findFirst({ where: {
      ownerId: owner.id, authVersion: owner.authVersion, expiresAt: { gt: new Date() },
      createdAt: { gte: new Date(fresh.at.getTime() - 1000) },
    } })) throw new Error("Log in as the real Google owner within five minutes; do not fabricate a test identity");
  }, { timeout: 30000 });
  const { verifySecurityAudit } = await import("../src/lib/security-audit");
  step = "audit-keyring";
  auditDb = (await import("../src/lib/prisma")).prisma;
  if (!(await verifySecurityAudit()).valid) throw new Error("Audit keyring does not verify the existing chain");
  console.log("PASS local staged cutover checks. No .env/Render change was made. Apply the same keyring to every host, keep DIRECT_URL out of runtime, and follow the maintenance/rollback runbook.");
  console.log("Hosting review, secret rotation and offline recovery are owner attestations, not independently verified by this command.");
} catch {
  console.error(`NOT READY at ${step}. No active login configuration changed; secrets/details withheld. Follow docs/SECURITY-ROLLOUT.th.md.`);
  process.exitCode = 1;
} finally { await db?.$disconnect(); await auditDb?.$disconnect(); }
