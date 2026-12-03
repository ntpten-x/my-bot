CREATE TABLE "MemberSource" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "MemberPost" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "externalUrl" TEXT NOT NULL,
  "contentHash" TEXT NOT NULL,
  "authorName" TEXT NOT NULL DEFAULT '',
  "text" TEXT NOT NULL,
  "normalizedText" TEXT NOT NULL,
  "postedAt" TIMESTAMP(3),
  "intent" TEXT NOT NULL DEFAULT 'unknown',
  "score" INTEGER NOT NULL DEFAULT 0,
  "isRead" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "MemberKeyword" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "word" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "MemberDevice" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "tokenHint" TEXT NOT NULL DEFAULT '',
  "name" TEXT NOT NULL DEFAULT '',
  "revokedAt" TIMESTAMP(3),
  "lastSeenAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "MemberSource_workspaceId_enabled_idx" ON "MemberSource"("workspaceId", "enabled");
CREATE UNIQUE INDEX "MemberSource_id_workspaceId_key" ON "MemberSource"("id", "workspaceId");
CREATE UNIQUE INDEX "MemberSource_workspaceId_url_key" ON "MemberSource"("workspaceId", "url");
CREATE INDEX "MemberPost_workspaceId_createdAt_idx" ON "MemberPost"("workspaceId", "createdAt");
CREATE UNIQUE INDEX "MemberPost_workspaceId_contentHash_key" ON "MemberPost"("workspaceId", "contentHash");
CREATE UNIQUE INDEX "MemberPost_sourceId_externalUrl_key" ON "MemberPost"("sourceId", "externalUrl");
CREATE UNIQUE INDEX "MemberKeyword_workspaceId_word_type_key" ON "MemberKeyword"("workspaceId", "word", "type");
CREATE UNIQUE INDEX "MemberDevice_tokenHash_key" ON "MemberDevice"("tokenHash");
CREATE INDEX "MemberDevice_workspaceId_revokedAt_idx" ON "MemberDevice"("workspaceId", "revokedAt");

ALTER TABLE "MemberSource" ADD CONSTRAINT "MemberSource_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "PersonalWorkspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberPost" ADD CONSTRAINT "MemberPost_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "PersonalWorkspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberPost" ADD CONSTRAINT "MemberPost_sourceId_workspaceId_fkey"
  FOREIGN KEY ("sourceId", "workspaceId") REFERENCES "MemberSource"("id", "workspaceId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberKeyword" ADD CONSTRAINT "MemberKeyword_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "PersonalWorkspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberDevice" ADD CONSTRAINT "MemberDevice_workspaceId_userId_fkey"
  FOREIGN KEY ("workspaceId", "userId") REFERENCES "PersonalWorkspace"("id", "ownerUserId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberDevice" ADD CONSTRAINT "MemberDevice_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "AppUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "MemberSource" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MemberPost" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MemberKeyword" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MemberDevice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MemberSource" ADD CONSTRAINT "MemberSource_type_check"
  CHECK ("type" IN ('facebook_group', 'facebook_marketplace', 'rss', 'web_board'));
ALTER TABLE "MemberPost" ADD CONSTRAINT "MemberPost_score_check" CHECK ("score" BETWEEN 0 AND 100);
ALTER TABLE "MemberKeyword" ADD CONSTRAINT "MemberKeyword_type_check" CHECK ("type" IN ('watch', 'forbidden'));
ALTER TABLE "MemberDevice" ADD CONSTRAINT "MemberDevice_tokenHash_check" CHECK (length("tokenHash") = 64);

-- Existing owner runtime may back up and administer these rows. A distinct
-- member role with workspace policies is required before member APIs open.
DO $$
DECLARE target_table TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mybot_app_access') THEN
    FOREACH target_table IN ARRAY ARRAY['MemberSource', 'MemberPost', 'MemberKeyword', 'MemberDevice'] LOOP
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO mybot_app_access', target_table);
      EXECUTE format('CREATE POLICY mybot_app_access ON %I TO mybot_app_access USING (true) WITH CHECK (true)', target_table);
    END LOOP;
  END IF;
END $$;
