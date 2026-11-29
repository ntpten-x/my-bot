import { prisma } from "../prisma";

// Read-only catalog check: never seed roles or create OAuth state from a public
// status request. Keep credentials/table details out of the public response.
export async function identitySchemaReady() {
  const tables = await prisma.$queryRaw<{ name: string }[]>`
    SELECT tablename AS name FROM pg_catalog.pg_tables WHERE schemaname = current_schema()
      AND tablename = ANY(ARRAY['AccessRole','RolePermission','AppUser','PersonalWorkspace',
        'UserIdentity','IdentityState','GoogleOAuthAttempt','GoogleLoginChallenge','MemberSession'])
  `;
  return new Set(tables.map(table => table.name)).size === 9;
}
