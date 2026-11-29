import { afterEach, expect, it, vi } from "vitest";
import { backupCipher, decodeBackup } from "../../src/lib/backup-crypto";
import { passwordLoginEnabled, passwordAuthError } from "../../src/lib/auth-mode";
import { offHostBackupConfigured } from "../../src/lib/backup-storage";
import { prepareSecurityStage } from "../../src/lib/security/stage";
import { runtimeRolePlan, runtimeDatabaseUrl } from "../../src/lib/security/runtime-role";
import { allowedRestoreLab } from "../../src/lib/security/restore-lab";
import { redactLog } from "../../src/lib/log";
afterEach(() => vi.unstubAllEnvs());
const master = "synthetic-old-master-key-not-for-production";
it("stages strong secrets without changing the active environment or discarding historical keys", () => {
  const env = { DATABASE_URL: "postgresql://postgres.synthetic-project:old@localhost:6543/db?pgbouncer=true&sslmode=require", AI_KEY_SECRET: master };
  const before = JSON.stringify(env);
  const stage = prepareSecurityStage(env);
  expect(JSON.stringify(env)).toBe(before);
  expect(stage.overlay.AUTH_MODE).toBe("google-only");
  expect(stage.overlay.SECURITY_RELEASE_READY).toBe("0");
  for (const key of ["BOOTSTRAP_TOKEN", "SECURITY_AUDIT_KEY", "BACKUP_ENCRYPTION_KEY"] as const) expect(stage.overlay[key].length).toBeGreaterThanOrEqual(32);
  expect(JSON.parse(stage.overlay.SECURITY_AUDIT_PREVIOUS_KEYS)).toContain(master);
  expect(JSON.parse(stage.overlay.BACKUP_ENCRYPTION_PREVIOUS_KEYS)).toContain(master);
  expect(stage.overlay).not.toHaveProperty("GOOGLE_CLIENT_SECRET");
  expect(stage.overlay).not.toHaveProperty("DIRECT_URL");
  expect(stage.overlay).not.toHaveProperty("AI_KEY_SECRET");
  const url = new URL(stage.overlay.DATABASE_URL);
  expect(url.username).toBe("mybot_app.synthetic-project");
  expect(url.searchParams.get("sslmode")).toBe("require");
});
it("decrypts old backups after a staged key rotation, but never ignores an explicit wrong key", () => {
  const { cipher, header } = backupCipher(master);
  const raw = Buffer.concat([header, cipher.update("synthetic backup"), cipher.final(), cipher.getAuthTag()]);
  vi.stubEnv("SECRET_STORE_DIRECTORY", "");
  vi.stubEnv("BACKUP_ENCRYPTION_KEY", "synthetic-new-backup-key-only");
  vi.stubEnv("BACKUP_ENCRYPTION_PREVIOUS_KEYS", JSON.stringify([master]));
  expect(decodeBackup(raw).toString()).toBe("synthetic backup");
  expect(() => decodeBackup(raw, "synthetic-wrong-explicit-key")).toThrow();
  const bad = Buffer.from(raw); bad[bad.length - 1] ^= 1;
  expect(() => decodeBackup(bad)).toThrow();
});
it("fails closed for Google-only and unknown explicit auth modes", () => {
  expect(passwordLoginEnabled({})).toBe(true);
  expect(passwordLoginEnabled({ AUTH_MODE: "mixed" })).toBe(true);
  expect(passwordLoginEnabled({ AUTH_MODE: "google-only" })).toBe(false);
  expect(passwordLoginEnabled({ AUTH_MODE: "typo" })).toBe(false);
  vi.stubEnv("AUTH_MODE", "google-only");
  expect(passwordAuthError()?.status).toBe(403);
});
it("does not mistake a missing Supabase backup key for configured off-host storage", () => {
  expect(offHostBackupConfigured({ BACKUP_STORAGE: "supabase", BACKUP_SUPABASE_URL: "https://synthetic.supabase.co" })).toBe(false);
  expect(offHostBackupConfigured({ BACKUP_STORAGE: "supabase", BACKUP_SUPABASE_URL: "https://synthetic.supabase.co", BACKUP_SUPABASE_SERVICE_ROLE_KEY: "synthetic" })).toBe(true);
});
it("limits runtime grants to model tables and keeps audit history append-only", () => {
  const plan = runtimeRolePlan("test_security", "test_runtime", "a".repeat(64));
  expect(plan.statements.join("\n")).toContain("NOBYPASSRLS");
  expect(plan.statements.join("\n")).toContain("SCRAM-SHA-256$4096:");
  expect(plan.statements.join("\n")).not.toContain("a".repeat(64));
  expect(plan.statements.join("\n")).not.toContain("ALL PRIVILEGES");
  expect(plan.statements.join("\n")).not.toContain("_prisma_migrations");
  expect(plan.statements.find(sql => sql.startsWith("GRANT") && sql.includes('"SecurityAudit"'))).toContain("SELECT, INSERT ON");
  expect(plan.statements.find(sql => sql.startsWith("GRANT") && sql.includes('"SecurityAudit"'))).not.toMatch(/UPDATE|DELETE|TRUNCATE/);
  expect(() => runtimeRolePlan("public", 'bad";DROP', "a".repeat(64))).toThrow();
  expect(() => runtimeDatabaseUrl("postgresql://test@localhost/db", "runtime", "bad'password")).toThrow();
});
it("never accepts a remote/production URL for the restore lab", () => {
  expect(allowedRestoreLab("postgresql://owner@database.example/db")).toBe(false);
  expect(allowedRestoreLab("postgresql://mybot_lab@localhost:55441/mybot_lab?host=/tmp/opencode/mybot-security-pg-abc123")).toBe(true);
  expect(allowedRestoreLab("postgresql://mybot_lab@localhost:55441/mybot_lab?host=/tmp/opencode/not-owned")).toBe(false);
  expect(allowedRestoreLab("http://localhost:55441/mybot_lab?host=/tmp/opencode/mybot-security-pg-abc123")).toBe(false);
});
it("redacts staged dedicated keys, storage credentials and individual historical keys from worker messages", () => {
  const backup = "synthetic-backup-key-for-redaction", previous = "synthetic-previous-audit-key-for-redaction", storage = "synthetic-private-storage-key-for-redaction";
  vi.stubEnv("BACKUP_ENCRYPTION_KEY", backup);
  vi.stubEnv("BACKUP_SUPABASE_SERVICE_ROLE_KEY", storage);
  vi.stubEnv("SECURITY_AUDIT_PREVIOUS_KEYS", JSON.stringify([previous]));
  const result = redactLog(`${backup} ${previous} ${storage}`);
  for (const value of [backup, previous, storage]) expect(result).not.toContain(value);
});
