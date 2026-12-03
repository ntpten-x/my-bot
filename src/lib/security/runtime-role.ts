import { Prisma, type PrismaClient } from "@prisma/client";
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";

export function ident(value: string) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(value)) throw new Error("Invalid database identifier");
  return `"${value}"`;
}
export function scramVerifier(password: string) {
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(password)) throw new Error("A generated runtime password is required");
  // PostgreSQL accepts a precomputed SCRAM verifier. Never put the plaintext
  // runtime password in CREATE ROLE text / statement logs / pg_stat_activity.
  // Generated passwords are ASCII, so no SASLprep normalization is needed.
  const salt = randomBytes(16), iterations = 4096;
  const salted = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const client = createHmac("sha256", salted).update("Client Key").digest();
  const stored = createHash("sha256").update(client).digest("base64");
  const server = createHmac("sha256", salted).update("Server Key").digest("base64");
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${stored}:${server}`;
}
export function runtimeRolePlan(schema: string, login: string, password: string) {
  const group = `${login}_access`;
  const s = ident(schema), l = ident(login), g = ident(group);
  const verifier = scramVerifier(password);
  const tables = Prisma.dmmf.datamodel.models.map(model => model.name);
  const statements = [
    `CREATE ROLE ${g} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`,
    `CREATE ROLE ${l} LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${verifier}'`,
    `GRANT ${g} TO ${l}`,
    `GRANT USAGE ON SCHEMA ${s} TO ${g}`,
  ];
  for (const table of tables) {
    const target = `${s}.${ident(table)}`;
    const rights = table === "SecurityAudit" ? "SELECT, INSERT"
      : table === "SecurityAuditHead" ? "SELECT, INSERT, UPDATE" : "SELECT, INSERT, UPDATE, DELETE";
    statements.push(`GRANT ${rights} ON TABLE ${target} TO ${g}`);
    statements.push(`CREATE POLICY ${g} ON ${target} TO ${g} USING (true) WITH CHECK (true)`);
  }
  return { schema, login, group, tables, statements };
}
export async function provisionRuntimeRole(db: PrismaClient, schema: string, login: string, password: string) {
  const plan = runtimeRolePlan(schema, login, password);
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(71024, 19)`;
    const existing = await tx.$queryRaw<{ name: string }[]>`
      SELECT rolname AS name FROM pg_roles WHERE rolname IN (${login}, ${plan.group})
    `;
    if (existing.length) throw new Error("Runtime role already exists; refusing to replace credentials or alter an unknown role");
    const tables = await tx.$queryRaw<{ name: string; enabled: boolean }[]>`
      SELECT c.relname AS name, c.relrowsecurity AS enabled FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ${schema} AND c.relkind = 'r'
    `;
    if (plan.tables.some(name => !tables.some(table => table.name === name && table.enabled))) {
      throw new Error("Apply and verify all RLS migrations before provisioning runtime access");
    }
    for (const statement of plan.statements) await tx.$executeRawUnsafe(statement);
    const [canCreate] = await tx.$queryRaw<{ allowed: boolean }[]>`
      SELECT has_schema_privilege(${login}, ${schema}, 'CREATE') AS allowed
    `;
    if (canCreate?.allowed) throw new Error("Runtime role inherits schema CREATE; fix provider/public grants before cutover");
  }, { timeout: 180000 });
  return { login: plan.login, group: plan.group, tables: plan.tables.length };
}
export function runtimeDatabaseUrl(current: string, login: string, password: string) {
  ident(login);
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(password)) throw new Error("Invalid generated password");
  const url = new URL(current);
  if (!["postgresql:", "postgres:"].includes(url.protocol)) throw new Error("PostgreSQL required");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    if (url.searchParams.get("sslmode") === "disable") throw new Error("Public runtime database connections require TLS");
    if (!url.searchParams.has("sslmode") || url.searchParams.get("sslmode") === "prefer") url.searchParams.set("sslmode", "require");
  }
  const old = decodeURIComponent(url.username);
  const suffix = old.includes(".") ? old.slice(old.indexOf(".")) : "";
  url.username = login + suffix; url.password = password;
  return url.toString();
}
