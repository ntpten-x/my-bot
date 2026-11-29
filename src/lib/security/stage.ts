import { randomBytes } from "node:crypto";
import { runtimeDatabaseUrl } from "./runtime-role";

function key() { return randomBytes(48).toString("base64url"); }
function keyring(value: string | undefined, old: string | undefined) {
  const previous: unknown = JSON.parse(value || "[]");
  if (!Array.isArray(previous) || previous.some(item => typeof item !== "string" || item.length < 16)) throw new Error("Invalid previous keyring");
  const result = [...new Set([...previous, ...(old ? [old] : [])])];
  if (result.length > 4) throw new Error("Archive old keyrings before preparing another rotation");
  return JSON.stringify(result);
}
export function prepareSecurityStage(env: NodeJS.ProcessEnv, login = "mybot_app") {
  if (!env.DATABASE_URL || !env.AI_KEY_SECRET || env.AI_KEY_SECRET.length < 16) throw new Error("Existing database and master key required");
  const password = key();
  const oldAudit = (env.SECURITY_AUDIT_KEY?.length || 0) >= 16 ? env.SECURITY_AUDIT_KEY! : env.AI_KEY_SECRET;
  const oldBackup = (env.BACKUP_ENCRYPTION_KEY?.length || 0) >= 16 ? env.BACKUP_ENCRYPTION_KEY! : env.AI_KEY_SECRET;
  const audit = (env.SECURITY_AUDIT_KEY?.length || 0) >= 32 ? env.SECURITY_AUDIT_KEY! : key();
  const backup = (env.BACKUP_ENCRYPTION_KEY?.length || 0) >= 32 ? env.BACKUP_ENCRYPTION_KEY! : key();
  return {
    format: "mybot-security-stage-v1" as const,
    createdAt: new Date().toISOString(), login, password,
    // Preserve the current master key. Rotating it here would break integration
    // credentials; retaining old backup/audit keys is explicit, not best effort.
    overlay: {
      DATABASE_URL: runtimeDatabaseUrl(env.DATABASE_URL, login, password),
      AUTH_MODE: "google-only", SECURITY_RELEASE_READY: "0",
      BOOTSTRAP_TOKEN: (env.BOOTSTRAP_TOKEN?.length || 0) >= 32 ? env.BOOTSTRAP_TOKEN! : key(),
      SECURITY_AUDIT_KEY: audit,
      SECURITY_AUDIT_PREVIOUS_KEYS: keyring(env.SECURITY_AUDIT_PREVIOUS_KEYS, oldAudit !== audit ? oldAudit : undefined),
      BACKUP_ENCRYPTION_KEY: backup,
      BACKUP_ENCRYPTION_PREVIOUS_KEYS: keyring(env.BACKUP_ENCRYPTION_PREVIOUS_KEYS, oldBackup !== backup ? oldBackup : undefined),
      BACKUP_STORAGE: "supabase", BACKUP_SUPABASE_BUCKET: env.BACKUP_SUPABASE_BUCKET || "mybot-backups",
      BACKUP_SUPABASE_URL: env.BACKUP_SUPABASE_URL || env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || "",
      BACKUP_SUPABASE_SERVICE_ROLE_KEY: env.BACKUP_SUPABASE_SERVICE_ROLE_KEY || "",
    },
  };
}
export function dotenvOverlay(values: Record<string, string>) {
  return Object.entries(values).map(([name, value]) => {
    if (/[\r\n\0]/.test(value) || (value.includes('"') && value.includes("'"))) throw new Error("Unsupported staged environment value");
    const quote = value.includes('"') ? "'" : '"';
    return `${name}=${quote}${value}${quote}`;
  }).join("\n") + "\n";
}
