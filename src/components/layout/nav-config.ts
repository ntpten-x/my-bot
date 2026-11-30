import type { LucideIcon } from "lucide-react";
import {
  Activity, Bell, BookOpen, Bookmark, Bug, CreditCard, House, LayoutDashboard, Lightbulb,
  MessageSquareText, Radar, Rss, Settings, ShieldCheck, Sun, Tags, Users, Workflow,
} from "lucide-react";

export type NavGroupId = "start" | "system" | "sources" | "leads" | "messages" | "automation" | "reports";

export type NavItem = { href: string; label: string; icon: LucideIcon };
export type NavGroup = { id: NavGroupId; label: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "start",
    label: "หน้าหลัก",
    items: [
      { href: "/overview", label: "หน้าหลัก", icon: House },
      { href: "/getting-started", label: "เริ่มใช้งาน", icon: Activity },
    ],
  },
  {
    id: "system",
    label: "จัดการระบบ",
    items: [
      { href: "/admin/users", label: "ผู้ใช้", icon: Users },
      { href: "/admin/roles", label: "บทบาทและสิทธิ์", icon: ShieldCheck },
      { href: "/admin/plans", label: "แพ็กเกจสมาชิก", icon: CreditCard },
      { href: "/settings", label: "การตั้งค่า", icon: Settings },
      { href: "/notifications", label: "การแจ้งเตือน", icon: Bell },
      { href: "/learn", label: "เรียนรู้", icon: Lightbulb },
      { href: "/guide", label: "วิธีใช้", icon: BookOpen },
    ],
  },
  {
    id: "sources",
    label: "แหล่งข้อมูล",
    items: [
      { href: "/accounts", label: "บัญชี Facebook", icon: Users },
      { href: "/groups", label: "กลุ่ม Facebook", icon: Users },
      { href: "/sources", label: "แหล่งข้อมูล", icon: Rss },
      { href: "/parser", label: "ทดสอบตัวอ่าน", icon: Bug },
      { href: "/categories", label: "หมวดและคีย์เวิร์ด", icon: Tags },
    ],
  },
  {
    id: "leads",
    label: "ลีด",
    items: [
      { href: "/feed", label: "ฟีดลีด", icon: Radar },
      { href: "/pipeline", label: "ไปป์ไลน์", icon: Bookmark },
    ],
  },
  {
    id: "messages",
    label: "ข้อความ",
    items: [
      { href: "/messages", label: "จัดการข้อความ", icon: MessageSquareText },
      { href: "/templates", label: "ข้อความสำเร็จรูป", icon: MessageSquareText },
    ],
  },
  {
    id: "automation",
    label: "อัตโนมัติ",
    items: [
      { href: "/automation", label: "กฎและพื้นที่", icon: Workflow },
      { href: "/auto-comment", label: "คอมเมนต์อัตโนมัติ", icon: MessageSquareText },
    ],
  },
  {
    id: "reports",
    label: "รายงาน",
    items: [
      { href: "/dashboard", label: "สถิติ", icon: LayoutDashboard },
      { href: "/summaries", label: "สรุปรายวัน", icon: Sun },
    ],
  },
];
