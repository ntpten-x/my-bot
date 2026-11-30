"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, Database, MessageSquareText, Radar, Workflow } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_GROUPS, type NavGroupId, type NavItem } from "./nav-config";
import {
  groupIdForPath,
  isNavItemActive,
  NAV_GROUPS_CHANGE_EVENT,
  NAV_GROUPS_STORAGE_KEY,
  readGroupOpenState,
  resolveGroupOpen,
  writeGroupOpenState,
} from "./nav-groups-state";
import styles from "./shell-chrome.module.css";

const groupIcons = { sources: Database, leads: Radar, messages: MessageSquareText, automation: Workflow } as const;

function NavLink({ item, pathname, unread, onNavigate, onIntent }: { item: NavItem; pathname: string; unread: number; onNavigate?: () => void; onIntent: (href: string) => void }) {
  const Icon = item.icon;
  const active = isNavItemActive(pathname, item.href);
  return <Link href={item.href} prefetch={false} onMouseEnter={() => onIntent(item.href)} onFocus={() => onIntent(item.href)} onClick={onNavigate} aria-current={active ? "page" : undefined}
    className={cn(styles.navLink, active && styles.navLinkActive)}>
    <Icon size={17} aria-hidden="true" /><span className={styles.navLinkText}>{item.label}</span>
    {item.href === "/notifications" && unread > 0 ? <span className={styles.unreadCount}>{unread}</span> : null}
  </Link>;
}

export function NavGroups({
  pathname,
  unread,
  onNavigate,
}: {
  pathname: string;
  unread: number;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const [stored, setStored] = useState(() => readGroupOpenState(null));
  const prefetchOnIntent = (href: string) => {
    // Identity pages carry current server data and must be fetched after edits.
    if (!href.startsWith("/admin/")) router.prefetch(href);
  };

  useEffect(() => {
    const sync = () => setStored(readGroupOpenState());
    const onStorage = (event: StorageEvent) => { if (event.key === NAV_GROUPS_STORAGE_KEY) sync(); };
    sync();
    window.addEventListener(NAV_GROUPS_CHANGE_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(NAV_GROUPS_CHANGE_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  function toggle(id: NavGroupId) {
    if (groupIdForPath(pathname) === id) return;
    const next = { ...stored, [id]: !stored[id] };
    setStored(next);
    writeGroupOpenState(next);
  }

  return (
    <div className={styles.navGroups}>
      {NAV_GROUPS.map((group) => {
        if (group.id === "start") return <section key={group.id} className={styles.quickLinks} aria-label="ทางลัด">
          {group.items.map(item => <NavLink key={item.href} item={item} pathname={pathname} unread={unread} onNavigate={onNavigate} onIntent={prefetchOnIntent} />)}
        </section>;
        if (group.id === "system" || group.id === "reports") return <section key={group.id} className={styles.navSection} aria-label={group.label}>
          <h2 className={styles.sectionLabel}>{group.label}</h2>
          <div className={styles.sectionLinks}>{group.items.map(item => <NavLink key={item.href} item={item} pathname={pathname} unread={unread} onNavigate={onNavigate} onIntent={prefetchOnIntent} />)}</div>
        </section>;
        const open = resolveGroupOpen(group.id, pathname, stored);
        const lockedOpen = groupIdForPath(pathname) === group.id;
        const GroupIcon = groupIcons[group.id as keyof typeof groupIcons];
        return (
          <section key={group.id} className={styles.collapsibleGroup} aria-label={group.label}>
            {group.id === "sources" ? <h2 className={styles.sectionLabel}>จัดการข้อมูล</h2> : null}
            <button
              type="button"
              aria-expanded={open}
              disabled={lockedOpen}
              aria-disabled={lockedOpen}
              onClick={() => toggle(group.id)}
              className={cn(styles.groupButton, open && styles.groupButtonOpen)}
            >
              <GroupIcon size={17} aria-hidden="true" /><span>{group.label}</span>
              <ChevronDown size={15} className={cn(styles.groupChevron, open && styles.groupChevronOpen)} />
            </button>
            {open ? (
              <div className={styles.groupLinks}>
                {group.items.map(item => <NavLink key={item.href} item={item} pathname={pathname} unread={unread} onNavigate={onNavigate} onIntent={prefetchOnIntent} />)}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
