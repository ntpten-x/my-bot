import { describe, expect, it } from "vitest";
import { BUILTIN_ROLES, OWNER_ROLE, validatePermissions } from "../../src/lib/identity/permissions";
import {
  COMMENT_PLAN_PERMISSIONS, FEED_PLAN_PERMISSIONS, planPermissionCeiling, previewRolePlanMatch,
} from "../../src/lib/membership/role-plan-policy";

describe("plan and role compatibility preview", () => {
  it("keeps the feed and Pro presets valid under role permission dependencies", () => {
    expect(validatePermissions(FEED_PLAN_PERMISSIONS)).toHaveLength(FEED_PLAN_PERMISSIONS.length);
    expect(validatePermissions([...FEED_PLAN_PERMISSIONS, ...COMMENT_PLAN_PERMISSIONS]))
      .toHaveLength(FEED_PLAN_PERMISSIONS.length + COMMENT_PLAN_PERMISSIONS.length);
  });

  it("never gives Trial or Starter comment or platform permissions, even to a privileged role", () => {
    for (const plan of ["trial", "starter"] as const) {
      const result = previewRolePlanMatch(plan, OWNER_ROLE.permissions);
      expect(result.canCollectFeed).toBe(true);
      expect(result.canUseAutoComments).toBe(false);
      expect(result.effective).not.toContain("comments.control");
      expect(result.effective.some(key => key.startsWith("platform."))).toBe(false);
    }
  });

  it("makes the default Member role compatible with Pro but still gates comments by plan", () => {
    const result = previewRolePlanMatch("pro", BUILTIN_ROLES[0].permissions);
    expect(result.canCollectFeed).toBe(true);
    expect(result.canUseAutoComments).toBe(true);
    expect(result.missingComments).toEqual([]);
    expect(previewRolePlanMatch("starter", BUILTIN_ROLES[0].permissions).canUseAutoComments).toBe(false);
    expect(previewRolePlanMatch("pro", BUILTIN_ROLES[2].permissions).canUseAutoComments).toBe(false);
  });

  it("does not treat a Viewer or unknown plan as feed collection authority", () => {
    expect(previewRolePlanMatch("starter", BUILTIN_ROLES[1].permissions).canCollectFeed).toBe(false);
    expect(planPermissionCeiling("unknown" as "trial")).toEqual([]);
    expect(previewRolePlanMatch("unknown" as "trial", OWNER_ROLE.permissions).canCollectFeed).toBe(false);
  });
});
