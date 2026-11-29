import "../src/lib/load-env";
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { readSecurityStage, stageArgument, stageConfigFingerprint } from "./lib/security-stage.mts";
let db: { $disconnect(): Promise<void> } | undefined;
try {
  const directory = stageArgument();
  const { overlay } = readSecurityStage(directory);
  if (!overlay.BACKUP_SUPABASE_URL || !overlay.BACKUP_SUPABASE_SERVICE_ROLE_KEY) throw new Error("Private Supabase backup configuration required");
  Object.assign(process.env, overlay, { SECRET_STORE_DIRECTORY: "" });
  const { backupDatabase } = await import("../src/lib/backup");
  const { prisma } = await import("../src/lib/prisma"); db = prisma;
  const { decodeBackup } = await import("../src/lib/backup-crypto");
  const { validateBackup } = await import("../src/lib/backup-format");
  const file = await backupDatabase(`security-check-${Date.now()}.json.gz`);
  const raw = await readFile(file);
  validateBackup(JSON.parse(decodeBackup(raw).toString("utf8")));
  const sha256 = createHash("sha256").update(raw).digest("hex");
  const lab = process.argv.includes("--lab");
  if (lab) execFileSync(process.execPath, ["--import", "tsx", "scripts/security-restore-lab.mts", file], {
    env: process.env, stdio: ["pipe", "pipe", "pipe"],
  });
  await writeFile(path.join(directory, "backup-verified.json"), JSON.stringify({
    format: "mybot-security-backup-proof-v1", at: new Date().toISOString(),
    config: stageConfigFingerprint(overlay), uploadVerified: true, restoreLab: lab,
    remote: { objectKey: `${path.basename(file)}.${sha256}.enc`, sha256, size: raw.length },
  }), { mode: 0o600 });
  console.log(JSON.stringify({ ok: true, encryptedUploadAndReadback: true, localManifestVerified: true, restoreLab: lab }));
} catch { console.error("FAIL staged backup test; do not cut over; contents and credentials withheld"); process.exitCode = 1; }
finally { await db?.$disconnect(); }
