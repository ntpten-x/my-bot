import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const { createRequire } = process.getBuiltinModule("node:module");
  const helper = createRequire(`${process.cwd()}/package.json`)("./tests/helpers/pg-test-db.cjs");
  return { ...helper.setupTestDatabase("test_pro_role_upgrade"), drop: helper.dropTestSchema };
});
import { prisma } from "../../src/lib/prisma";

const migration = "20261202130000_pro_member_role_permissions";
let directory: string | undefined;
const deploy = (schema: string) => execFileSync(process.execPath,
  [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy", "--schema", schema],
  { env: process.env, stdio: "pipe" });

beforeAll(() => {
  if (!fixture.enabled) return;
  directory = mkdtempSync(path.join(tmpdir(), "mybot-pro-role-upgrade-"));
  mkdirSync(path.join(directory, "migrations"));
  for (const name of readdirSync("prisma/migrations")) {
    if (name === "migration_lock.toml" || (/^\d/.test(name) && name < migration)) {
      cpSync(path.join("prisma/migrations", name), path.join(directory, "migrations", name), { recursive: true });
    }
  }
  writeFileSync(path.join(directory, "schema.prisma"), readFileSync("prisma/schema.prisma"));
  deploy(path.join(directory, "schema.prisma"));
}, 180_000);

afterAll(async () => {
  if (fixture.enabled) { await fixture.drop(prisma, fixture.schema); await prisma.$disconnect(); }
  if (directory) rmSync(directory, { recursive: true, force: true });
});

describe.skipIf(!fixture.enabled)("Pro-compatible Member role upgrade on a disposable schema", () => {
  it("adds only missing permissions and invalidates existing member credentials", async () => {
    await prisma.accessRole.create({ data: {
      id: "builtin_member", name: "Member", description: "old", protected: true,
      permissions: { create: [{ permissionKey: "posts.read" }, { permissionKey: "comments.read" }] },
    } });
    await prisma.appUser.create({ data: {
      id: "synthetic-member", email: "member@example.invalid", roleId: "builtin_member", status: "active",
    } });
    await prisma.memberSession.create({ data: {
      tokenHash: "synthetic-session-hash", userId: "synthetic-member", authVersion: 1,
      expiresAt: new Date(Date.now() + 60_000),
    } });
    deploy("prisma/schema.prisma");
    const role = await prisma.accessRole.findUniqueOrThrow({ where: { id: "builtin_member" }, include: { permissions: true } });
    const permissions = role.permissions.map(item => item.permissionKey);
    expect(permissions.filter(key => key === "comments.read")).toHaveLength(1);
    expect(permissions).toEqual(expect.arrayContaining(["rules.read", "rules.manage", "comments.rules.manage", "comments.control"]));
    expect(await prisma.memberSession.count()).toBe(0);
    expect((await prisma.appUser.findUniqueOrThrow({ where: { id: "synthetic-member" } })).authVersion).toBe(2);
    deploy("prisma/schema.prisma");
    expect((await prisma.appUser.findUniqueOrThrow({ where: { id: "synthetic-member" } })).authVersion).toBe(2);
  }, 180_000);
});
