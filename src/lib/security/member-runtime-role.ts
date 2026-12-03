import { Prisma, type PrismaClient } from "@prisma/client";
import { ident, scramVerifier } from "./runtime-role";

const DATA_TABLES = ["MemberSource", "MemberPost", "MemberKeyword"] as const;
const REQUIRED_TABLES = ["PersonalWorkspace", ...DATA_TABLES] as const;

/** A dedicated login inherits only workspace-scoped member data privileges. */
export function memberRuntimeRolePlan(schema: string, login: string, password: string) {
  if (!/^mybot_member(?:_[a-z0-9_]{1,40})?$/.test(login)) throw new Error("Use a dedicated member login name");
  const group = `${login}_access`;
  const s = ident(schema), l = ident(login), g = ident(group);
  const verifier = scramVerifier(password);
  const workspaceScope = `"id" = NULLIF(current_setting('mybot.workspace_id', true), '') AND "status" = 'active'`;
  const scope = `"workspaceId" = NULLIF(current_setting('mybot.workspace_id', true), '') AND EXISTS (`
    + `SELECT 1 FROM ${s}."PersonalWorkspace" w WHERE w."id" = "workspaceId" AND w."status" = 'active')`;
  const statements = [
    `CREATE ROLE ${g} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`,
    `CREATE ROLE ${l} LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${verifier}'`,
    `GRANT ${g} TO ${l}`,
    `GRANT USAGE ON SCHEMA ${s} TO ${g}`,
    `GRANT SELECT ON TABLE ${s}."PersonalWorkspace" TO ${g}`,
    `CREATE POLICY ${g} ON ${s}."PersonalWorkspace" FOR SELECT TO ${g} USING (${workspaceScope})`,
  ];
  for (const table of DATA_TABLES) {
    const target = `${s}.${ident(table)}`;
    statements.push(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ${target} TO ${g}`);
    statements.push(`CREATE POLICY ${g} ON ${target} TO ${g} USING (${scope}) WITH CHECK (${scope})`);
  }
  return { schema, login, group, tables: [...REQUIRED_TABLES], statements };
}

export async function provisionMemberRuntimeRole(db: PrismaClient, schema: string, login: string, password: string) {
  const plan = memberRuntimeRolePlan(schema, login, password);
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(71024, 20)`;
    const existing = await tx.$queryRaw<{ name: string }[]>`
      SELECT rolname AS name FROM pg_roles WHERE rolname IN (${login}, ${plan.group})`;
    if (existing.length) throw new Error("Member runtime role already exists; refusing to change credentials or privileges");
    const tables = await tx.$queryRaw<{ name: string; enabled: boolean }[]>`
      SELECT c.relname AS name, c.relrowsecurity AS enabled FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ${schema} AND c.relkind = 'r'`;
    if (plan.tables.some(name => !tables.some(table => table.name === name && table.enabled))) {
      throw new Error("Member migrations and RLS must be applied before provisioning access");
    }
    for (const statement of plan.statements) await tx.$executeRawUnsafe(statement);
    const [privileges] = await tx.$queryRaw<{ canCreate: boolean; canReadLegacy: boolean }[]>`
      SELECT has_schema_privilege(${login}, ${schema}, 'CREATE') AS "canCreate",
        has_table_privilege(${login}, ${`${schema}."Post"`}, 'SELECT') AS "canReadLegacy"`;
    if (privileges?.canCreate || privileges?.canReadLegacy) throw new Error("Member login has unexpected schema or legacy data access");
  }, { timeout: 180000 });
  return { login: plan.login, group: plan.group, tables: plan.tables.length };
}

/** Must be called with a server-derived workspace id and a dedicated member login. */
export async function withMemberWorkspace<T>(db: PrismaClient, workspaceId: string,
  callback: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  if (!workspaceId || workspaceId.length > 128 || !/^[A-Za-z0-9_-]+$/.test(workspaceId)) throw new Error("Invalid workspace id");
  return db.$transaction(async tx => {
    const [identity] = await tx.$queryRaw<{ role: string }[]>`SELECT current_user AS role`;
    if (!identity || !/^mybot_member(?:_[a-z0-9_]{1,40})?$/.test(identity.role)) {
      throw new Error("A dedicated member database login is required");
    }
    await tx.$queryRaw`SELECT set_config('mybot.workspace_id', ${workspaceId}, true)`;
    return callback(tx);
  });
}
