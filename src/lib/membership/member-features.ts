import type { Permission } from "@/lib/identity/permissions";
import type { PlanId } from "./catalog";
import { planPermissionCeiling } from "./role-plan-policy";

export const MEMBER_FEATURES = [
  { id: "overview", label: "ภาพรวม", description: "ดูภาพรวมการดึงฟีดและโพสต์ที่พบ", permission: "posts.read" },
  { id: "feed", label: "ฟีดโพสต์", description: "ค้นหาและอ่านโพสต์ที่ระบบรวบรวม", permission: "posts.read" },
  { id: "sources", label: "แหล่งข้อมูล", description: "กำหนดกลุ่มหรือแหล่งข้อมูลที่ต้องการติดตาม", permission: "sources.read" },
  { id: "keywords", label: "คำสำคัญ", description: "จัดคำที่ช่วยคัดกรองโพสต์", permission: "keywords.manage" },
  { id: "comments", label: "คอมเมนต์อัตโนมัติ", description: "ตั้งกฎและตรวจคิวคอมเมนต์ก่อนเปิดส่ง", permission: "comments.control" },
] as const satisfies readonly { id: string; label: string; description: string; permission: Permission }[];

export type MemberFeatureId = (typeof MEMBER_FEATURES)[number]["id"];

export function isMemberFeatureId(value: string | undefined): value is MemberFeatureId {
  return MEMBER_FEATURES.some(feature => feature.id === value);
}

// Display-only plan comparison. This never grants a subscription or access.
export function planIncludesMemberFeature(planId: PlanId, featureId: MemberFeatureId) {
  const feature = MEMBER_FEATURES.find(item => item.id === featureId);
  return Boolean(feature && planPermissionCeiling(planId).includes(feature.permission));
}
