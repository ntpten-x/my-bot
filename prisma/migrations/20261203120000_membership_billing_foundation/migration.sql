-- CreateTable
CREATE TABLE "MembershipPlanVersion" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "catalogRevision" INTEGER NOT NULL,
    "snapshotJson" JSONB NOT NULL,
    "priceSatang" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'THB',
    "durationDays" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipPlanVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "planVersionId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "activationSource" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberCheckoutIntent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "planVersionId" TEXT NOT NULL,
    "idempotencyKeyHash" TEXT NOT NULL,
    "amountSatang" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'THB',
    "provider" TEXT NOT NULL,
    "providerReference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberCheckoutIntent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberPaymentEvent" (
    "id" TEXT NOT NULL,
    "intentId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "amountSatang" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberPaymentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberInvoice" (
    "id" TEXT NOT NULL,
    "intentId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amountSatang" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "externalRef" TEXT,
    "issuedAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberUsageCounter" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "limit" INTEGER NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberUsageCounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberUsageReservation" (
    "id" TEXT NOT NULL,
    "counterId" TEXT NOT NULL,
    "idempotencyKeyHash" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'reserved',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberUsageReservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MembershipPlanVersion_planId_catalogRevision_key" ON "MembershipPlanVersion"("planId", "catalogRevision");

-- CreateIndex
CREATE INDEX "MemberSubscription_workspaceId_status_endsAt_idx" ON "MemberSubscription"("workspaceId", "status", "endsAt");

-- CreateIndex
CREATE INDEX "MemberSubscription_userId_status_idx" ON "MemberSubscription"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MemberSubscription_id_workspaceId_key" ON "MemberSubscription"("id", "workspaceId");

-- CreateIndex
CREATE INDEX "MemberCheckoutIntent_workspaceId_status_expiresAt_idx" ON "MemberCheckoutIntent"("workspaceId", "status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "MemberCheckoutIntent_userId_idempotencyKeyHash_key" ON "MemberCheckoutIntent"("userId", "idempotencyKeyHash");

-- CreateIndex
CREATE UNIQUE INDEX "MemberCheckoutIntent_provider_providerReference_key" ON "MemberCheckoutIntent"("provider", "providerReference");

-- CreateIndex
CREATE INDEX "MemberPaymentEvent_intentId_receivedAt_idx" ON "MemberPaymentEvent"("intentId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MemberPaymentEvent_provider_providerEventId_key" ON "MemberPaymentEvent"("provider", "providerEventId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberInvoice_intentId_key" ON "MemberInvoice"("intentId");

-- CreateIndex
CREATE INDEX "MemberUsageCounter_workspaceId_kind_idx" ON "MemberUsageCounter"("workspaceId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "MemberUsageCounter_subscriptionId_kind_key" ON "MemberUsageCounter"("subscriptionId", "kind");

-- CreateIndex
CREATE INDEX "MemberUsageReservation_status_createdAt_idx" ON "MemberUsageReservation"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MemberUsageReservation_counterId_idempotencyKeyHash_key" ON "MemberUsageReservation"("counterId", "idempotencyKeyHash");

-- CreateIndex
CREATE UNIQUE INDEX "PersonalWorkspace_id_ownerUserId_key" ON "PersonalWorkspace"("id", "ownerUserId");

-- AddForeignKey
ALTER TABLE "MemberSubscription" ADD CONSTRAINT "MemberSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "AppUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberSubscription" ADD CONSTRAINT "MemberSubscription_workspaceId_userId_fkey" FOREIGN KEY ("workspaceId", "userId") REFERENCES "PersonalWorkspace"("id", "ownerUserId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberSubscription" ADD CONSTRAINT "MemberSubscription_planVersionId_fkey" FOREIGN KEY ("planVersionId") REFERENCES "MembershipPlanVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberCheckoutIntent" ADD CONSTRAINT "MemberCheckoutIntent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "AppUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberCheckoutIntent" ADD CONSTRAINT "MemberCheckoutIntent_workspaceId_userId_fkey" FOREIGN KEY ("workspaceId", "userId") REFERENCES "PersonalWorkspace"("id", "ownerUserId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberCheckoutIntent" ADD CONSTRAINT "MemberCheckoutIntent_planVersionId_fkey" FOREIGN KEY ("planVersionId") REFERENCES "MembershipPlanVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPaymentEvent" ADD CONSTRAINT "MemberPaymentEvent_intentId_fkey" FOREIGN KEY ("intentId") REFERENCES "MemberCheckoutIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberInvoice" ADD CONSTRAINT "MemberInvoice_intentId_fkey" FOREIGN KEY ("intentId") REFERENCES "MemberCheckoutIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberUsageCounter" ADD CONSTRAINT "MemberUsageCounter_subscriptionId_workspaceId_fkey" FOREIGN KEY ("subscriptionId", "workspaceId") REFERENCES "MemberSubscription"("id", "workspaceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberUsageCounter" ADD CONSTRAINT "MemberUsageCounter_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "PersonalWorkspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberUsageReservation" ADD CONSTRAINT "MemberUsageReservation_counterId_fkey" FOREIGN KEY ("counterId") REFERENCES "MemberUsageCounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The schema is closed to member runtime access until the member data plane
-- has a separate workspace-scoped RLS role and every caller uses it.
ALTER TABLE "MembershipPlanVersion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MemberSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MemberCheckoutIntent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MemberPaymentEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MemberInvoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MemberUsageCounter" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MemberUsageReservation" ENABLE ROW LEVEL SECURITY;

-- Preserve the existing owner-only runtime and its encrypted backup path on
-- upgraded installations. Member requests must use a different, scoped role.
DO $$
DECLARE target_table TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mybot_app_access') THEN
    FOREACH target_table IN ARRAY ARRAY[
      'MembershipPlanVersion', 'MemberSubscription', 'MemberCheckoutIntent',
      'MemberPaymentEvent', 'MemberInvoice', 'MemberUsageCounter',
      'MemberUsageReservation'
    ] LOOP
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO mybot_app_access', target_table);
      EXECUTE format('CREATE POLICY mybot_app_access ON %I TO mybot_app_access USING (true) WITH CHECK (true)', target_table);
    END LOOP;
  END IF;
END $$;

ALTER TABLE "MembershipPlanVersion" ADD CONSTRAINT "MembershipPlanVersion_values_check"
  CHECK ("planId" IN ('trial', 'starter', 'pro') AND "catalogRevision" > 0
    AND "priceSatang" >= 0 AND "currency" = 'THB' AND "durationDays" > 0);
CREATE FUNCTION "member_plan_version_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."planId", NEW."catalogRevision", NEW."snapshotJson", NEW."priceSatang", NEW."currency", NEW."durationDays")
     IS DISTINCT FROM
     (OLD."planId", OLD."catalogRevision", OLD."snapshotJson", OLD."priceSatang", OLD."currency", OLD."durationDays") THEN
    RAISE EXCEPTION 'Member plan versions cannot be changed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "MemberPlanVersion_immutable" BEFORE UPDATE ON "MembershipPlanVersion"
  FOR EACH ROW EXECUTE FUNCTION "member_plan_version_immutable"();
ALTER TABLE "MemberSubscription" ADD CONSTRAINT "MemberSubscription_values_check"
  CHECK ("status" IN ('active', 'past_due', 'canceled', 'expired', 'paused')
    AND "activationSource" IN ('issued_trial', 'verified_payment')
    AND "startsAt" < "endsAt" AND "revision" > 0);
CREATE UNIQUE INDEX "MemberSubscription_one_active_workspace_key"
  ON "MemberSubscription" ("workspaceId") WHERE "status" = 'active';
ALTER TABLE "MemberCheckoutIntent" ADD CONSTRAINT "MemberCheckoutIntent_values_check"
  CHECK ("amountSatang" >= 0 AND "currency" = 'THB' AND length("provider") > 0
    AND "status" IN ('pending', 'confirmed', 'failed', 'expired', 'refunded'));
ALTER TABLE "MemberPaymentEvent" ADD CONSTRAINT "MemberPaymentEvent_values_check"
  CHECK ("amountSatang" >= 0 AND "currency" = 'THB' AND length("provider") > 0
    AND length("providerEventId") > 0 AND length("payloadHash") = 64);
ALTER TABLE "MemberInvoice" ADD CONSTRAINT "MemberInvoice_values_check"
  CHECK ("amountSatang" >= 0 AND "currency" = 'THB'
    AND "status" IN ('pending', 'issued', 'refunded', 'void'));
ALTER TABLE "MemberUsageCounter" ADD CONSTRAINT "MemberUsageCounter_values_check"
  CHECK ("limit" >= 0 AND "used" >= 0 AND "reserved" >= 0
    AND "used" + "reserved" <= "limit");
ALTER TABLE "MemberUsageReservation" ADD CONSTRAINT "MemberUsageReservation_values_check"
  CHECK ("quantity" > 0 AND "status" IN ('reserved', 'committed', 'released'));
