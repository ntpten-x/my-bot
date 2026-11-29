import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { readSecurityStage, stageConfigFingerprint, validBackupProof } from "../../scripts/lib/security-stage.mts";

it("writes only a private external stage, never activates .env, and refuses cutover without owner attestations", () => {
  const root = mkdtempSync(path.join(process.platform === "win32" ? tmpdir() : "/tmp/opencode", "mybot-stage-cli-"));
  const master = "synthetic-stage-cli-master-key-only-12345";
  try {
    writeFileSync(path.join(root, ".env"), 'UNCHANGED="yes"\n');
    const env = {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: root, USERPROFILE: root,
      DATABASE_URL: "postgresql://synthetic@localhost:1/never_connect", AI_KEY_SECRET: master, SECRET_STORE_DIRECTORY: "",
    };
    const tsx = path.resolve("node_modules/tsx/dist/cli.mjs");
    const output = execFileSync(process.execPath, [tsx, path.resolve("scripts/security-prepare.mts"), "--write"], {
      cwd: root, env, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
    });
    expect(output).not.toContain(master);
    const directory = JSON.parse(output.split("\n")[0]).directory as string;
    expect(path.relative(root, directory).startsWith("..")).toBe(false);
    const { stage } = readSecurityStage(directory);
    expect(output).not.toContain(stage.password);
    expect(readFileSync(path.join(root, ".env"), "utf8")).toBe('UNCHANGED="yes"\n');
    try {
      execFileSync(process.execPath, [tsx, path.resolve("scripts/security-ready.mts"), "--stage", directory], {
        cwd: root, env, stdio: ["pipe", "pipe", "pipe"],
      });
      throw new Error("Unchecked cutover unexpectedly passed");
    } catch (error) {
      expect(String((error as { stderr?: Buffer }).stderr || "")).toContain("NOT READY at owner-attestations");
    }
    expect(readFileSync(path.join(root, ".env"), "utf8")).toBe('UNCHANGED="yes"\n');
  } finally { rmSync(root, { recursive: true, force: true }); }
}, 30000);
it("requires a fresh receipt tied to exactly the staged backup settings, not just an upload success", () => {
  const overlay = { DATABASE_URL: "synthetic", BACKUP_ENCRYPTION_KEY: "synthetic" };
  const now = Date.now();
  const proof = { format: "mybot-security-backup-proof-v1", config: stageConfigFingerprint(overlay),
    uploadVerified: true, restoreLab: true, at: new Date(now).toISOString(),
    remote: { sha256: "a".repeat(64), objectKey: `synthetic.${"a".repeat(64)}.enc`, size: 100 } };
  expect(validBackupProof(proof, overlay, now)).toBe(true);
  expect(validBackupProof({ ...proof, restoreLab: false }, overlay, now)).toBe(false);
  expect(validBackupProof({ ...proof, at: "not-a-date" }, overlay, now)).toBe(false);
  expect(validBackupProof(proof, { ...overlay, BACKUP_ENCRYPTION_KEY: "changed" }, now)).toBe(false);
  expect(validBackupProof(proof, overlay, now + 25 * 3600000)).toBe(false);
});
