"use client";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Ban, Bell, CalendarDays, Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, Copy, Database, Eye, FolderSearch, LockKeyhole, MessageCircle, MessagesSquare, MonitorSmartphone, MoreVertical, Plus, Search, Settings2, ShieldCheck, Trash2, UserRound, Users, X } from "lucide-react";
import { api } from "@/components/api";
import { Button, Card, Input, Label, Select, Textarea } from "@/components/ui";
import { OWNER_ROLE, PERMISSIONS, validatePermissions } from "@/lib/identity/permissions";
import { COMMENT_PLAN_PERMISSIONS, FEED_PLAN_PERMISSIONS, previewRolePlanMatch } from "@/lib/membership/role-plan-policy";
import styles from "./identity-roles.module.css";
import userStyles from "./identity-users.module.css";

type Role = { id: string; name: string; description: string; revision: number; protected: boolean; userCount: number; permissions: string[] };
type User = { id: string; email: string; displayName: string; status: "pending" | "active" | "suspended"; roleId: string; revision: number; isOwner: boolean; createdAt: string; lastLoginAt: string | null };
export type IdentityAdminData = { users: User[]; total: number; summary: { total: number; active: number; pending: number; suspended: number }; roles: Role[]; state: { revision: number; defaultRoleId: string }; tenantFeaturesReady: boolean };
type Draft = { id?: string; revision?: number; name: string; description: string; permissions: string[] };
const emptyDraft = (): Draft => ({ name: "", description: "", permissions: [] });
const statusLabel = { pending: "รออนุมัติ", active: "ใช้งานอยู่", suspended: "ระงับการใช้งาน" };
const formatDate = (value: string | null) => value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "—";
const groups = [...new Set(PERMISSIONS.map(([, , group]) => group))];
const permissionLabel = new Map<string, string>(PERMISSIONS.map(([key, label]) => [key, label]));
const groupDescriptions: Record<string, string> = {
  "ข้อมูล": "ภาพรวม โพสต์ และไปป์ไลน์",
  "แหล่งข้อมูล": "แหล่งที่มา หมวด และคำสำคัญ",
  "ข้อความและกฎ": "ข้อความสำเร็จรูปและคิวตอบ",
  "คอมเมนต์": "งานคอมเมนต์และการส่ง",
  "แจ้งเตือนและสรุป": "การแจ้งเตือนและรายงาน",
  "อุปกรณ์": "อุปกรณ์เก็บข้อมูลและการจับคู่",
  "ตั้งค่า": "การตั้งค่าพื้นที่และบริการ",
  "ดูแลระบบ": "ผู้ใช้ บทบาท และระบบส่วนกลาง",
};
const groupIcons = {
  "ข้อมูล": Database, "แหล่งข้อมูล": FolderSearch, "ข้อความและกฎ": MessagesSquare,
  "คอมเมนต์": MessageCircle, "แจ้งเตือนและสรุป": Bell, "อุปกรณ์": MonitorSmartphone,
  "ตั้งค่า": Settings2, "ดูแลระบบ": ShieldCheck,
} as const;

export function IdentityAdmin({ view, initialData = null }: { view: "users" | "roles"; initialData?: IdentityAdminData | null }) {
  const [data, setData] = useState<IdentityAdminData | null>(initialData);
  const [query, setQuery] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const mutating = useRef(false);
  const [draft, setDraft] = useState<Draft>(() => {
    const first = view === "roles" ? initialData?.roles.find(role => role.id === "builtin_viewer") || initialData?.roles[0] : null;
    return first ? { id: first.id, revision: first.revision, name: first.name, description: first.description, permissions: [...first.permissions] } : emptyDraft();
  });
  const [review, setReview] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [selected, setSelected] = useState<User | null>(() => {
    const first = view === "users" ? initialData?.users.find(user => user.isOwner) || initialData?.users[0] : null;
    return first ? { ...first } : null;
  });
  const [editingUser, setEditingUser] = useState(false);
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [roleQuery, setRoleQuery] = useState("");
  const [permissionQuery, setPermissionQuery] = useState("");
  const [roleTab, setRoleTab] = useState<"permissions" | "general">("permissions");
  const roleInitialized = useRef(Boolean(initialData));
  const userInitialized = useRef(Boolean(initialData));
  const filtersChanged = useRef(false);
  const loadSequence = useRef(0);

  useEffect(() => {
    if (view !== "users" || searchInput === query) return;
    const timer = window.setTimeout(() => { setQuery(searchInput); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, query, view]);

  const load = useCallback(async (signal?: AbortSignal) => {
    const sequence = ++loadSequence.current;
    try {
      const params = new URLSearchParams({ q: query, page: String(page) });
      if (roleFilter) params.set("roleId", roleFilter);
      if (statusFilter) params.set("status", statusFilter);
      const next = await api<IdentityAdminData>(`/api/admin/identity?${params}`, { signal });
      if (sequence !== loadSequence.current) return true;
      setData(next);
      setError("");
      if (view === "users" && !userInitialized.current) {
        const first = next.users.find(user => user.isOwner) || next.users[0];
        setSelected(first ? { ...first } : null);
        userInitialized.current = true;
      }
      if (view === "roles" && !roleInitialized.current) {
        const first = next.roles.find(role => role.id === "builtin_viewer") || next.roles[0];
        if (first) setDraft({ id: first.id, revision: first.revision, name: first.name, description: first.description, permissions: [...first.permissions] });
        roleInitialized.current = true;
      }
      return true;
    }
    catch (error) { if (!signal?.aborted && sequence === loadSequence.current) setError(error instanceof Error ? error.message : "โหลดข้อมูลไม่สำเร็จ"); return false; }
  }, [query, page, roleFilter, statusFilter, view]);
  useEffect(() => {
    if (initialData && !filtersChanged.current && !query && page === 1 && !roleFilter && !statusFilter) return;
    filtersChanged.current = true;
    const controller = new AbortController();
    const sequence = loadSequence;
    void load(controller.signal);
    return () => { controller.abort(); sequence.current++; };
  }, [initialData, load, page, query, roleFilter, statusFilter]);

  async function mutate(body: unknown, message: string) {
    if (mutating.current) return false;
    mutating.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      await api("/api/admin/identity", { method: "POST", body: JSON.stringify(body) });
      const refreshed = await load();
      setNotice(refreshed ? message : `${message} แต่โหลดรายการล่าสุดไม่สำเร็จ กรุณารีเฟรชหน้า`);
      return true;
    }
    catch (error) { setError(error instanceof Error ? error.message : "บันทึกไม่สำเร็จ"); return false; }
    finally { mutating.current = false; setBusy(false); }
  }
  function edit(role?: Role, copy = false) {
    setDraft(role ? { id: copy ? undefined : role.id, revision: copy ? undefined : role.revision,
      name: copy ? `${role.name} สำเนา` : role.name, description: role.description, permissions: [...role.permissions] } : emptyDraft());
    setReview(false); setError(""); setNotice(""); setConfirmDelete(null);
    setPermissionQuery("");
    setRoleTab(role ? "permissions" : "general");
  }
  function submitRole(event: FormEvent) {
    event.preventDefault(); setError("");
    try { validatePermissions(draft.permissions); setReview(true); }
    catch (error) { setError(error instanceof Error ? error.message : "เลือกสิทธิ์ไม่ถูกต้อง"); }
  }
  const original = data?.roles.find(role => role.id === draft.id);
  const ownerRole = draft.id === OWNER_ROLE.id;
  const added = draft.permissions.filter(key => !original?.permissions.includes(key));
  const removed = original?.permissions.filter(key => !draft.permissions.includes(key)) || [];
  const roleChanged = !original || original.name !== draft.name || original.description !== draft.description || added.length > 0 || removed.length > 0;
  const starterMatch = previewRolePlanMatch("starter", draft.permissions);
  const proMatch = previewRolePlanMatch("pro", draft.permissions);
  function addPlanPermissions(keys: readonly string[]) {
    setDraft(current => ({ ...current, permissions: [...new Set([...current.permissions, ...keys])] }));
    setReview(false);
  }
  const matchingRoles = data?.roles.filter(role => `${role.name} ${role.description}`.toLocaleLowerCase().includes(roleQuery.toLocaleLowerCase())) || [];
  const normalizedPermissionQuery = permissionQuery.trim().toLocaleLowerCase();
  const visiblePermissions = PERMISSIONS.filter(([key, label, group]) => `${key} ${label} ${group}`.toLocaleLowerCase().includes(normalizedPermissionQuery));
  const roleIcon = (role: Role) => role.id === OWNER_ROLE.id ? <ShieldCheck size={21} /> : role.id === "builtin_viewer" ? <Eye size={21} /> : role.id === "builtin_operator" ? <Users size={21} /> : <UserRound size={21} />;
  const selectedRole = selected ? data?.roles.find(role => role.id === selected.roleId) : undefined;
  const selectedOriginal = selected ? data?.users.find(user => user.id === selected.id) : undefined;
  const userChanged = Boolean(selected && selectedOriginal && (selected.roleId !== selectedOriginal.roleId || selected.status !== selectedOriginal.status));

  return <div className={view === "roles" ? styles.page : userStyles.page}>
    <header className={view === "roles" ? styles.pageHeader : userStyles.pageHeader}>
      <div className={view === "roles" ? styles.titleWrap : userStyles.titleWrap}>
        <span className={view === "roles" ? styles.titleIcon : userStyles.titleIcon}>{view === "roles" ? <ShieldCheck size={25} /> : <Users size={25} />}</span>
        <div><h1 className={view === "roles" ? styles.pageTitle : userStyles.pageTitle}>{view === "users" ? "จัดการผู้ใช้" : "บทบาทและสิทธิ์"}</h1>
          <p className={view === "roles" ? styles.pageSubtitle : userStyles.pageSubtitle}>{view === "roles" ? "กำหนดบทบาทและสิทธิ์การใช้งานของผู้ใช้ในระบบ" : "จัดการบัญชีผู้ใช้ กำหนดบทบาท และควบคุมสิทธิ์การเข้าถึงในระบบ MY-BOT"}</p></div>
      </div>
      <nav className={view === "roles" ? styles.topNav : userStyles.topNav} aria-label="จัดการสิทธิ์">
        <Button asChild variant={view === "users" ? "default" : "outline"}><Link href="/admin/users" prefetch={false}><Users size={16} />ผู้ใช้</Link></Button>
        <Button asChild variant={view === "roles" ? "default" : "outline"}><Link href="/admin/roles" prefetch={false}><ShieldCheck size={16} />บทบาท</Link></Button>
      </nav>
    </header>
    {view === "roles" && data ? <div className={styles.stats} aria-label="ภาพรวมบทบาทและสิทธิ์">
      <div className={styles.stat}><span className={styles.statIcon}><Users size={23} /></span><div><span>บทบาททั้งหมด</span><strong>{data.roles.length}</strong></div></div>
      <div className={styles.stat}><span className={`${styles.statIcon} ${styles.green}`}><CircleCheck size={23} /></span><div><span>บทบาทที่มีผู้ใช้</span><strong>{data.roles.filter(role => role.userCount > 0).length}</strong></div></div>
      <div className={styles.stat}><span className={`${styles.statIcon} ${styles.slate}`}><LockKeyhole size={23} /></span><div><span>สิทธิ์ทั้งหมด</span><strong>{PERMISSIONS.length}</strong></div></div>
      <div className={styles.stat}><span className={styles.statIcon}><Users size={23} /></span><div><span>ผู้ใช้ในระบบ</span><strong>{data.total}</strong></div></div>
    </div> : null}
    <Card className={view === "roles" ? styles.phaseNotice : userStyles.phaseNotice}>
      <p className="font-medium">ระยะเตรียมระบบหลายผู้ใช้ — ยังไม่เปิดฟีเจอร์ข้อมูลส่วนตัว</p>
      <p className="text-muted">สร้าง Role และจัดการบัญชีได้ แต่ผู้สมัคร Google จะเข้าถึงได้เฉพาะหน้าบัญชี จนกว่าการแยกข้อมูลใน API, Worker และ Extension จะผ่านครบ การอนุมัติบัญชีหรือเพิ่ม Permission ยังไม่เปิดให้เข้าข้อมูลเดิม</p>
    </Card>
    {view === "users" && data ? <div className={userStyles.stats} aria-label="ภาพรวมผู้ใช้">
      <div className={userStyles.stat}><span className={userStyles.statIcon}><Users size={23} /></span><div><span>ผู้ใช้ทั้งหมด</span><strong>{data.summary.total} <small>คน</small></strong></div></div>
      <div className={`${userStyles.stat} ${userStyles.statActive}`}><span className={userStyles.statIcon}><CircleCheck size={23} /></span><div><span>ใช้งานอยู่</span><strong>{data.summary.active} <small>คน</small></strong></div></div>
      <div className={`${userStyles.stat} ${userStyles.statPending}`}><span className={userStyles.statIcon}><Clock3 size={23} /></span><div><span>รออนุมัติ</span><strong>{data.summary.pending} <small>คน</small></strong></div></div>
      <div className={`${userStyles.stat} ${userStyles.statSuspended}`}><span className={userStyles.statIcon}><Ban size={23} /></span><div><span>ระงับการใช้งาน</span><strong>{data.summary.suspended} <small>คน</small></strong></div></div>
    </div> : null}
    {error ? <div role="alert" className="rounded-xl border border-danger/40 bg-danger/5 p-4 text-sm text-danger">{error}
      <Link href="/settings/security" className="ml-2 underline">หน้าความปลอดภัย</Link></div> : null}
    {notice ? <p role="status" className="text-sm text-ok">{notice}</p> : null}
    {!data ? <p className="text-sm text-muted">{error ? "โหลดรายการไม่ได้ กรุณาตรวจข้อความด้านบน" : "กำลังโหลด…"}</p> : view === "users" ? <>
      <div className={userStyles.toolbar}>
        <label className={userStyles.search}><Search size={17} aria-hidden="true" /><span className="sr-only">ค้นหาผู้ใช้</span><input type="search" placeholder="ค้นหาชื่อผู้ใช้หรืออีเมล..." value={searchInput} onChange={event => { setSearchInput(event.target.value); setSelected(null); setEditingUser(false); }} /></label>
        <label className={userStyles.filter}><ShieldCheck size={16} aria-hidden="true" /><span className="sr-only">กรองตามบทบาท</span><select value={roleFilter} onChange={event => { setRoleFilter(event.target.value); setPage(1); setSelected(null); setEditingUser(false); }}><option value="">ทุกบทบาท</option>{data.roles.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
        <label className={userStyles.filter}><CircleCheck size={16} aria-hidden="true" /><span className="sr-only">กรองตามสถานะ</span><select value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setPage(1); setSelected(null); setEditingUser(false); }}><option value="">ทุกสถานะ</option><option value="active">ใช้งานอยู่</option><option value="pending">รออนุมัติ</option><option value="suspended">ระงับการใช้งาน</option></select></label>
        <span className={userStyles.toolbarCount}>พบ {data.total} บัญชี</span>
      </div>
      <div className={userStyles.workspace}>
        <section className={userStyles.tablePanel} aria-label="ตารางผู้ใช้">
          <div className={userStyles.tableScroll}><table>
            <caption className="sr-only">บัญชี Google ที่ตรงกับตัวกรอง จำนวน {data.total} บัญชี</caption>
            <thead><tr><th scope="col">ผู้ใช้</th><th scope="col">บทบาท</th><th scope="col">สถานะ</th><th scope="col">เข้าสู่ระบบล่าสุด</th><th scope="col">วันที่สร้าง</th><th scope="col">จัดการ</th></tr></thead>
            <tbody>{data.users.map(user => <tr key={user.id} className={selected?.id === user.id ? userStyles.selectedRow : ""}>
              <td><div className={userStyles.personCell}><span className={userStyles.avatar}>{(user.displayName || user.email).trim().charAt(0).toLocaleUpperCase()}</span><button type="button" className={userStyles.personButton} onClick={() => { setSelected({ ...user }); setEditingUser(false); }}><strong>{user.displayName || user.email}</strong><small>{user.email}</small></button></div></td>
              <td><span className={userStyles.roleBadge}>{user.isOwner ? "Super Admin · เจ้าของระบบ" : data.roles.find(role => role.id === user.roleId)?.name || "—"}</span></td>
              <td><span className={`${userStyles.statusBadge} ${userStyles[user.status]}`}><span />{statusLabel[user.status]}</span></td>
              <td>{formatDate(user.lastLoginAt)}</td><td>{formatDate(user.createdAt)}</td>
              <td><Button type="button" size="icon" variant="ghost" className={userStyles.rowAction} aria-label="จัดการ" title="จัดการ" disabled={user.isOwner || busy} onClick={() => { setSelected({ ...user }); setEditingUser(true); }}><MoreVertical size={17} /></Button></td>
            </tr>)}</tbody>
          </table></div>
          {!data.users.length ? <p className={userStyles.empty}>ไม่พบผู้ใช้ที่ตรงกับตัวกรอง บัญชีใหม่จะปรากฏหลังเข้าสู่ระบบ Google ครั้งแรก</p> : null}
          <div className={userStyles.tableFooter}><span>แสดง {data.users.length ? (page - 1) * 30 + 1 : 0}–{Math.min(page * 30, data.total)} จาก {data.total} รายการ</span><div><span>หน้า {page} / {Math.max(1, Math.ceil(data.total / 30))}</span><Button type="button" size="icon" variant="outline" aria-label="หน้าก่อนหน้า" disabled={page <= 1} onClick={() => { setPage(value => value - 1); setSelected(null); setEditingUser(false); }}><ChevronLeft size={16} /></Button><Button type="button" size="icon" variant="outline" aria-label="หน้าถัดไป" disabled={page * 30 >= data.total} onClick={() => { setPage(value => value + 1); setSelected(null); setEditingUser(false); }}><ChevronRight size={16} /></Button></div></div>
        </section>
        <aside className={userStyles.details} aria-label="รายละเอียดผู้ใช้">
          <div className={userStyles.detailsHeader}><h2>รายละเอียดผู้ใช้</h2>{selected ? <button type="button" aria-label="ปิดรายละเอียด" onClick={() => { setSelected(null); setEditingUser(false); }}><X size={18} /></button> : null}</div>
          {selected ? <div className={userStyles.detailsBody}>
            <div className={userStyles.profile}><span className={userStyles.profileAvatar}>{(selected.displayName || selected.email).trim().charAt(0).toLocaleUpperCase()}</span><div><strong>{selected.displayName || selected.email}</strong><small>{selected.email}</small><span className={`${userStyles.statusBadge} ${userStyles[selected.status]}`}><span />{statusLabel[selected.status]}</span></div></div>
            <dl className={userStyles.metadata}><div><dt><ShieldCheck size={15} />บทบาท</dt><dd>{selected.isOwner ? "Super Admin" : selectedRole?.name || "—"}</dd></div><div><dt><CalendarDays size={15} />วันที่สร้าง</dt><dd>{formatDate(selected.createdAt)}</dd></div><div><dt><Clock3 size={15} />เข้าสู่ระบบล่าสุด</dt><dd>{formatDate(selected.lastLoginAt)}</dd></div></dl>
            <section className={userStyles.permissionSummary}><h3><ShieldCheck size={16} />สิทธิ์ที่กำหนดไว้</h3>{(selectedRole?.permissions || []).slice(0, 3).map(key => <p key={key}><CircleCheck size={14} />{permissionLabel.get(key) || key}</p>)}<Link href="/admin/roles" prefetch={false}>ดูสิทธิ์ทั้งหมดของบทบาท →</Link></section>
            {selected.isOwner ? <p className={userStyles.ownerNote}>บัญชีเจ้าของระบบได้รับการป้องกัน ไม่สามารถเปลี่ยนบทบาทหรือระงับจากหน้านี้</p> : editingUser ? <div className={userStyles.editForm}>
              <h3>จัดการบัญชี</h3><div><Label htmlFor="user-role">บทบาท</Label><Select id="user-role" value={selected.roleId} onChange={event => setSelected({ ...selected, roleId: event.target.value })}>{data.roles.filter(role => role.id !== OWNER_ROLE.id).map(role => <option key={role.id} value={role.id}>{role.name}</option>)}</Select></div>
              <div><Label htmlFor="user-status">สถานะบัญชี</Label><Select id="user-status" value={selected.status} onChange={event => setSelected({ ...selected, status: event.target.value as User["status"] })}><option value="pending">รออนุมัติ</option><option value="active">ใช้งานอยู่</option><option value="suspended">ระงับการใช้งาน</option></Select></div>
              <p>การบันทึกจะเพิกถอน Session ของบัญชีนี้ การอนุมัติยังไม่เปิดข้อมูลธุรกิจจนกว่าการแยกข้อมูลจะครบ</p>
              <Button type="button" disabled={busy || !userChanged} onClick={async () => { if (await mutate({ action: "update_user", id: selected.id, revision: selected.revision, roleId: selected.roleId, status: selected.status }, "ปรับบัญชีและเพิกถอน Session แล้ว")) { setSelected(null); setEditingUser(false); } }}>ยืนยันและบันทึก</Button>
              <Button type="button" variant="outline" onClick={() => { const current = data.users.find(user => user.id === selected.id); if (current) setSelected({ ...current }); setEditingUser(false); }}>ยกเลิก</Button>
            </div> : <div className={userStyles.detailActions}><Button type="button" variant="outline" onClick={() => setEditingUser(true)}>เปลี่ยนบทบาทหรือสถานะ</Button><Button type="button" variant="outline" onClick={() => { setSelected({ ...selected, status: selected.status === "suspended" ? "active" : "suspended" }); setEditingUser(true); }}>{selected.status === "suspended" ? "เปิดบัญชี" : "ระงับการใช้งาน"}</Button><Button type="button" variant="outline" disabled={busy} onClick={async () => { if (await mutate({ action: "update_user", id: selected.id, revision: selected.revision, revoke: true }, "เพิกถอน Session แล้ว")) setSelected(null); }}>เพิกถอน Session</Button></div>}
          </div> : <p className={userStyles.emptyDetails}>เลือกผู้ใช้จากตารางเพื่อดูรายละเอียด</p>}
        </aside>
      </div>
    </> : <div className={styles.workspace}>
      <aside className={styles.roleList} aria-label="รายการบทบาท">
        <div className={styles.listHeader}><h2>รายการบทบาท</h2><Button type="button" size="sm" onClick={() => edit()}><Plus size={16} />สร้างบทบาท</Button></div>
        <label className={styles.search}><Search size={17} aria-hidden="true" /><span className="sr-only">ค้นหาบทบาท</span><input type="search" placeholder="ค้นหาบทบาท..." value={roleQuery} onChange={event => setRoleQuery(event.target.value)} /></label>
        <div className={styles.roleItems}>
          {matchingRoles.map(role => <div key={role.id} className={`${styles.roleItem} ${draft.id === role.id ? styles.selectedRole : ""}`}>
            <button type="button" className={styles.roleSelect} onClick={() => edit(role)} aria-current={draft.id === role.id ? "true" : undefined}>
              <span className={styles.roleIcon}>{roleIcon(role)}</span><span className={styles.roleText}><strong>{role.name}</strong><small>{role.description}</small></span><span className={styles.userCount}>ผู้ใช้ {role.userCount}</span>
            </button>
            <button type="button" className={styles.roleCopy} aria-label={`ทำสำเนาบทบาท ${role.name}`} title="ทำสำเนา" onClick={() => edit(role, true)}><Copy size={15} /></button>
            {data.state.defaultRoleId === role.id ? <span className={styles.defaultBadge}>บทบาทผู้สมัครใหม่</span> : null}
          </div>)}
          {!matchingRoles.length ? <p className={styles.empty}>ไม่พบบทบาทที่ค้นหา</p> : null}
        </div>
      </aside>
      <section className={styles.editor} aria-label="ตั้งค่าบทบาท">
        <form onSubmit={submitRole}>
          <div className={styles.editorHeader}>
            <span className={styles.editorIcon}>{original ? roleIcon(original) : <Plus size={25} />}</span>
            <div className={styles.editorTitle}><h2>{draft.id ? draft.name : "สร้างบทบาทใหม่"}</h2><span className={styles.editorTag}>{ownerRole ? "เจ้าของระบบ" : original ? data.state.defaultRoleId === original.id ? "บทบาทผู้สมัครใหม่" : "บทบาทที่กำหนดไว้" : "บทบาทใหม่"}</span><p>{draft.description || "ตั้งชื่อ อธิบาย และเลือกสิทธิ์สำหรับบทบาทนี้"}</p></div>
            {original ? <span className={styles.editorUsers}><Users size={15} />ผู้ใช้งาน: {original.userCount}</span> : null}
          </div>
          {original ? <div className={styles.tabs} aria-label="การตั้งค่าบทบาท">
            <button type="button" aria-pressed={roleTab === "general"} className={roleTab === "general" ? styles.activeTab : ""} onClick={() => setRoleTab("general")}>ตั้งค่าทั่วไป</button>
            <button type="button" aria-pressed={roleTab === "permissions"} className={roleTab === "permissions" ? styles.activeTab : ""} onClick={() => setRoleTab("permissions")}>สิทธิ์การเข้าถึง</button>
          </div> : null}
          <div className={styles.editorBody}>
            {ownerRole ? <p className={styles.ownerNotice}><LockKeyhole size={16} />Super Admin ผูกกับบัญชี Google เจ้าของที่ยืนยันแล้วเท่านั้น แก้ไขสิทธิ์หรือมอบให้บัญชีอื่นไม่ได้</p> : null}
            {roleTab === "general" || !original ? <div className={styles.generalFields}>
              <div><Label htmlFor="role-name">ชื่อบทบาท</Label><Input id="role-name" required maxLength={60} disabled={original?.protected} value={draft.name} onChange={event => { setDraft({ ...draft, name: event.target.value }); setReview(false); }} /></div>
              <div><Label htmlFor="role-description">คำอธิบาย</Label><Textarea id="role-description" disabled={ownerRole} maxLength={300} value={draft.description} onChange={event => { setDraft({ ...draft, description: event.target.value }); setReview(false); }} /></div>
              {original?.protected && !ownerRole ? <p className={styles.helpText}>ชื่อบทบาทตั้งต้นเปลี่ยนไม่ได้ หากต้องการชื่อใหม่ให้ทำสำเนาบทบาท</p> : null}
            </div> : null}
            {roleTab === "permissions" || !original ? <div className={styles.permissionsPanel}>
              <div className={styles.permissionsHeading}><div><h3>กำหนดสิทธิ์การเข้าถึง</h3><p>เลือกสิทธิ์ที่อนุญาตให้บทบาทนี้ใช้งานได้</p></div>
                <div className={styles.permissionTools}>
                  <label className={styles.search}><Search size={17} aria-hidden="true" /><span className="sr-only">ค้นหาสิทธิ์</span><input type="search" placeholder="ค้นหาสิทธิ์..." value={permissionQuery} onChange={event => setPermissionQuery(event.target.value)} /></label>
                  {!ownerRole ? <><Button type="button" variant="outline" size="sm" onClick={() => {
                    setDraft({ ...draft, permissions: [...new Set([...draft.permissions, ...visiblePermissions.map(([key]) => key)])] }); setReview(false);
                  }}><Check size={15} />{normalizedPermissionQuery ? "เลือกที่แสดง" : "เลือกทั้งหมด"}</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => {
                      const visibleKeys = new Set<string>(visiblePermissions.map(([key]) => key));
                      setDraft({ ...draft, permissions: draft.permissions.filter(key => !visibleKeys.has(key)) }); setReview(false);
                    }}>{normalizedPermissionQuery ? "ยกเลิกที่แสดง" : "ยกเลิกทั้งหมด"}</Button></> : null}
                </div>
              </div>
              <div className={styles.permissionGrid}>{groups.map(group => {
                const items = visiblePermissions.filter(([, , category]) => category === group);
                const GroupIcon = groupIcons[group as keyof typeof groupIcons];
                return items.length ? <fieldset key={group} disabled={ownerRole} className={styles.permissionGroup}>
                  <legend className="sr-only">{group}</legend><div className={styles.groupHeading}><span className={styles.groupIcon}><GroupIcon size={18} /></span><div><h4>{group} <span>{PERMISSIONS.filter(([, , category]) => category === group).length} สิทธิ์</span></h4><p>{groupDescriptions[group]}</p></div></div>
                  <div className={styles.checkList}>{items.map(([key, label, , risk]) => <label key={key} className={styles.permissionRow}><input type="checkbox" checked={draft.permissions.includes(key)} onChange={event => {
                    setDraft({ ...draft, permissions: event.target.checked ? [...draft.permissions, key] : draft.permissions.filter(value => value !== key) }); setReview(false);
                  }} /><span>{label}{risk ? <span className={styles.riskMark} title="สิทธิ์สำคัญ">สำคัญ</span> : null}</span></label>)}</div>
                </fieldset> : null;
              })}</div>
              {!visiblePermissions.length ? <p className={styles.empty}>ไม่พบสิทธิ์ที่ค้นหา</p> : null}
              {!ownerRole ? <section className={styles.planMatch} aria-label="ความเข้ากันได้กับแพ็กเกจ">
                <div className={styles.planMatchHeading}><h3>บทบาทนี้ใช้ร่วมกับแพ็กเกจได้อย่างไร</h3><p>แพ็กเกจเป็นเพดานสิทธิ์ ส่วนบทบาทกำหนดสิ่งที่คนในบัญชีทำได้จริง</p></div>
                <div className={styles.planMatchRows}>
                  <div><strong>ทดลอง / เริ่มต้น</strong><span className={starterMatch.canCollectFeed ? styles.planReady : styles.planMissing}>{starterMatch.canCollectFeed ? "พร้อมตั้งค่าและดึงฟีด" : `ขาดสิทธิ์ฟีด ${starterMatch.missingFeed.length} รายการ`}</span></div>
                  <div><strong>โปร</strong><span className={proMatch.canUseAutoComments ? styles.planReady : styles.planMissing}>{proMatch.canUseAutoComments ? "พร้อมด้าน Role สำหรับฟีดและคอมเมนต์" : `ขาดสิทธิ์ฟีด ${proMatch.missingFeed.length} / คอมเมนต์ ${proMatch.missingComments.length} รายการ`}</span></div>
                </div>
                <div className={styles.planPresetActions}>
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => addPlanPermissions(FEED_PLAN_PERMISSIONS)}>เติมสิทธิ์สำหรับฟีด</Button>
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => addPlanPermissions([...FEED_PLAN_PERMISSIONS, ...COMMENT_PLAN_PERMISSIONS])}>เติมสิทธิ์สำหรับโปร</Button>
                </div>
                <p className={styles.planMatchNote}>ปุ่มนี้เพิ่มสิทธิ์ลงในร่างบทบาทเท่านั้น ต้องทบทวนและบันทึกก่อน และยังไม่เปิดข้อมูลธุรกิจหรือการส่งคอมเมนต์จริง</p>
              </section> : null}
              <p className={styles.helpText}>สิทธิ์ที่เลือกยังไม่เปิดข้อมูลธุรกิจให้ผู้ใช้ทั่วไปในระยะนี้</p>
            </div> : null}
            {review ? <section className={styles.review} aria-label="ทบทวนก่อนบันทึก"><h3>ตรวจสอบก่อนบันทึก</h3>
              <p>มีผลต่อ {original?.userCount || 0} บัญชี และจะเพิกถอน Session ผู้ใช้ทั่วไปที่ใช้บทบาทนี้</p>
              <p><strong>เพิ่ม:</strong> {added.map(key => permissionLabel.get(key)).join(", ") || "ไม่มี"}</p><p><strong>ลด:</strong> {removed.map(key => permissionLabel.get(key)).join(", ") || "ไม่มี"}</p>
              <Button type="button" disabled={busy || !roleChanged} onClick={async () => { if (await mutate({ action: "save_role", ...draft }, "บันทึกบทบาทแล้ว")) { setReview(false); setDraft(emptyDraft()); setRoleTab("general"); } }}>{busy ? "กำลังบันทึก…" : "ยืนยันและบันทึกบทบาท"}</Button>
            </section> : null}
            {original && confirmDelete === original.id ? <div className={styles.deleteConfirm}><p>ยืนยันลบบทบาท “{original.name}” หรือไม่?</p><Button type="button" variant="danger" disabled={busy} onClick={async () => { if (await mutate({ action: "delete_role", id: original.id, revision: original.revision }, "ลบบทบาทแล้ว")) edit(); }}>ยืนยันลบ</Button><Button type="button" variant="ghost" onClick={() => setConfirmDelete(null)}>ยกเลิก</Button></div> : null}
          </div>
          <div className={styles.editorFooter}>
            <div className={styles.secondaryActions}>
              {original && !ownerRole && data.state.defaultRoleId !== original.id ? <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => mutate({ action: "default_role", id: original.id, revision: data.state.revision }, "เปลี่ยนบทบาทผู้สมัครใหม่แล้ว")}>ใช้กับผู้สมัครใหม่</Button> : null}
              {original && !original.protected && !original.userCount && data.state.defaultRoleId !== original.id ? <Button type="button" variant="danger" size="sm" className={styles.deleteButton} disabled={busy} onClick={() => setConfirmDelete(original.id)}><Trash2 size={15} />ลบบทบาท</Button> : null}
            </div>
            <div className={styles.primaryActions}><Button type="button" variant="outline" disabled={busy} onClick={() => original ? edit(original) : edit()}>ยกเลิก</Button>{!ownerRole ? <Button type="submit" disabled={busy || !roleChanged}><Check size={17} />ทบทวนการเปลี่ยนแปลง</Button> : null}</div>
          </div>
        </form>
      </section>
    </div>}
  </div>;
}
