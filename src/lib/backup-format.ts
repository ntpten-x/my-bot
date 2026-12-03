import { appendSecurityAudit } from "./security-audit";
import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { validatePermissions } from "./identity/permissions";

/** All tables, including transient state (Lease is exported but never replayed). */
export const IDENTITY_BACKUP_TABLES = ["AccessRole", "AppUser", "UserIdentity", "PersonalWorkspace", "RolePermission", "IdentityState"] as const;
export const BILLING_BACKUP_TABLES = ["MembershipPlanVersion", "MemberSubscription", "MemberCheckoutIntent", "MemberPaymentEvent", "MemberInvoice", "MemberUsageCounter", "MemberUsageReservation"] as const;
export const MEMBER_DATA_BACKUP_TABLES = ["MemberSource", "MemberPost", "MemberKeyword", "MemberDevice"] as const;
export const BACKUP_TABLES = [
  "Owner", ...IDENTITY_BACKUP_TABLES, ...BILLING_BACKUP_TABLES, ...MEMBER_DATA_BACKUP_TABLES, "Session", "Product", "Source", "Category", "Post", "AiJob", "OcrCache", "Feedback", "PreferenceWeight",
  "Summary", "Keyword", "Note", "Notification", "Setting", "AiCache", "FetchTask", "ParseSample", "FetchLog",
  "ReplyTemplate", "AutomationRule", "RuleHit", "ReplyQueueItem", "FbAccount", "ExtensionHeartbeat", "PostTombstone",
  "LabelCorrection", "AiProvider", "ExtensionPairingCode", "ExtensionDevice", "LoginGuard", "ScrapeRun", "Lease", "SentKey",
  "AutoCommentRule", "AutoCommentTemplate", "AutoCommentJob", "AutoCommentLog", "AutoCommentEvaluation", "IngestReceipt",
] as const;
type Row = Record<string, unknown>;
/** Retired/ephemeral credentials and the independently exported security audit. */
export const DERIVED_AUTH_TABLES = ["AuthUser", "AuthSession", "AuthAccount", "AuthVerification", "AuthRateLimit", "RecoveryCode", "SecurityAudit", "SecurityAuditHead", "MemberSession", "GoogleOAuthAttempt", "GoogleLoginChallenge"] as const;
type Tables = Record<string, Row[]>;
type Delegate = { findMany(): Promise<Row[]>; createMany(args: { data: Row[] }): Promise<unknown>; deleteMany(): Promise<unknown>; count(): Promise<number> };
const models = new Map(Prisma.dmmf.datamodel.models.map(model => [model.name, model]));
const delegate = (db: unknown, model: string) => (db as Record<string, Delegate>)[model[0].toLowerCase() + model.slice(1)];
const checksum = (rows: Row[]) => createHash("sha256").update(JSON.stringify(rows)).digest("hex");

export function makeBackup(tables: Tables) {
  return {
    format: "mybot-backup", version: 4, createdAt: new Date().toISOString(), tables,
    manifest: Object.fromEntries(BACKUP_TABLES.map(name => [name, { count: tables[name]?.length, sha256: checksum(tables[name] ?? []) }])),
  };
}

/** Validate before connecting/deleting. v1 is accepted only with explicit legacy consent. */
export function validateBackup(input: unknown, allowLegacy = false): Tables {
  if (!input || typeof input !== "object") throw new Error("Invalid backup");
  const data = input as ReturnType<typeof makeBackup>;
  if (data.format !== "mybot-backup" || ![1, 2, 3, 4].includes(data.version) || !data.tables || typeof data.tables !== "object") throw new Error("Unsupported backup format");
  if (data.version === 1 && !allowLegacy) throw new Error("Legacy backup: use --allow-legacy after reviewing missing tables");
  const legacyAutoTables = allowLegacy && data.version < 3 && BACKUP_TABLES.filter(name => name.startsWith("AutoComment"))
    .every(name => data.tables[name] === undefined && data.manifest?.[name] === undefined);
  const legacyIdentity = allowLegacy && data.version < 3 && IDENTITY_BACKUP_TABLES
    .every(name => data.tables[name] === undefined && data.manifest?.[name] === undefined);
  const preMember = data.version < 4 && [...BILLING_BACKUP_TABLES, ...MEMBER_DATA_BACKUP_TABLES]
    .every(name => data.tables[name] === undefined && data.manifest?.[name] === undefined);
  const tables: Tables = {};
  for (const name of Object.keys(data.tables)) if (!models.has(name)) throw new Error("Backup contains an unknown table");
  for (const name of BACKUP_TABLES) {
    const rows = data.tables[name];
    const legacyEvaluation = allowLegacy && data.version < 3 && ["AutoCommentEvaluation", "IngestReceipt"].includes(name) && rows === undefined && data.manifest?.[name] === undefined;
    const legacyAutoTable = legacyAutoTables && name.startsWith("AutoComment") && rows === undefined;
    const legacyIdentityTable = legacyIdentity && (IDENTITY_BACKUP_TABLES as readonly string[]).includes(name);
    const preMemberTable = preMember && ([...BILLING_BACKUP_TABLES, ...MEMBER_DATA_BACKUP_TABLES] as readonly string[]).includes(name);
    if (!Array.isArray(rows) && !(data.version === 1 && allowLegacy && rows === undefined) && !legacyAutoTable && !legacyEvaluation && !legacyIdentityTable && !preMemberTable) throw new Error(`Missing backup table: ${name}`);
    tables[name] = rows ?? [];
    if (data.version >= 2 && !legacyAutoTable && !legacyEvaluation && !legacyIdentityTable && !preMemberTable) {
      const entry = data.manifest?.[name];
      if (!entry || entry.count !== rows.length || entry.sha256 !== checksum(rows)) throw new Error(`Backup integrity check failed: ${name}`);
    }
    const fields = models.get(name)!.fields.filter(field => field.kind !== "object");
    const known = new Set(fields.map(field => field.name));
    const keys = new Set<string>();
    for (const row of tables[name]) {
      if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error(`Invalid row: ${name}`);
      if (Object.keys(row).some(key => !known.has(key))) throw new Error(`Unknown field: ${name}`);
      for (const field of fields) {
        const value = row[field.name];
        if ((value === undefined || value === null) && field.isRequired && !field.hasDefaultValue && !field.isUpdatedAt) throw new Error(`Missing required field: ${name}.${field.name}`);
        if (value != null && field.type === "DateTime" && !Number.isFinite(new Date(String(value)).getTime())) throw new Error(`Invalid date: ${name}.${field.name}`);
      }
      const primary = fields.filter(field => field.isId).map(field => row[field.name]);
      if (primary.length && primary.every(value => value !== undefined)) {
        const key = JSON.stringify(primary);
        if (keys.has(key)) throw new Error(`Duplicate primary key: ${name}`);
        keys.add(key);
      }
    }
  }
  // Validate the new authority graph before any delete/insert begins. Checksums
  // detect corruption, not malicious or internally inconsistent identity links.
  const roles = new Set(tables.AccessRole.map(row => row.id));
  const users = new Map(tables.AppUser.map(row => [row.id, row]));
  const owners = new Set(tables.Owner.map(row => row.id));
  if (tables.IdentityState.length > 1) throw new Error("Invalid identity platform state");
  const state = tables.IdentityState[0];
  if (state && (state.id !== "platform" || !roles.has(state.defaultRoleId))) throw new Error("Invalid default role binding");
  if (users.size && !state) throw new Error("Missing identity platform state");
  for (const roleId of roles) {
    validatePermissions(tables.RolePermission.filter(row => row.roleId === roleId).map(row => String(row.permissionKey)));
  }
  for (const permission of tables.RolePermission) if (!roles.has(permission.roleId)) throw new Error("Unknown permission role");
  for (const user of users.values()) {
    if (!roles.has(user.roleId) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(user.email))) throw new Error("Invalid identity user");
    if (user.legacyOwnerId && (!owners.has(user.legacyOwnerId) || state?.ownerUserId !== user.id)) throw new Error("Invalid legacy owner binding");
    if (tables.PersonalWorkspace.filter(row => row.ownerUserId === user.id).length !== 1) throw new Error("Invalid personal workspace binding");
  }
  if (state?.ownerUserId && !users.get(state.ownerUserId)?.legacyOwnerId) throw new Error("Invalid pinned owner binding");
  for (const workspace of tables.PersonalWorkspace) if (!users.has(workspace.ownerUserId)) throw new Error("Unknown workspace owner");
  const workspaces = new Map(tables.PersonalWorkspace.map(row => [row.id, row]));
  const planVersions = new Set(tables.MembershipPlanVersion.map(row => row.id));
  const subscriptions = new Map(tables.MemberSubscription.map(row => [row.id, row]));
  const intents = new Map(tables.MemberCheckoutIntent.map(row => [row.id, row]));
  const counters = new Map(tables.MemberUsageCounter.map(row => [row.id, row]));
  for (const row of [...tables.MemberSubscription, ...tables.MemberCheckoutIntent]) {
    if (workspaces.get(row.workspaceId)?.ownerUserId !== row.userId || !planVersions.has(row.planVersionId)) throw new Error("Invalid billing owner or plan binding");
  }
  for (const row of tables.MemberPaymentEvent) if (!intents.has(row.intentId)) throw new Error("Unknown payment intent");
  for (const row of tables.MemberInvoice) if (!intents.has(row.intentId)) throw new Error("Unknown invoice intent");
  for (const row of tables.MemberUsageCounter) {
    if (subscriptions.get(row.subscriptionId)?.workspaceId !== row.workspaceId || !workspaces.has(row.workspaceId)) throw new Error("Invalid usage workspace binding");
  }
  for (const row of tables.MemberUsageReservation) if (!counters.has(row.counterId)) throw new Error("Unknown usage counter");
  const memberSources = new Map(tables.MemberSource.map(row => [row.id, row]));
  for (const row of tables.MemberSource) if (!workspaces.has(row.workspaceId)) throw new Error("Unknown member source workspace");
  for (const row of tables.MemberPost) {
    if (!workspaces.has(row.workspaceId) || memberSources.get(row.sourceId)?.workspaceId !== row.workspaceId) throw new Error("Invalid member post source binding");
  }
  for (const row of tables.MemberKeyword) if (!workspaces.has(row.workspaceId)) throw new Error("Unknown member keyword workspace");
  for (const row of tables.MemberDevice) {
    if (workspaces.get(row.workspaceId)?.ownerUserId !== row.userId) throw new Error("Invalid member device owner binding");
  }
  const subjects = new Set<string>();
  for (const identity of tables.UserIdentity) {
    if (!users.has(identity.userId) || identity.provider !== "google" || !/^[A-Za-z0-9_-]{1,255}$/.test(String(identity.subject))) throw new Error("Invalid Google identity binding");
    const key = `${identity.provider}:${identity.subject}`;
    if (subjects.has(key)) throw new Error("Duplicate Google subject");
    subjects.add(key);
  }
  // Parent categories must exist; order inserts for immediate FK constraints.
  const pending = [...tables.Category];
  const sorted: Row[] = [];
  const seen = new Set<unknown>();
  while (pending.length) {
    const index = pending.findIndex(row => !row.parentId || seen.has(row.parentId));
    if (index < 0) throw new Error("Category tree has a missing parent or cycle");
    const [row] = pending.splice(index, 1);
    sorted.push(row); seen.add(row.id);
  }
  tables.Category = sorted;
  return tables;
}

export async function snapshotDatabase(db: PrismaClient) {
  return db.$transaction(async tx => {
    const tables: Tables = {};
    for (const name of BACKUP_TABLES) tables[name] = await delegate(tx, name).findMany();
    return makeBackup(tables);
  }, { isolationLevel: "RepeatableRead", timeout: 120_000 });
}

/** One transaction: any constraint/insert/count failure rolls the entire replacement back. */
export async function restoreDatabase(db: PrismaClient, input: unknown, allowLegacy = false) {
  const tables = validateBackup(input, allowLegacy);
  return db.$transaction(async tx => {
    // Block a standby worker from acquiring leadership between the check and commit.
    await tx.$executeRawUnsafe('LOCK TABLE "Lease" IN EXCLUSIVE MODE');
    // Do not replace a live worker's data. The caller must stop every host sharing this DB.
    const active = await tx.$queryRaw<unknown[]>`SELECT 1 FROM "Lease" WHERE "expiresAt" > (clock_timestamp() AT TIME ZONE 'UTC') LIMIT 1`;
    if (active.length) throw new Error("Stop all MY-BOT workers and wait for the lease to expire before restoring");
    // Clear obsolete authentication credentials retained for rollback compatibility.
    await tx.googleLoginChallenge.deleteMany();
    await tx.googleOAuthAttempt.deleteMany();
    await tx.memberSession.deleteMany();
    await tx.recoveryCode.deleteMany();
    await tx.authUser.deleteMany();
    await tx.authVerification.deleteMany();
    await tx.authRateLimit.deleteMany();
    for (const name of [...BACKUP_TABLES].reverse()) await delegate(tx, name).deleteMany();
    const counts: Record<string, number> = {};
    for (const name of BACKUP_TABLES) {
      const dates = models.get(name)!.fields.filter(field => field.type === "DateTime").map(field => field.name);
      const rows = (["Lease", "Session", "ExtensionPairingCode"].includes(name) ? [] : tables[name]).map(row => {
        const copy = { ...row };
        for (const field of dates) if (copy[field] != null && !(copy[field] instanceof Date)) copy[field] = new Date(String(copy[field]));
        if (name === "Owner") { copy.authVersion = Number(copy.authVersion || 1) + 1; copy.mfaPendingSecret = null; copy.mfaPendingExpiresAt = null; }
        if (name === "AppUser") { copy.authVersion = Number(copy.authVersion || 1) + 1; if (!copy.legacyOwnerId) copy.status = "pending"; }
        if (name === "PersonalWorkspace") copy.status = "pending";
        if (name === "MemberSubscription") { copy.status = "paused"; copy.revision = Number(copy.revision || 1) + 1; }
        if (name === "MemberCheckoutIntent" && copy.status === "pending") copy.status = "expired";
        if (name === "MemberUsageCounter") copy.reserved = 0;
        if (name === "MemberUsageReservation" && copy.status === "reserved") copy.status = "released";
        if (name === "MemberDevice") copy.revokedAt = new Date();
        if (name === "ExtensionDevice") copy.revokedAt = new Date();
        if (name === "Post") delete copy.sortAt; // generated by Postgres
        if (name === "Post" && ["pending_new", "pending_edit"].includes(String(copy.processingState))) {
          copy.processingToken = null; copy.processingRetryAt = new Date();
        }
        if (name === "AiJob") {
          copy.claimToken = null;
          if (copy.status === "running") { copy.status = "pending"; copy.nextAttemptAt = new Date(); }
        }
        if (name === "Notification" && copy.channel === "external_sending") copy.channel = "external_pending";
        if (name === "AutoCommentJob") {
          copy.claimToken = null; copy.claimUntil = null;
          if (copy.status === "sending") copy.status = "uncertain";
          else if (["pending", "pending_ai", "browser_ready", "claimed"].includes(String(copy.status))) copy.status = "cancelled";
        }
        if (name === "Setting" && copy.key === "auto_comment_control") {
          let old = {};
          try { old = JSON.parse(String(copy.value)); } catch { /* fall back to disabled */ }
          copy.value = JSON.stringify({ ...old, state: "stopped", dryRun: false, emergency: true, generation: "restored-disabled", startedAt: new Date().toISOString() });
        }
        return copy;
      });
      for (let offset = 0; offset < rows.length; offset += 200) await delegate(tx, name).createMany({ data: rows.slice(offset, offset + 200) });
      counts[name] = await delegate(tx, name).count();
      if (counts[name] !== rows.length) throw new Error(`Restore count mismatch: ${name}`);
    }
    await appendSecurityAudit("backup.restore", null, "success", tx);
    return counts;
  }, { isolationLevel: "Serializable", timeout: 120_000 });
}
