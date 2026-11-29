import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
const script = path.resolve("scripts/security-artifacts.mjs");
function fixture(run: (root: string) => void) {
  const root = mkdtempSync(path.join(process.platform === "win32" ? tmpdir() : "/tmp/opencode", "mybot-artifact-test-"));
  try { mkdirSync(path.join(root, ".next/static"), { recursive: true }); run(root); }
  finally { rmSync(root, { recursive: true, force: true }); }
}
function inspect(root: string) {
  try {
    return { failed: false, output: execFileSync(process.execPath, [script], {
      cwd: root, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: process.env.HOME },
    }) };
  } catch (error) {
    return { failed: true, output: String((error as { stdout?: Buffer }).stdout || "") };
  }
}
it("rejects actual secret bytes without printing them", () => fixture(root => {
  const secret = "synthetic-artifact-secret-only-12345678";
  writeFileSync(path.join(root, ".env"), `GOOGLE_CLIENT_SECRET="${secret}"`);
  writeFileSync(path.join(root, ".next/static/chunk.js"), `const leaked=${JSON.stringify(secret)}`);
  const result = inspect(root);
  expect(result.failed).toBe(true);
  expect(result.output).toContain("server_secret_in_public_artifact");
  expect(result.output).not.toContain(secret);
}));
it("rejects source maps and forbidden public secret configuration", () => fixture(root => {
  writeFileSync(path.join(root, ".env"), 'NEXT_PUBLIC_CLIENT_SECRET="synthetic-only"');
  writeFileSync(path.join(root, ".next/static/chunk.js.map"), "{}");
  const result = inspect(root);
  expect(result.failed).toBe(true);
  expect(result.output).toContain("forbidden_public_environment");
  expect(result.output).toContain("private_or_source_map_file");
}));
it("accepts ordinary client code and public Google client IDs", () => fixture(root => {
  writeFileSync(path.join(root, ".env"), 'GOOGLE_CLIENT_ID="synthetic.apps.googleusercontent.com"');
  writeFileSync(path.join(root, ".next/static/chunk.js"), 'const clientId="synthetic.apps.googleusercontent.com"');
  const result = inspect(root);
  expect(result.failed).toBe(false);
  expect(JSON.parse(result.output).ok).toBe(true);
}));
it("covers dedicated encryption/audit keys, individual historical keys and staged env filenames", () => fixture(root => {
  const backup = "synthetic-dedicated-backup-key-only", old = "synthetic-historical-audit-key-only";
  writeFileSync(path.join(root, ".env"), `BACKUP_ENCRYPTION_KEY="${backup}"\nSECURITY_AUDIT_PREVIOUS_KEYS='${JSON.stringify([old])}'`);
  writeFileSync(path.join(root, ".next/static/chunk.js"), `const first="${backup}", second="${old}";`);
  mkdirSync(path.join(root, "public"));
  writeFileSync(path.join(root, "public/runtime.env"), "not-for-public-serving");
  const result = inspect(root);
  expect(result.failed).toBe(true);
  expect(result.output).toContain("BACKUP_ENCRYPTION_KEY");
  expect(result.output).toContain("SECURITY_AUDIT_PREVIOUS_KEYS");
  expect(result.output).toContain("private_or_source_map_file");
  expect(result.output).not.toContain(backup);
  expect(result.output).not.toContain(old);
}));
