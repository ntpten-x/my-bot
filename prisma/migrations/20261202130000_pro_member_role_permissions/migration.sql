-- The Member role is the default for new accounts. Its comment permissions
-- are inert until tenant isolation, verified Pro entitlement, quotas and
-- explicit browser-comment consent are independently enforced.
BEGIN;
INSERT INTO "RolePermission" ("id", "roleId", "permissionKey")
SELECT 'builtin_member_' || replace(permission_key, '.', '_'), 'builtin_member', permission_key
FROM (VALUES
  ('rules.read'), ('rules.manage'), ('comments.read'),
  ('comments.rules.manage'), ('comments.control')
) AS desired(permission_key)
WHERE EXISTS (SELECT 1 FROM "AccessRole" WHERE "id" = 'builtin_member')
ON CONFLICT ("roleId", "permissionKey") DO NOTHING;

UPDATE "AccessRole"
SET "description" = 'จัดการพื้นที่ของตนเอง คอมเมนต์ต้องมีแพ็ก Pro และความยินยอมแยก',
    "revision" = "revision" + 1,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'builtin_member';

-- Revoke existing credentials after a permission-template change.
DELETE FROM "MemberSession" WHERE "userId" IN
  (SELECT "id" FROM "AppUser" WHERE "roleId" = 'builtin_member');
UPDATE "AppUser" SET "authVersion" = "authVersion" + 1,
  "revision" = "revision" + 1, "updatedAt" = CURRENT_TIMESTAMP
WHERE "roleId" = 'builtin_member' AND "legacyOwnerId" IS NULL;
COMMIT;
