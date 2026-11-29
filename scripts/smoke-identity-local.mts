// Isolated production UI/API acceptance using ONLY an explicitly configured, disposable
// Unix-socket PostgreSQL cluster. No owner credentials, .env or worker inherited.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, cp, symlink, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { provisionRuntimeRole, runtimeDatabaseUrl } from "../src/lib/security/runtime-role";

const root = process.cwd();
const base = new URL(process.env.TEST_DATABASE_URL || "postgresql://invalid");
const socket = base.searchParams.get("host") || "";
if (base.protocol !== "postgresql:" || base.hostname !== "localhost" || base.port !== "55440"
  || !/^\/tmp\/opencode\/mybot-identity-pg-[A-Za-z0-9]+$/.test(socket)) throw new Error("Use the isolated local identity test cluster only");
const schema = `test_identity_browser_${randomUUID().replaceAll("-", "")}`;
base.searchParams.set("schema", schema);
const url = base.toString();
const origin = "http://127.0.0.1:8138";
const directory = await mkdtemp("/tmp/opencode/mybot-identity-web-");
const env: NodeJS.ProcessEnv = {
  PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
  DATABASE_URL: url, DIRECT_URL: url, SECRET_STORE_DIRECTORY: "",
  AI_KEY_SECRET: "synthetic-identity-http-encryption-key-only",
  SECURITY_AUDIT_KEY: "synthetic-identity-http-audit-key-only",
  SESSION_SIGNING_KEY: "synthetic-identity-http-session-key-only",
  AUTH_URL: origin, AUTH_MODE: "google-only", SECURITY_RELEASE_READY: "1", SECURITY_REQUIRE_MFA: "1", GOOGLE_LOGIN_ENABLED: "0",
};
const db = new PrismaClient({ datasourceUrl: url, log: [] });
let seedDb: PrismaClient | undefined;
let server: ChildProcess | undefined;
let diagnostics = "";
const runtimeLogin = `test_ui_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
let provisioned = false;
try {
  execFileSync(process.execPath, [path.join(root, "node_modules/prisma/build/index.js"), "migrate", "deploy"], { cwd: root, env, stdio: "pipe" });
  for (const name of ["node_modules", ".next", "public"]) await symlink(path.join(root, name), path.join(directory, name), "dir");
  for (const name of ["package.json", "next.config.ts"]) await cp(path.join(root, name), path.join(directory, name));
  // Source modules read .env relative to cwd. Move before importing them so no
  // real notification credentials or provider configuration enter this process.
  process.chdir(directory);
  Object.assign(process.env, env);
  const registry = await import(pathToFileURL(path.join(root, "src/lib/identity/registry.ts")).href);
  const auth = await import(pathToFileURL(path.join(root, "src/lib/auth.ts")).href);
  const members = await import(pathToFileURL(path.join(root, "src/lib/identity/member-session.ts")).href);
  seedDb = (await import(pathToFileURL(path.join(root, "src/lib/prisma.ts")).href)).prisma;
  await db.owner.create({ data: { id: "synthetic-ui-owner", username: "synthetic-ui-owner", passwordHash: "synthetic-unusable-local-hash" } });
  const owner = await registry.registerGoogleIdentity({ subject: "synthetic-ui-owner", email: "owner@example.invalid", displayName: "Synthetic Owner" }, "owner@example.invalid");
  const member = await registry.registerGoogleIdentity({ subject: "synthetic-ui-member", email: "member@example.invalid", displayName: "Synthetic Member" }, "owner@example.invalid");
   const ownerToken = await auth.createSession(owner.owner.id, owner.owner.passwordHash, undefined, {
     userId: owner.user.id, authVersion: owner.user.authVersion, ownerVersion: owner.owner.authVersion,
   });
   const memberToken = await members.createMemberSession(member.user.id, member.user.authVersion);
   const runtimePassword = randomBytes(48).toString("base64url");
   await provisionRuntimeRole(db, schema, runtimeLogin, runtimePassword); provisioned = true;
   env.DATABASE_URL = runtimeDatabaseUrl(url, runtimeLogin, runtimePassword);
   env.DIRECT_URL = "";
  const fixturePath = path.join(directory, "fixture.json");
  await writeFile(fixturePath, JSON.stringify({
    kind: "synthetic-identity-acceptance", schema, origin, expiresAt: Date.now() + 5 * 60000,
    ownerToken, memberToken, ownerUserId: owner.user.id, memberUserId: member.user.id, memberEmail: "member@example.invalid",
  }), { mode: 0o600 });
  await seedDb?.$disconnect();
  server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", "8138"], {
    cwd: directory, env, stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr!.on("data", chunk => { diagnostics = (diagnostics + String(chunk)).slice(-16000); });
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Isolated web start timed out")), 30000);
    server!.once("error", error => { clearTimeout(timeout); reject(error); });
    server!.once("exit", code => { clearTimeout(timeout); reject(new Error(`Isolated web exited (${code})`)); });
    server!.stdout!.on("data", data => {
      diagnostics = (diagnostics + String(data)).slice(-16000);
      if (String(data).includes("Ready in")) { clearTimeout(timeout); resolve(); }
    });
  });
  await new Promise<void>((resolve, reject) => {
    const browser = spawn(process.execPath, [path.join(root, "tests/browser/identity-admin.mjs")], {
      cwd: directory, env: { ...env, MYBOT_IDENTITY_FIXTURE: fixturePath }, stdio: "inherit",
    });
    browser.once("error", reject);
    browser.once("exit", code => code === 0 ? resolve() : reject(new Error("Synthetic identity browser acceptance failed")));
  });
} catch (error) {
  for (const value of Object.values(env)) if (value && value.length >= 16) diagnostics = diagnostics.replaceAll(value, "[redacted]");
  console.error("[identity-web] " + diagnostics.replace(/postgres(?:ql)?:\/\/[^\s"']+/g, "postgresql://[redacted]"));
  throw error;
} finally {
  if (server && server.exitCode === null) {
    const owned = server;
    await new Promise<void>(resolve => {
      const timeout = setTimeout(() => { owned.kill("SIGKILL"); resolve(); }, 5000);
      owned.once("exit", () => { clearTimeout(timeout); resolve(); });
      owned.kill("SIGTERM");
    });
  }
  await seedDb?.$disconnect();
  await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  if (provisioned) {
    await db.$executeRawUnsafe(`DROP ROLE "${runtimeLogin}"`);
    await db.$executeRawUnsafe(`DROP ROLE "${runtimeLogin}_access"`);
  }
  await db.$disconnect();
  process.chdir(root);
  await rm(directory, { recursive: true, force: true });
}
