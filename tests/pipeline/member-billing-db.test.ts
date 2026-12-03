import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";

const fixture = vi.hoisted(() => {
  const { createRequire } = process.getBuiltinModule("node:module");
  const helper = createRequire(`${process.cwd()}/package.json`)("./tests/helpers/pg-test-db.cjs");
  return { ...helper.setupTestDatabase("test_member_billing"), drop: helper.dropTestSchema };
});
import { prisma } from "../../src/lib/prisma";
import { DEFAULT_CATALOG } from "../../src/lib/membership/catalog";
import { BillingStateError, readMemberEntitlement, reserveMemberUsage, savePlanVersion, settleMemberUsage } from "../../src/lib/membership/billing-authority";
import { restoreDatabase, snapshotDatabase } from "../../src/lib/backup-format";
import { provisionMemberRuntimeRole, withMemberWorkspace } from "../../src/lib/security/member-runtime-role";

let memberLogin = "";

beforeAll(() => {
  if (!fixture.enabled) return;
  execFileSync(process.execPath, [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"], { stdio: "pipe" });
}, 180_000);
afterAll(async () => {
  if (!fixture.enabled) return;
  await fixture.drop(prisma, fixture.schema);
  if (memberLogin) {
    await prisma.$executeRawUnsafe(`DROP ROLE IF EXISTS "${memberLogin}"`);
    await prisma.$executeRawUnsafe(`DROP ROLE IF EXISTS "${memberLogin}_access"`);
  }
  await prisma.$disconnect();
  vi.unstubAllEnvs();
});

describe.skipIf(!fixture.enabled)("member billing authority on a disposable schema", () => {
  it("enforces workspace binding, immutable price, active period and RLS", async () => {
    const role = await prisma.accessRole.create({ data: {
      id: "synthetic-member-role", name: "Synthetic Member", permissions: { create: [{ permissionKey: "posts.read" }] },
    } });
    await prisma.identityState.create({ data: { id: "platform", defaultRoleId: role.id } });
    for (const id of ["member-a", "member-b"]) {
      await prisma.appUser.create({ data: { id, email: `${id}@example.invalid`, status: "active", roleId: role.id,
        workspace: { create: { id: `workspace-${id}`, status: "active" } } } });
    }
    const version = await savePlanVersion(prisma, DEFAULT_CATALOG, "pro");
    expect((await savePlanVersion(prisma, DEFAULT_CATALOG, "pro")).id).toBe(version.id);
    const altered = { ...DEFAULT_CATALOG, plans: DEFAULT_CATALOG.plans.map(plan =>
      plan.id === "pro" ? { ...plan, priceSatang: plan.priceSatang - 100 } : plan) };
    await expect(savePlanVersion(prisma, altered, "pro")).rejects.toBeInstanceOf(BillingStateError);
    await expect(prisma.membershipPlanVersion.update({
      where: { id: version.id }, data: { priceSatang: version.priceSatang - 100 },
    })).rejects.toThrow();

    const now = new Date("2026-12-03T12:00:00Z");
    const subscription = { userId: "member-a", workspaceId: "workspace-member-a", planVersionId: version.id,
      activationSource: "verified_payment", startsAt: new Date("2026-12-01T00:00:00Z"), endsAt: new Date("2026-12-31T00:00:00Z") };
    await expect(prisma.memberSubscription.create({ data: { ...subscription, workspaceId: "workspace-member-b" } })).rejects.toThrow();
    const saved = await prisma.memberSubscription.create({ data: subscription });
    await expect(prisma.memberSubscription.create({ data: { ...subscription, id: "second-active" } })).rejects.toThrow();
    expect((await readMemberEntitlement(prisma, "member-a", "workspace-member-a", now))?.permissions).toContain("posts.read");
    expect(await readMemberEntitlement(prisma, "member-a", "workspace-member-b", now)).toBeNull();
    expect(await readMemberEntitlement(prisma, "member-a", "workspace-member-a", subscription.endsAt)).toBeNull();

    await expect(prisma.memberCheckoutIntent.create({ data: {
      userId: "member-a", workspaceId: "workspace-member-b", planVersionId: version.id,
      idempotencyKeyHash: "synthetic-key", amountSatang: version.priceSatang,
      provider: "synthetic", expiresAt: new Date("2026-12-03T13:00:00Z"),
    } })).rejects.toThrow();
    const intent = await prisma.memberCheckoutIntent.create({ data: {
      userId: "member-a", workspaceId: "workspace-member-a", planVersionId: version.id,
      idempotencyKeyHash: "synthetic-key", amountSatang: version.priceSatang,
      provider: "synthetic", expiresAt: new Date("2026-12-03T13:00:00Z"),
    } });
    const event = { intentId: intent.id, provider: "synthetic", providerEventId: "event-1",
      eventType: "paid", payloadHash: "a".repeat(64), verified: true,
      amountSatang: version.priceSatang, currency: "THB" };
    await prisma.memberPaymentEvent.create({ data: event });
    await expect(prisma.memberPaymentEvent.create({ data: event })).rejects.toThrow();
    const enabled = await prisma.$queryRaw<{ relname: string; relrowsecurity: boolean }[]>`
      SELECT c.relname, c.relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema()
        AND c.relname IN ('MemberSubscription', 'MemberCheckoutIntent', 'MemberPaymentEvent', 'MemberUsageCounter')`;
    expect(enabled).toHaveLength(4);
    expect(enabled.every(row => row.relrowsecurity)).toBe(true);
    expect(saved.status).toBe("active");
  });

  it("keeps member sources, posts, keywords and devices bound to one workspace", async () => {
    const source = await prisma.memberSource.create({ data: {
      id: "source-a", workspaceId: "workspace-member-a", type: "facebook_group",
      name: "Synthetic group", url: "https://example.invalid/group-a",
    } });
    await expect(prisma.memberPost.create({ data: {
      workspaceId: "workspace-member-b", sourceId: source.id,
      externalUrl: "https://example.invalid/post-a", contentHash: "synthetic-post-a",
      text: "Synthetic post", normalizedText: "synthetic post",
    } })).rejects.toThrow();
    await prisma.memberPost.create({ data: {
      id: "post-a", workspaceId: "workspace-member-a", sourceId: source.id,
      externalUrl: "https://example.invalid/post-a", contentHash: "synthetic-post-a",
      text: "Synthetic post", normalizedText: "synthetic post",
    } });
    await prisma.memberKeyword.create({ data: {
      workspaceId: "workspace-member-a", word: "synthetic", type: "watch",
    } });
    await expect(prisma.memberDevice.create({ data: {
      workspaceId: "workspace-member-b", userId: "member-a",
      tokenHash: "a".repeat(64), name: "Synthetic device",
    } })).rejects.toThrow();
    await prisma.memberDevice.create({ data: {
      workspaceId: "workspace-member-a", userId: "member-a",
      tokenHash: "a".repeat(64), name: "Synthetic device",
    } });
    const enabled = await prisma.$queryRaw<{ relname: string; relrowsecurity: boolean }[]>`
      SELECT c.relname, c.relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema()
        AND c.relname IN ('MemberSource', 'MemberPost', 'MemberKeyword', 'MemberDevice')`;
    expect(enabled).toHaveLength(4);
    expect(enabled.every(row => row.relrowsecurity)).toBe(true);
    expect(await prisma.memberPost.count({ where: { workspaceId: "workspace-member-b" } })).toBe(0);
  });

  it("uses a distinct database login to enforce member workspace RLS", async () => {
    memberLogin = `mybot_member_${randomBytes(4).toString("hex")}`;
    const password = randomBytes(32).toString("base64url");
    await provisionMemberRuntimeRole(prisma, fixture.schema, memberLogin, password);
    await expect(provisionMemberRuntimeRole(prisma, fixture.schema, memberLogin, password))
      .rejects.toThrow(/already exists/);
    const url = new URL(process.env.TEST_DATABASE_URL!);
    url.username = memberLogin;
    url.password = password;
    url.searchParams.set("schema", fixture.schema);
    const memberDb = new PrismaClient({ datasourceUrl: url.toString() });
    try {
      await expect(withMemberWorkspace(prisma, "workspace-member-a", tx => tx.memberSource.findMany()))
        .rejects.toThrow(/dedicated member database login/);
      await prisma.memberSource.create({ data: { id: "source-b", workspaceId: "workspace-member-b",
        type: "facebook_group", name: "Synthetic B", url: "https://example.invalid/group-b" } });
      expect(await memberDb.memberSource.findMany()).toEqual([]);
      const a = await withMemberWorkspace(memberDb, "workspace-member-a", tx => tx.memberSource.findMany());
      const b = await withMemberWorkspace(memberDb, "workspace-member-b", tx => tx.memberSource.findMany());
      expect(a.map(row => row.id)).toEqual(["source-a"]);
      expect(b.map(row => row.id)).toEqual(["source-b"]);
      await prisma.personalWorkspace.update({ where: { id: "workspace-member-a" }, data: { status: "pending" } });
      expect(await withMemberWorkspace(memberDb, "workspace-member-a", tx => tx.memberSource.findMany())).toEqual([]);
      await expect(withMemberWorkspace(memberDb, "workspace-member-a", tx => tx.memberKeyword.create({ data: {
        workspaceId: "workspace-member-a", word: "blocked", type: "watch",
      } }))).rejects.toThrow();
      await prisma.personalWorkspace.update({ where: { id: "workspace-member-a" }, data: { status: "active" } });
      await withMemberWorkspace(memberDb, "workspace-member-a", tx => tx.memberKeyword.create({ data: {
        workspaceId: "workspace-member-a", word: "allowed", type: "watch",
      } }));
      await expect(withMemberWorkspace(memberDb, "workspace-member-a", tx => tx.memberSource.create({ data: {
        workspaceId: "workspace-member-b", type: "rss", name: "Forbidden",
        url: "https://example.invalid/forbidden",
      } }))).rejects.toThrow();
      await expect(memberDb.$queryRaw`SELECT 1 FROM "Post" LIMIT 1`).rejects.toThrow();
      await expect(memberDb.memberDevice.findMany()).rejects.toThrow();
      await expect(memberDb.memberSubscription.findMany()).rejects.toThrow();
    } finally { await memberDb.$disconnect(); }
  });

  it("serializes concurrent quota reservations and settles each key once", async () => {
    const subscription = await prisma.memberSubscription.findFirstOrThrow({ where: { userId: "member-a" } });
    const counter = await prisma.memberUsageCounter.create({ data: {
      subscriptionId: subscription.id, workspaceId: subscription.workspaceId, kind: "posts", limit: 2,
    } });
    const now = new Date("2026-12-03T12:00:00Z");
    const keys = ["a", "b", "c"];
    const results = await Promise.allSettled(keys.map(key =>
      reserveMemberUsage(prisma, counter.id, `synthetic-usage-key-${key}`, 1, now)));
    const accepted = results.flatMap((result, index) => result.status === "fulfilled" ? [{ key: keys[index], row: result.value }] : []);
    expect(accepted).toHaveLength(2);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    expect((await reserveMemberUsage(prisma, counter.id, `synthetic-usage-key-${accepted[0].key}`, 1, now)).id).toBe(accepted[0].row.id);
    await expect(reserveMemberUsage(prisma, counter.id, `synthetic-usage-key-${accepted[0].key}`, 2, now)).rejects.toBeInstanceOf(BillingStateError);
    await settleMemberUsage(prisma, accepted[0].row.id, "committed");
    await settleMemberUsage(prisma, accepted[0].row.id, "committed");
    await settleMemberUsage(prisma, accepted[1].row.id, "released");
    expect(await prisma.memberUsageCounter.findUniqueOrThrow({ where: { id: counter.id } })).toMatchObject({ used: 1, reserved: 0 });
    expect((await reserveMemberUsage(prisma, counter.id, "synthetic-usage-key-d", 1, now)).status).toBe("reserved");
    await prisma.memberSubscription.update({ where: { id: subscription.id }, data: { status: "paused" } });
    await expect(reserveMemberUsage(prisma, counter.id, "synthetic-usage-key-e", 1, now)).rejects.toBeInstanceOf(BillingStateError);
  });

  it("restores billing history without reviving entitlements or pending work", async () => {
    vi.stubEnv("SECURITY_AUDIT_KEY", "synthetic-member-billing-audit-key-32-chars");
    const subscription = await prisma.memberSubscription.findFirstOrThrow({ where: { userId: "member-a" } });
    await prisma.memberSubscription.update({ where: { id: subscription.id }, data: { status: "active" } });
    const backup = JSON.parse(JSON.stringify(await snapshotDatabase(prisma)));
    expect(backup.version).toBe(4);
    expect(backup.tables.MemberSubscription).toHaveLength(1);
    expect(backup.tables.MemberPost).toHaveLength(1);
    await restoreDatabase(prisma, backup);
    expect((await prisma.memberSubscription.findUniqueOrThrow({ where: { id: subscription.id } })).status).toBe("paused");
    expect((await prisma.personalWorkspace.findUniqueOrThrow({ where: { id: subscription.workspaceId } })).status).toBe("pending");
    expect((await prisma.memberCheckoutIntent.findFirstOrThrow()).status).toBe("expired");
    expect((await prisma.memberUsageCounter.findFirstOrThrow()).reserved).toBe(0);
    expect(await prisma.memberUsageReservation.count({ where: { status: "reserved" } })).toBe(0);
    expect((await prisma.memberDevice.findFirstOrThrow()).revokedAt).not.toBeNull();
    expect(await prisma.memberPost.count({ where: { workspaceId: "workspace-member-a" } })).toBe(1);
  }, 180_000);
});
