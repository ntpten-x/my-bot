-- Expand-only: no business rows move and no existing owner session is changed.
CREATE TABLE "AccessRole" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "revision" INTEGER NOT NULL DEFAULT 1,
  "protected" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "AccessRole_name_key" ON "AccessRole"("name");
CREATE TABLE "RolePermission" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "roleId" TEXT NOT NULL REFERENCES "AccessRole"("id") ON DELETE CASCADE,
  "permissionKey" TEXT NOT NULL,
  UNIQUE ("roleId", "permissionKey")
);
CREATE TABLE "AppUser" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL,
  "displayName" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'active', 'suspended')),
  "authVersion" INTEGER NOT NULL DEFAULT 1,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "roleId" TEXT NOT NULL REFERENCES "AccessRole"("id") ON DELETE RESTRICT,
  "legacyOwnerId" TEXT REFERENCES "Owner"("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "lastLoginAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "AppUser_email_key" ON "AppUser"("email");
CREATE UNIQUE INDEX "AppUser_legacyOwnerId_key" ON "AppUser"("legacyOwnerId");
CREATE INDEX "AppUser_status_createdAt_idx" ON "AppUser"("status", "createdAt");
CREATE TABLE "PersonalWorkspace" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "ownerUserId" TEXT NOT NULL REFERENCES "AppUser"("id") ON DELETE RESTRICT,
  "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'active', 'suspended')),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "PersonalWorkspace_ownerUserId_key" ON "PersonalWorkspace"("ownerUserId");
CREATE TABLE "UserIdentity" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "AppUser"("id") ON DELETE CASCADE,
  "provider" TEXT NOT NULL CHECK ("provider" = 'google'),
  "subject" TEXT NOT NULL,
  "verifiedEmail" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "UserIdentity_provider_subject_key" ON "UserIdentity"("provider", "subject");
CREATE INDEX "UserIdentity_userId_idx" ON "UserIdentity"("userId");
CREATE TABLE "IdentityState" (
  "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'platform' CHECK ("id" = 'platform'),
  "ownerUserId" TEXT REFERENCES "AppUser"("id") ON DELETE RESTRICT,
  "defaultRoleId" TEXT NOT NULL REFERENCES "AccessRole"("id") ON DELETE RESTRICT,
  "revision" INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX "IdentityState_ownerUserId_key" ON "IdentityState"("ownerUserId");
CREATE TABLE "GoogleOAuthAttempt" (
  "stateHash" TEXT NOT NULL PRIMARY KEY,
  "browserHash" TEXT NOT NULL,
  "verifierEnc" TEXT NOT NULL,
  "callbackUrl" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "GoogleOAuthAttempt_expiresAt_idx" ON "GoogleOAuthAttempt"("expiresAt");
CREATE TABLE "GoogleLoginChallenge" (
  "tokenHash" TEXT NOT NULL PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES "Owner"("id") ON DELETE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "AppUser"("id") ON DELETE CASCADE,
  "expectedAuthVersion" INTEGER NOT NULL,
  "userAuthVersion" INTEGER NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "GoogleLoginChallenge_expiresAt_idx" ON "GoogleLoginChallenge"("expiresAt");
CREATE TABLE "MemberSession" (
  "tokenHash" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "AppUser"("id") ON DELETE CASCADE,
  "authVersion" INTEGER NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "MemberSession_userId_idx" ON "MemberSession"("userId");
CREATE INDEX "MemberSession_expiresAt_idx" ON "MemberSession"("expiresAt");

-- No anon/authenticated client policies. Phase 1 is server-only; tenant business
-- access remains closed until scoped runtime roles/policies have been deployed.
ALTER TABLE "AccessRole" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RolePermission" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppUser" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PersonalWorkspace" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserIdentity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IdentityState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GoogleOAuthAttempt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GoogleLoginChallenge" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MemberSession" ENABLE ROW LEVEL SECURITY;
