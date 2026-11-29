import { execFileSync } from "node:child_process";
import path from "node:path";
import { tmpdir } from "node:os";
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => {
  const helper = process.getBuiltinModule("node:module").createRequire(`${process.cwd()}/package.json`)("./tests/helpers/pg-test-db.cjs");
  const result = helper.setupTestDatabase("test_runtime");
  return { ...result, drop: helper.dropTestSchema };
});
import { prisma } from "../../src/lib/prisma";
import { provisionRuntimeRole, runtimeDatabaseUrl } from "../../src/lib/security/runtime-role";
import { appendSecurityAudit } from "../../src/lib/security-audit";
import { BACKUP_TABLES, makeBackup } from "../../src/lib/backup-format";
import { backupCipher } from "../../src/lib/backup-crypto";
let runtime: PrismaClient | undefined;
const login = `${fixture.schema}_r`;
const password = "synthetic-runtime-only-".padEnd(64, "x");
beforeAll(async () => {
  if (!fixture.enabled) return;
  process.env.SECURITY_AUDIT_KEY = "synthetic-runtime-audit-key-only-123456";
  process.env.SECRET_STORE_DIRECTORY = "";
  execFileSync(process.execPath, [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"], { stdio: "pipe" });
  await provisionRuntimeRole(prisma, fixture.schema, login, password);
  runtime = new PrismaClient({ datasourceUrl: runtimeDatabaseUrl(process.env.DATABASE_URL!, login, password), log: [] });
}, 180000);
afterAll(async () => {
  await runtime?.$disconnect();
  if (fixture.enabled) {
    await fixture.drop(prisma, fixture.schema);
    await prisma.$executeRawUnsafe(`DROP ROLE IF EXISTS "${login}"`);
    await prisma.$executeRawUnsafe(`DROP ROLE IF EXISTS "${login}_access"`);
  }
  await prisma.$disconnect();
});
describe.skipIf(!fixture.enabled)("actual least-privilege login on disposable PostgreSQL", () => {
  it("uses a genuine non-owner login while retaining normal model CRUD", async () => {
    const [row] = await runtime!.$queryRaw<{ name: string; elevated: boolean }[]>`
      SELECT current_user AS name, rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb AS elevated
      FROM pg_roles WHERE rolname=current_user
    `;
    expect(row).toEqual({ name: login, elevated: false });
    await runtime!.setting.create({ data: { key: "runtime-test", value: "before" } });
    await runtime!.setting.update({ where: { key: "runtime-test" }, data: { value: "after" } });
    expect((await runtime!.setting.findUniqueOrThrow({ where: { key: "runtime-test" } })).value).toBe("after");
    await runtime!.setting.delete({ where: { key: "runtime-test" } });
    await runtime!.$transaction(tx => appendSecurityAudit("config.changed", "synthetic-runtime-owner", "synthetic", tx));
    expect(await runtime!.securityAudit.count()).toBe(1);
  });
  it("cannot edit/delete audit history, truncate models, run DDL, read migration metadata or assume admin", async () => {
    for (const sql of [
      `DELETE FROM "${fixture.schema}"."SecurityAudit"`,
      `TRUNCATE "${fixture.schema}"."Setting"`,
      `CREATE TABLE "${fixture.schema}"."unsafe_runtime_ddl" (id text)`,
      `SELECT * FROM "${fixture.schema}"."_prisma_migrations"`,
      "SET ROLE mybot_test",
      "SET ROLE postgres",
    ]) await expect(runtime!.$executeRawUnsafe(sql)).rejects.toThrow();
  });
  it("never overwrites a pre-existing login or rotates its password during a retry", async () => {
    await expect(provisionRuntimeRole(prisma, fixture.schema, login, password)).rejects.toThrow(/already exists/);
  });
  it.skipIf(process.platform !== "linux" || !["/usr/lib/postgresql/18/bin/initdb", "/usr/lib/postgresql/17/bin/initdb"].some(existsSync))("starts and stops its own no-TCP lab for a synthetic encrypted restore", () => {
    const root = mkdtempSync(path.join(tmpdir(), "mybot-restore-cli-"));
    const repo = process.cwd(), secret = "synthetic-lab-cli-encryption-key-only";
    try {
      for (const name of ["node_modules", "prisma", "scripts"]) symlinkSync(path.join(repo, name), path.join(root, name), "dir");
      const backup = makeBackup(Object.fromEntries(BACKUP_TABLES.map(name => [name, []])));
      const { cipher, header } = backupCipher(secret);
      const file = path.join(root, "synthetic.enc");
      writeFileSync(file, Buffer.concat([header, cipher.update(gzipSync(JSON.stringify(backup))), cipher.final(), cipher.getAuthTag()]), { mode: 0o600 });
      const output = execFileSync(process.execPath, ["--import", "tsx", path.join(repo, "scripts/security-restore-lab.mts"), file], {
        cwd: root, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
        env: {
          PATH: process.env.PATH, HOME: process.env.HOME,
          DATABASE_URL: "postgresql://invalid@localhost:1/never_use", DIRECT_URL: "postgresql://invalid@localhost:1/never_use",
          AI_KEY_SECRET: secret, BACKUP_ENCRYPTION_KEY: secret, SECURITY_AUDIT_KEY: "synthetic-lab-cli-audit-key-only",
          SECRET_STORE_DIRECTORY: "", NODE_OPTIONS: "--max-old-space-size=768",
        },
      });
      expect(output).toContain("PASS encrypted restore into owned Unix-socket PostgreSQL lab");
      expect(output).not.toContain(secret);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 120000);
});
