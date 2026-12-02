import { planPermissionCeiling } from "../membership/role-plan-policy";

// This catalog is shared by the server and the role editor. Never trust a
// client-supplied role name, wildcard, or an unknown permission key.
export const PERMISSIONS = [
  ["dashboard.read", "ดูภาพรวม", "ข้อมูล", false],
  ["posts.read", "ดูและค้นหาโพสต์", "ข้อมูล", false],
  ["posts.update", "บันทึกและจัดการโพสต์", "ข้อมูล", false],
  ["posts.delete", "ลบโพสต์", "ข้อมูล", true],
  ["posts.export", "ส่งออกโพสต์", "ข้อมูล", true],
  ["pipeline.read", "ดูไปป์ไลน์", "ข้อมูล", false],
  ["pipeline.update", "เปลี่ยนสถานะลีด", "ข้อมูล", false],
  ["notes.manage", "จัดการบันทึกลีด", "ข้อมูล", false],
  ["sources.read", "ดูแหล่งข้อมูล", "แหล่งข้อมูล", false],
  ["sources.create", "เพิ่มแหล่งข้อมูล", "แหล่งข้อมูล", false],
  ["sources.update", "แก้ไขแหล่งข้อมูล", "แหล่งข้อมูล", false],
  ["sources.delete", "ลบแหล่งข้อมูล", "แหล่งข้อมูล", true],
  ["sources.fetch", "สั่งอ่านแหล่งข้อมูล", "แหล่งข้อมูล", false],
  ["taxonomy.read", "ดูหมวดและสินค้า", "แหล่งข้อมูล", false],
  ["taxonomy.manage", "จัดการหมวดและสินค้า", "แหล่งข้อมูล", false],
  ["keywords.manage", "จัดการคำสำคัญ", "แหล่งข้อมูล", false],
  ["templates.read", "ดูข้อความสำเร็จรูป", "ข้อความและกฎ", false],
  ["templates.manage", "จัดการข้อความสำเร็จรูป", "ข้อความและกฎ", false],
  ["rules.read", "ดูกฎ", "ข้อความและกฎ", false],
  ["rules.manage", "จัดการกฎ", "ข้อความและกฎ", false],
  ["reply_queue.read", "ดูคิวตอบ", "ข้อความและกฎ", false],
  ["reply_queue.manage", "จัดการคิวตอบ", "ข้อความและกฎ", false],
  ["comments.read", "ดูงานคอมเมนต์", "คอมเมนต์", false],
  ["comments.rules.manage", "จัดการกฎคอมเมนต์", "คอมเมนต์", true],
  ["comments.control", "เริ่มหรือหยุดการส่งคอมเมนต์", "คอมเมนต์", true],
  ["notifications.read", "ดูการแจ้งเตือน", "แจ้งเตือนและสรุป", false],
  ["notifications.manage", "จัดการการแจ้งเตือน", "แจ้งเตือนและสรุป", false],
  ["summaries.read", "ดูสรุป", "แจ้งเตือนและสรุป", false],
  ["summaries.send", "ส่งสรุปภายนอก", "แจ้งเตือนและสรุป", true],
  ["devices.read", "ดูอุปกรณ์", "อุปกรณ์", false],
  ["devices.pair", "จับคู่อุปกรณ์", "อุปกรณ์", true],
  ["devices.revoke", "เพิกถอนอุปกรณ์", "อุปกรณ์", true],
  ["collector.ingest", "รับโพสต์จากอุปกรณ์", "อุปกรณ์", false],
  ["workspace.settings.read", "ดูการตั้งค่าพื้นที่", "ตั้งค่า", false],
  ["workspace.settings.update", "แก้ไขการตั้งค่าพื้นที่", "ตั้งค่า", false],
  ["integrations.manage", "จัดการบริการเชื่อมต่อ", "ตั้งค่า", true],
  ["platform.users.read", "ดูรายชื่อผู้ใช้", "ดูแลระบบ", true],
  ["platform.users.manage", "ระงับหรือเปิดบัญชีผู้ใช้", "ดูแลระบบ", true],
  ["platform.users.assign_role", "เปลี่ยนบทบาทผู้ใช้", "ดูแลระบบ", true],
  ["platform.sessions.revoke", "เพิกถอน Session ผู้ใช้", "ดูแลระบบ", true],
  ["platform.roles.read", "ดูบทบาท", "ดูแลระบบ", true],
  ["platform.roles.manage", "จัดการบทบาทและสิทธิ์", "ดูแลระบบ", true],
  ["platform.roles.assign_default", "เลือกบทบาทผู้สมัครใหม่", "ดูแลระบบ", true],
  ["platform.system.read", "ดูสถานะระบบส่วนกลาง", "ดูแลระบบ", true],
  ["platform.system.manage", "จัดการระบบส่วนกลาง", "ดูแลระบบ", true],
  ["platform.audit.read", "ดูประวัติความปลอดภัย", "ดูแลระบบ", true],
  ["platform.backup.manage", "จัดการสำรองและกู้คืนข้อมูล", "ดูแลระบบ", true],
] as const;

export type Permission = typeof PERMISSIONS[number][0];
const known = new Set<string>(PERMISSIONS.map(([key]) => key));
export class PermissionError extends Error {}
const dependencies: Partial<Record<Permission, Permission[]>> = {
  "posts.update": ["posts.read"], "posts.delete": ["posts.read"], "posts.export": ["posts.read"],
  "pipeline.update": ["pipeline.read"], "notes.manage": ["pipeline.read"],
  "sources.create": ["sources.read"], "sources.update": ["sources.read"],
  "sources.delete": ["sources.read"], "sources.fetch": ["sources.read"],
  "taxonomy.manage": ["taxonomy.read"], "templates.manage": ["templates.read"],
  "rules.manage": ["rules.read"], "reply_queue.manage": ["reply_queue.read"],
  "comments.rules.manage": ["comments.read"], "comments.control": ["comments.read", "comments.rules.manage"],
  "notifications.manage": ["notifications.read"], "summaries.send": ["summaries.read"],
  "devices.pair": ["devices.read"], "devices.revoke": ["devices.read"], "collector.ingest": ["devices.read"],
  "workspace.settings.update": ["workspace.settings.read"], "integrations.manage": ["workspace.settings.read"],
  "platform.users.manage": ["platform.users.read"], "platform.users.assign_role": ["platform.users.read", "platform.roles.read"],
  "platform.sessions.revoke": ["platform.users.read"], "platform.roles.manage": ["platform.roles.read"],
  "platform.roles.assign_default": ["platform.roles.read"],
};

export function validatePermissions(input: readonly string[]): Permission[] {
  if (input.length > PERMISSIONS.length || input.some(key => !known.has(key))) throw new PermissionError("พบสิทธิ์ที่ระบบไม่รองรับ");
  const selected = [...new Set(input)] as Permission[];
  for (const key of selected) {
    if (dependencies[key]?.some(required => !selected.includes(required))) {
      throw new PermissionError(`สิทธิ์ ${key} ต้องมีสิทธิ์อ่านหรือสิทธิ์พื้นฐานของฟีเจอร์นั้นด้วย`);
    }
  }
  return selected.sort();
}

const member: Permission[] = [
  "dashboard.read", "posts.read", "posts.update", "pipeline.read", "pipeline.update", "notes.manage",
  "sources.read", "sources.create", "sources.update", "sources.fetch", "taxonomy.read", "taxonomy.manage",
  "keywords.manage", "templates.read", "templates.manage", "notifications.read", "notifications.manage",
  "summaries.read", "devices.read", "devices.pair", "devices.revoke", "collector.ingest",
  "workspace.settings.read", "workspace.settings.update",
  // These controls are only usable with a verified Pro subscription and the
  // independent browser-comment consent, pinning and quota checks.
  "rules.read", "rules.manage", "comments.read", "comments.rules.manage", "comments.control",
];
export const OWNER_ROLE = {
  id: "builtin_owner", name: "Super Admin", description: "เจ้าของระบบ สิทธิ์สูงสุด ผูกกับบัญชี Google เจ้าของเท่านั้น",
  permissions: PERMISSIONS.map(([key]) => key),
};
export const BUILTIN_ROLES = [
  { id: "builtin_member", name: "Member", description: "จัดการพื้นที่ของตนเอง คอมเมนต์ต้องมีแพ็ก Pro และความยินยอมแยก", permissions: member },
  { id: "builtin_viewer", name: "Viewer", description: "ดูข้อมูลในพื้นที่ของตนเองเท่านั้น", permissions: [
    "dashboard.read", "posts.read", "pipeline.read", "taxonomy.read", "templates.read", "notifications.read", "summaries.read",
  ] as Permission[] },
  { id: "builtin_operator", name: "Operator", description: "จัดการฟีด กฎและคิวตอบ โดยไม่ส่งคอมเมนต์", permissions: [
    ...member.filter(key => !key.startsWith("comments.")), "reply_queue.read", "reply_queue.manage",
  ] as Permission[] },
] as const;

// Deliberately NOT controlled by an environment flag. The legacy data plane
// must be fully tenant-scoped and tested before this can become true.
export const TENANT_FEATURES_READY = false;

export type VerifiedSubscription = {
  userId: string;
  workspaceId: string;
  planId: "trial" | "starter" | "pro";
  status: string;
  startsAt: Date;
  endsAt: Date;
  activationSource: "verified_payment" | "issued_trial";
};

type MemberAccessInput = {
  status: string;
  permissions: readonly string[];
  userId?: string;
  workspaceId?: string | null;
  workspaceStatus?: string;
  subscription?: VerifiedSubscription | null;
  now?: Date;
};

/** Pure policy for a future DB-backed member data plane; never call this with client input. */
export function memberPermissionsForVerifiedSubscription(input: MemberAccessInput): Permission[] {
  if (input.status !== "active") return [];
  const subscription = input.subscription;
  const now = input.now ?? new Date();
  if (!input.userId || !input.workspaceId || input.workspaceStatus !== "active" || !subscription
    || subscription.status !== "active"
    || subscription.userId !== input.userId || subscription.workspaceId !== input.workspaceId
    || !Number.isFinite(subscription.startsAt.getTime()) || !Number.isFinite(subscription.endsAt.getTime())
    || subscription.startsAt > now || subscription.endsAt <= now) return [];
  if (subscription.planId === "trial" ? subscription.activationSource !== "issued_trial"
    : subscription.activationSource !== "verified_payment") return [];
  const allowed = planPermissionCeiling(subscription.planId);
  const role = new Set(input.permissions);
  return allowed.filter(key => role.has(key));
}

export function effectivePermissions(input: MemberAccessInput & { isOwner: boolean }): Permission[] {
  if (input.status !== "active") return [];
  if (input.isOwner) return PERMISSIONS.map(([key]) => key);
  if (!TENANT_FEATURES_READY) return [];
  return memberPermissionsForVerifiedSubscription(input);
}
