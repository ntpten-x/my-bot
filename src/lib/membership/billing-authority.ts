import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { memberPermissionsForVerifiedSubscription, type Permission } from "../identity/permissions";
import { catalogSchema, planSchema } from "./catalog-schema";
import type { PlanCatalog, PlanId } from "./catalog";

export class BillingStateError extends Error {}

/** Save an immutable server-priced plan version; never accept a browser quote here. */
export async function savePlanVersion(db: PrismaClient, catalog: PlanCatalog, planId: PlanId) {
  const parsed = catalogSchema.parse(catalog);
  const plan = parsed.plans.find(item => item.id === planId);
  if (!plan) throw new BillingStateError("Unknown plan");
  const saved = await db.membershipPlanVersion.upsert({
    where: { planId_catalogRevision: { planId, catalogRevision: parsed.revision } },
    create: { planId, catalogRevision: parsed.revision, snapshotJson: plan as Prisma.InputJsonValue,
      priceSatang: plan.priceSatang, currency: "THB", durationDays: plan.durationDays },
    update: {},
  });
  const snapshot = planSchema.parse(saved.snapshotJson);
  if (JSON.stringify(snapshot) !== JSON.stringify(plan) || saved.priceSatang !== plan.priceSatang
    || saved.currency !== "THB" || saved.durationDays !== plan.durationDays) {
    throw new BillingStateError("Plan revision was changed after it was saved");
  }
  return saved;
}

/** Purely reads DB authority. The member business gate remains independently closed. */
export async function readMemberEntitlement(db: PrismaClient, userId: string, workspaceId: string, now = new Date()) {
  if (!Number.isFinite(now.getTime())) throw new BillingStateError("Invalid time");
  const row = await db.memberSubscription.findFirst({
    where: { userId, workspaceId, status: "active", startsAt: { lte: now }, endsAt: { gt: now } },
    include: { user: { include: { role: { include: { permissions: true } } } }, workspace: true, planVersion: true },
  });
  if (!row || row.user.status !== "active" || row.workspace.status !== "active") return null;
  const plan = planSchema.safeParse(row.planVersion.snapshotJson);
  if (!plan.success || plan.data.id !== row.planVersion.planId || plan.data.priceSatang !== row.planVersion.priceSatang
    || plan.data.durationDays !== row.planVersion.durationDays || row.planVersion.currency !== "THB") return null;
  const permissions = memberPermissionsForVerifiedSubscription({
    userId, workspaceId, workspaceStatus: row.workspace.status, status: row.user.status,
    permissions: row.user.role.permissions.map(item => item.permissionKey), now,
    subscription: { userId: row.userId, workspaceId: row.workspaceId, planId: plan.data.id,
      status: row.status, startsAt: row.startsAt, endsAt: row.endsAt,
      activationSource: row.activationSource as "issued_trial" | "verified_payment" },
  });
  if (!permissions.length) return null;
  return { subscriptionId: row.id, plan: plan.data, permissions: permissions as Permission[],
    startsAt: row.startsAt, endsAt: row.endsAt, cancelAtPeriodEnd: row.cancelAtPeriodEnd };
}

function hashKey(value: string) {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(value)) throw new BillingStateError("Invalid idempotency key");
  return createHash("sha256").update(`mybot-usage-v1\0${value}`).digest("hex");
}

/** Serialize reservations on the counter row so concurrent workers cannot exceed a plan limit. */
export async function reserveMemberUsage(db: PrismaClient, counterId: string, key: string, quantity: number, now = new Date()) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || !Number.isFinite(now.getTime())) throw new BillingStateError("Invalid usage request");
  const idempotencyKeyHash = hashKey(key);
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "MemberUsageCounter" WHERE "id" = ${counterId} FOR UPDATE`;
    const counter = await tx.memberUsageCounter.findUnique({ where: { id: counterId },
      include: { subscription: { include: { user: true, workspace: true } } } });
    if (!counter) throw new BillingStateError("Usage counter missing");
    const existing = await tx.memberUsageReservation.findUnique({
      where: { counterId_idempotencyKeyHash: { counterId, idempotencyKeyHash } },
    });
    if (existing) {
      if (existing.quantity !== quantity) throw new BillingStateError("Idempotency key reused with different quantity");
      return existing;
    }
    const subscription = counter.subscription;
    if (subscription.status !== "active" || subscription.user.status !== "active"
      || subscription.workspace.status !== "active" || subscription.startsAt > now || subscription.endsAt <= now) {
      throw new BillingStateError("Subscription is inactive");
    }
    if (counter.used + counter.reserved + quantity > counter.limit) throw new BillingStateError("Usage quota exhausted");
    const reservation = await tx.memberUsageReservation.create({ data: { counterId, idempotencyKeyHash, quantity } });
    await tx.memberUsageCounter.update({ where: { id: counterId }, data: { reserved: { increment: quantity } } });
    return reservation;
  });
}

export async function settleMemberUsage(db: PrismaClient, reservationId: string, outcome: "committed" | "released") {
  return db.$transaction(async tx => {
    const reference = await tx.memberUsageReservation.findUnique({ where: { id: reservationId }, select: { counterId: true } });
    if (!reference) throw new BillingStateError("Usage reservation missing");
    await tx.$queryRaw`SELECT "id" FROM "MemberUsageCounter" WHERE "id" = ${reference.counterId} FOR UPDATE`;
    const row = await tx.memberUsageReservation.findUniqueOrThrow({ where: { id: reservationId } });
    if (row.status === outcome) return row;
    if (row.status !== "reserved") throw new BillingStateError("Usage reservation already settled");
    const updated = await tx.memberUsageReservation.update({ where: { id: reservationId }, data: { status: outcome } });
    await tx.memberUsageCounter.update({ where: { id: row.counterId }, data: {
      reserved: { decrement: row.quantity }, ...(outcome === "committed" ? { used: { increment: row.quantity } } : {}),
    } });
    return updated;
  });
}
