import type { Permission } from "@/lib/identity/permissions";
import type { PlanId } from "./catalog";

// These are ceilings for a future verified subscription. They do not grant
// access by themselves: the member tenant gate and subscription are still off.
export const FEED_PLAN_PERMISSIONS = [
  "posts.read",
  "sources.read", "sources.create", "sources.update", "sources.fetch",
  "keywords.manage", "devices.read", "devices.pair", "collector.ingest",
] as const satisfies readonly Permission[];

export const COMMENT_PLAN_PERMISSIONS = [
  "templates.read", "templates.manage", "rules.read", "rules.manage",
  "comments.read", "comments.rules.manage", "comments.control",
] as const satisfies readonly Permission[];

const FEED_COLLECTION_REQUIRED = [
  "posts.read", "sources.read", "sources.create", "sources.update", "sources.fetch",
  "devices.read", "devices.pair", "collector.ingest",
] as const satisfies readonly Permission[];

const COMMENT_SETUP_REQUIRED = [
  "templates.read", "templates.manage", "rules.read", "rules.manage",
  "comments.read", "comments.rules.manage", "comments.control",
] as const satisfies readonly Permission[];

export function planPermissionCeiling(planId: PlanId): readonly Permission[] {
  switch (planId) {
    case "trial":
    case "starter": return FEED_PLAN_PERMISSIONS;
    case "pro": return [...FEED_PLAN_PERMISSIONS, ...COMMENT_PLAN_PERMISSIONS];
    default: return [];
  }
}

// Preview only. The current runtime does not call this to authorize requests.
export function previewRolePlanMatch(planId: PlanId, rolePermissions: readonly string[]) {
  const allowed = new Set<Permission>(planPermissionCeiling(planId));
  const role = new Set(rolePermissions);
  const effective = [...allowed].filter(key => role.has(key));
  const missingFeed = FEED_COLLECTION_REQUIRED.filter(key => !role.has(key));
  const missingComments = planId === "pro" ? COMMENT_SETUP_REQUIRED.filter(key => !role.has(key)) : [];
  return {
    effective,
    canReadFeed: effective.includes("posts.read"),
    canCollectFeed: allowed.has("collector.ingest") && missingFeed.length === 0,
    canUseAutoComments: allowed.has("comments.control") && missingComments.length === 0 && missingFeed.length === 0,
    missingFeed,
    missingComments,
  };
}
