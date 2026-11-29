import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { parse } from "dotenv";

export function stageArgument() {
  const at = process.argv.indexOf("--stage");
  if (at < 0 || !process.argv[at + 1]) throw new Error("Supply --stage <private stage directory>");
  return path.resolve(process.argv[at + 1]);
}
function privateFile(file: string) {
  if (!lstatSync(file).isFile()) throw new Error("Stage files must be regular files");
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > 128000 || (process.platform !== "win32" &&
      ((stat.mode & 0o077) || (typeof process.getuid === "function" && stat.uid !== process.getuid())))) {
      throw new Error("Stage files must be private regular files owned by this operator");
    }
    return readFileSync(fd, "utf8");
  } finally { closeSync(fd); }
}
export function readSecurityStage(directory: string) {
  const body = privateFile(path.join(directory, "stage.json"));
  const complete = JSON.parse(privateFile(path.join(directory, "complete.json")));
  if (complete.format !== "mybot-security-stage-v1" || complete.sha256 !== createHash("sha256").update(body).digest("hex")) throw new Error("Incomplete or modified stage");
  const stage = JSON.parse(body) as { format: string; login: string; password: string; overlay: Record<string, string> };
  if (stage.format !== complete.format || typeof stage.login !== "string" || typeof stage.password !== "string") throw new Error("Invalid stage");
  const overlay = parse(privateFile(path.join(directory, "runtime.env")));
  if (!overlay.DATABASE_URL || overlay.AUTH_MODE !== "google-only" || overlay.BACKUP_STORAGE !== "supabase") throw new Error("Invalid staged runtime configuration");
  const url = new URL(overlay.DATABASE_URL);
  if (decodeURIComponent(url.password) !== stage.password || ![stage.login, `${stage.login}.${decodeURIComponent(url.username).split(".").slice(1).join(".")}`].includes(decodeURIComponent(url.username))) {
    throw new Error("Runtime credentials do not match this stage");
  }
  return { stage, overlay };
}
export function stageConfigFingerprint(overlay: Record<string, string>) {
  return createHash("sha256").update(JSON.stringify([
    overlay.DATABASE_URL, overlay.BACKUP_STORAGE, overlay.BACKUP_SUPABASE_URL,
    overlay.BACKUP_SUPABASE_BUCKET, overlay.BACKUP_SUPABASE_SERVICE_ROLE_KEY,
    overlay.BACKUP_ENCRYPTION_KEY, overlay.BACKUP_ENCRYPTION_PREVIOUS_KEYS,
  ])).digest("hex");
}
export function validBackupProof(value: unknown, overlay: Record<string, string>, now = Date.now()) {
  if (!value || typeof value !== "object") return false;
  const proof = value as Record<string, unknown>;
  const at = typeof proof.at === "string" ? Date.parse(proof.at) : NaN;
  const remote = proof.remote as Record<string, unknown> | undefined;
  return proof.format === "mybot-security-backup-proof-v1" && proof.config === stageConfigFingerprint(overlay)
    && proof.uploadVerified === true && proof.restoreLab === true && Number.isFinite(at) && at <= now && now - at <= 24 * 3600000
    && !!remote && typeof remote.objectKey === "string" && typeof remote.sha256 === "string" &&
    /^[a-f0-9]{64}$/.test(remote.sha256) && remote.objectKey.endsWith(`.${remote.sha256}.enc`) &&
    Number.isInteger(remote.size) && Number(remote.size) >= 35 && Number(remote.size) <= 256 * 1024 * 1024;
}
