import { serverSecret } from "./server-secret";

export function backupStorageMode(env: NodeJS.ProcessEnv = process.env) {
  const mode = env.BACKUP_STORAGE || (env.BACKUP_UPLOAD_URL ? "https" : "local");
  if (!["local", "https", "supabase"].includes(mode)) throw new Error("Unknown backup storage mode");
  return mode as "local" | "https" | "supabase";
}
export function offHostBackupConfigured(env: NodeJS.ProcessEnv = process.env) {
  const mode = backupStorageMode(env);
  if (mode === "https") return Boolean(env.BACKUP_UPLOAD_URL);
  if (mode === "supabase") return Boolean(env.BACKUP_SUPABASE_URL &&
    (env === process.env ? serverSecret("BACKUP_SUPABASE_SERVICE_ROLE_KEY") : env.BACKUP_SUPABASE_SERVICE_ROLE_KEY));
  return false;
}
