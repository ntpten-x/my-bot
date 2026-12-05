import { statfs, stat } from "node:fs/promises";
import path from "node:path";
import { prisma } from "./prisma";
import { getSettings, type AppSettings } from "./settings";
import { bangkokStart } from "./format";
import { APP_VERSION } from "./version";
import { EXPECTED_EXTENSION_VERSION, isCurrentExtensionVersion } from "./extension-heartbeat";
import { EXTENSION_SOURCE_TYPES, PRIORITY_LABEL, maxIntervalFor, normalizePriority } from "./scrape-plan";
import { STOP_REASON_LABEL, readerHealth } from "./scrape-runs";
import { coverageBySource } from "./coverage-data";
import type { Coverage } from "./coverage";
import { parseWatchState } from "./watchdog";
import { classificationStats } from "./classification-stats";
import { runtimeMetrics, type RuntimeMetrics } from "./metrics";
import {
  ageMs,
  bangkokLabel,
  diskLevel,
  formatBytes,
  heartbeatLevel,
  nextDailyRun,
  nextTimesRun,
  scrubSecrets,
  section,
  supabaseLabel,
  tabLifecycleCheck,
  thaiAgo,
  thaiDuration,
  versionLevel,
  workerLevel,
  worstLevel,
  type Check,
  type Level,
} from "./system-status";

const DAY_MS = 86400000;

export type AccountRow = {
  id: string;
  name: string;
  loggedIn: boolean;
  lastSeenAt: string;
  browser: string;
  profileLabel: string;
  postsCaptured: number;
  firstSeenAt: string;
};

export type ScrapeRow = {
  id: string;
  name: string;
  level: Level;
  kind: "group" | "marketplace";
  enabled: boolean;
  priority: "high" | "normal" | "low";
  intervalMinutes: number;
  currentIntervalMinutes: number;
  maxIntervalMinutes: number;
  lastRunAt: string | null;
  lastRunFound: number;
  lastRunNew: number;
  lastRunStop: string;
  nextRunAt: string | null;
  lastError: string;
  coverage: Coverage | null;
};

export type InstallRow = {
  id: string;
  version: string;
  browser: string;
  profileLabel: string;
  enabled: boolean;
  level: Level;
  lastSeenAt: string;
  fbLoggedIn: boolean;
  fbUserId: string | null;
  fbUserName: string;
  tabs: { title: string; url: string }[];
  lastError: string;
  lastErrorAt: string | null;
  lastPostAt: string | null;
  postsSent: number;
  errorCount24h: number;
  errorLog: { at: number; message: string; count: number }[];
  outboxSize: number;
};

function secretsOf(settings: AppSettings) {
  return [
    settings.groqApiKey,
    settings.geminiApiKey,
    settings.discordWebhook,
    settings.lineToken,
    settings.extensionToken,
    settings.smtpPass,
    process.env.DATABASE_URL ?? "",
    process.env.DIRECT_URL ?? "",
  ].filter(Boolean);
}

async function readSettingsMap(keys: string[]) {
  const rows = await prisma.setting.findMany({ where: { key: { in: keys } } });
  return Object.fromEntries(rows.map((row) => [row.key, row.value])) as Record<string, string | undefined>;
}

function parseJson<T>(value: string | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export async function collectSystemOverview(options: { fresh?: boolean } = {}) {
  void options;
  const now = Date.now();
  const todayStart = bangkokStart(0);
  const since24h = new Date(now - DAY_MS);

  const dbStarted = performance.now();
  const dbOk = await prisma
    .$queryRaw`SELECT 1`
    .then(() => true)
    .catch(() => false);
  const dbLatencyMs = Math.round(performance.now() - dbStarted);

  if (!dbOk) {
    const checks: Check[] = [
      {
        key: "db",
        label: "ฐานข้อมูล",
        level: "bad",
        value: "เชื่อมต่อไม่ได้",
        detail: supabaseLabel(process.env.DATABASE_URL),
        hint: "ตรวจอินเทอร์เน็ต และสถานะโปรเจกต์ใน Supabase (โปรเจกต์ฟรีอาจถูกพักถ้าไม่ได้ใช้นาน) ส่วนอื่นจะแสดงได้เมื่อฐานข้อมูลกลับมา",
      },
    ];
    return {
      generatedAt: new Date(now).toISOString(),
      overall: "bad" as Level,
      counts: { ok: 0, warn: 0, bad: 1, off: 0 } as Record<Level, number>,
      sections: [section("system", "ระบบอื่น ๆ", checks)],
      facebook: { loggedIn: null as boolean | null, accountCount: 0, loggedInCount: 0, accounts: [] as AccountRow[] },
      extension: { expectedVersion: EXPECTED_EXTENSION_VERSION, installs: [] as InstallRow[], openTabs: [] as { title: string; url: string }[] },
      scrape: [] as ScrapeRow[],
      activity: null as { postsToday: number; leadsToday: number } | null,
    };
  }

  const settings = await getSettings();
  const secrets = secretsOf(settings);
  const clean = (text: string) => scrubSecrets(text, secrets);

  const keys = [
    "worker_last_tick",
    "worker_started_at",
    "summary_last_day",
    "backup_last_day",
    "backup_last_error_at",
    "reply_queue_last_slot",
    "extension_last_seen",
    "extension_reading",
    "extension_capture",
    "extension_tab_status",
    "extension_bad_token_at",
    "notify_last_discord",
    "notify_last_line",
    "notify_last_email",
    "watchdog_state",
    "watchdog_checked_at",
    "worker_leader",
    "worker_perf",
  ];
  const [map, accounts, installs, facebookSources, postsToday, leadsToday, lastFbPost, fbErrors24h] =
    await Promise.all([
      readSettingsMap(keys),
      prisma.fbAccount.findMany({ orderBy: { lastSeenAt: "desc" } }),
      prisma.extensionHeartbeat.findMany({ orderBy: { lastSeenAt: "desc" }, take: 10 }),
      prisma.source.findMany({ where: { type: { in: [...EXTENSION_SOURCE_TYPES] } }, orderBy: { name: "asc" } }),
      prisma.post.count({ where: { createdAt: { gte: todayStart } } }),
      prisma.post.count({ where: { createdAt: { gte: todayStart }, intent: "buyer", isAd: false, forbiddenHit: false, duplicateOfId: null } }),
      prisma.post.findFirst({ where: { source: { type: { in: [...EXTENSION_SOURCE_TYPES] } } }, orderBy: { createdAt: "desc" }, select: { createdAt: true, source: { select: { name: true } } } }),
      prisma.fetchLog.findMany({
        where: { status: "error", createdAt: { gte: since24h }, source: { type: { in: [...EXTENSION_SOURCE_TYPES] } } },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { source: { select: { name: true } } },
      }),
    ]);
  // Classification aggregates are independent of the heartbeat and coverage checks below.
  const classificationPromise = classificationStats(now).catch(() => []);

  // ---------- Facebook accounts ----------
  // Only heartbeats from the last ~3 minutes count as "live". Older installs (warn ≤30 min)
  // used to keep "ล็อกอินแล้ว" green after a re-pair on a different Chrome profile.
  const activeInstalls = installs.filter((row) => heartbeatLevel(row.lastSeenAt, now) !== "bad");
  const liveInstalls = installs.filter((row) => heartbeatLevel(row.lastSeenAt, now) === "ok");
  const statusInstalls = liveInstalls.length ? liveInstalls : activeInstalls;
  const loggedInIds = new Set(statusInstalls.filter((row) => row.fbLoggedIn && row.fbUserId).map((row) => row.fbUserId as string));
  const anyRecentIdentity = statusInstalls.some((row) => row.fbCheckedAt);
  const facebookLoggedIn: boolean | null = statusInstalls.length ? (loggedInIds.size > 0 ? true : anyRecentIdentity ? false : null) : null;
  const accountRows: AccountRow[] = accounts.map((account) => ({
    id: account.id,
    name: account.name,
    loggedIn: loggedInIds.has(account.id),
    lastSeenAt: account.lastSeenAt.toISOString(),
    browser: account.browser,
    profileLabel: account.profileLabel,
    postsCaptured: account.postsCaptured,
    firstSeenAt: account.firstSeenAt.toISOString(),
  }));
  const fbChecks: Check[] = [
    {
      key: "fb-login",
      label: "ล็อกอิน Facebook ในเบราว์เซอร์",
      level: facebookLoggedIn === true ? "ok" : facebookLoggedIn === false ? "bad" : "warn",
      value: facebookLoggedIn === true ? "ล็อกอินแล้ว" : facebookLoggedIn === false ? "ยังไม่ได้ล็อกอิน" : "ยังไม่ทราบ",
      detail:
        facebookLoggedIn === null
          ? statusInstalls.length
            ? "ส่วนขยายยังไม่ได้เห็นหน้า Facebook เลยตั้งแต่เปิดเบราว์เซอร์"
            : "ยังไม่มีสัญญาณจากส่วนขยาย"
          : facebookLoggedIn === false && liveInstalls.length
            ? `ส่วนขยายออนไลน์ ${liveInstalls.length} เครื่อง แต่ยังไม่เห็นคุกกี้ล็อกอิน — รีเฟรช facebook.com ในโปรไฟล์ Chrome เดียวกับที่ติดส่วนขยาย`
            : `${loggedInIds.size} บัญชีที่ล็อกอินอยู่ตอนนี้`,
      hint:
        facebookLoggedIn === true
          ? undefined
          : facebookLoggedIn === false
            ? "ล็อกอิน Facebook ในโปรไฟล์ Chrome เดียวกับ MY-BOT แล้วกด F5 ที่แท็บ facebook.com (อย่าสลับไปโปรไฟล์ Bot อื่น)"
            : "เปิดแท็บ facebook.com สักครั้ง (ส่วนขยายต้องเป็นเวอร์ชัน 1.3.0 ขึ้นไป)",
    },
    {
      key: "fb-accounts",
      label: "จำนวนบัญชี Facebook ที่เคยเห็น",
      level: accountRows.length ? "ok" : "off",
      value: `${accountRows.length} บัญชี`,
      detail: accountRows.length ? accountRows.map((row) => `${row.name || "ไม่ทราบชื่อ"} (${row.id})`).join(", ") : "ยังไม่มีข้อมูล",
    },
  ];

  // ---------- Extension ----------
  const lastSeenSetting = map.extension_last_seen ?? null;
  const newest = installs[0] ?? null;
  const connectionAt = newest?.lastSeenAt.toISOString() ?? lastSeenSetting;
  const connLevel = heartbeatLevel(connectionAt, now);
  const badTokenAt = map.extension_bad_token_at ?? null;
  const badTokenRecent = (ageMs(badTokenAt, now) ?? Infinity) < 30 * 60 * 1000;
  const goodRecent = (ageMs(connectionAt, now) ?? Infinity) < 30 * 60 * 1000;
  const enabledFb = facebookSources.filter((source) => source.enabled);
  const openTabs = activeInstalls.flatMap((row) => parseJson<{ title: string; url: string }[]>(row.tabsJson, []));
  const lastErrors = activeInstalls.filter((row) => row.lastError && (ageMs(row.lastErrorAt, now) ?? Infinity) < DAY_MS);
  const liveVersionCounts = statusInstalls.reduce<Record<string, number>>((counts, row) => {
    const version = row.version || "unknown";
    counts[version] = (counts[version] || 0) + 1;
    return counts;
  }, {});
  const liveVersions = Object.keys(liveVersionCounts).sort();
  const mixedLiveVersions = liveVersions.length > 1;
  const oldLiveInstalls = statusInstalls.filter((row) => !isCurrentExtensionVersion(row.version));
  const extChecks: Check[] = [
    {
      key: "ext-connected",
      label: "ส่วนขยายเชื่อมต่อกับระบบ",
      level: connLevel,
      value: connLevel === "ok" ? "เชื่อมต่ออยู่" : connLevel === "warn" ? "เงียบไปสักพัก" : "ไม่ได้เชื่อมต่อ",
      detail: `สัญญาณล่าสุด ${thaiAgo(ageMs(connectionAt, now))}`,
      hint:
        connLevel === "ok"
          ? undefined
          : "เปิด Chrome ที่ติดตั้ง MY-BOT Lead Radar ไว้ ตรวจว่าเปิดใช้งานอยู่ที่ chrome://extensions และใส่ที่อยู่ http://localhost:8001 กับโทเคนในป๊อปอัปของส่วนขยายแล้ว",
    },
    {
      key: "ext-version",
      label: "เวอร์ชันส่วนขยาย",
      level: newest ? versionLevel(newest.version, EXPECTED_EXTENSION_VERSION) : lastSeenSetting ? "warn" : "off",
      value: newest ? `v${newest.version || "?"}` : lastSeenSetting ? "เวอร์ชันเก่า (ก่อน 1.3.0)" : "ไม่ทราบ",
      detail: `ระบบต้องการ v${EXPECTED_EXTENSION_VERSION}`,
      hint:
        newest && versionLevel(newest.version, EXPECTED_EXTENSION_VERSION) === "ok"
          ? undefined
          : "เปิด chrome://extensions แล้วกดปุ่มรีโหลด (↻) ที่ MY-BOT Lead Radar",
    },
    {
      key: "ext-mixed-versions",
      label: "รุ่นส่วนขยายที่ออนไลน์พร้อมกัน",
      level: !statusInstalls.length ? "off" : mixedLiveVersions ? "warn" : "ok",
      value: !statusInstalls.length
        ? "ยังไม่มี installation สด"
        : liveVersions.map((version) => `v${version} ×${liveVersionCounts[version]}`).join(" · "),
      detail: mixedLiveVersions ? `ควรเหลือเฉพาะ v${EXPECTED_EXTENSION_VERSION}` : `ตรงกับรุ่นที่ระบบต้องการ`,
      hint: mixedLiveVersions
        ? `ปิดหรืออัปเดต ${oldLiveInstalls.length} installation ที่ยังไม่ใช่ v${EXPECTED_EXTENSION_VERSION} — รุ่นเก่าจะไม่ได้รับงานอ่านแล้ว`
        : undefined,
    },
    {
      key: "ext-token",
      label: "โทเคนส่วนขยาย",
      level: !settings.extensionToken ? "bad" : badTokenRecent && !goodRecent ? "bad" : badTokenRecent ? "warn" : goodRecent ? "ok" : "off",
      value: !settings.extensionToken
        ? "ยังไม่ได้สร้างโทเคน"
        : badTokenRecent && !goodRecent
          ? "โทเคนไม่ถูกต้อง"
          : goodRecent
            ? "ถูกต้อง"
            : "ตั้งค่าแล้ว (ยังไม่มีสัญญาณยืนยัน)",
      detail: badTokenRecent ? `มีการเรียกด้วยโทเคนผิดเมื่อ ${thaiAgo(ageMs(badTokenAt, now))}` : undefined,
      hint: !settings.extensionToken || badTokenRecent ? "คัดลอกโทเคนจากหน้า ตั้งค่า แล้ววางในป๊อปอัปของส่วนขยาย กดบันทึก" : undefined,
    },
    (() => {
      const reading = parseJson<{ groupName?: string; phase?: string; startedAt?: number; at?: string } | null>(map.extension_reading, null);
      const readingAge = reading?.startedAt ? ageMs(new Date(reading.startedAt).toISOString(), now) : reading?.at ? ageMs(reading.at, now) : null;
      const liveReading = Boolean(reading?.groupName && readingAge !== null && readingAge < 5 * 60 * 1000);
      const phaseLabel = reading?.phase === "detail" ? "ข้อความเต็ม" : "ฟีด";
      return {
        key: "ext-reading",
        label: "กำลังอ่านกลุ่ม",
        level: (enabledFb.length ? (activeInstalls.some((row) => row.enabled) || !newest ? "ok" : "bad") : "off") as Level,
        value: liveReading
          ? `กำลังอ่าน: ${reading!.groupName} (${phaseLabel})`
          : `${enabledFb.length} กลุ่ม/Marketplace ที่เปิดไว้ · แท็บ Facebook ที่เปิดอยู่ ${openTabs.length} แท็บ`,
        detail: liveReading
          ? `เริ่ม ${thaiAgo(readingAge)} · ${enabledFb.length} แหล่งที่เปิด · แท็บ Facebook ${openTabs.length}`
          : enabledFb.length
            ? enabledFb.slice(0, 8).map((source) => source.name).join(", ")
            : "ยังไม่ได้เพิ่มกลุ่ม Facebook หรือ Marketplace",
        hint:
          newest && !activeInstalls.some((row) => row.enabled) && enabledFb.length
            ? "ส่วนขยายถูกพักไว้ — ติ๊ก “ดึงข้อมูลอัตโนมัติเบื้องหลัง” ในป๊อปอัปของส่วนขยาย"
            : "เปิด Chrome + ล็อกอิน Facebook ทิ้งไว้ ระบบอาจเปิดแท็บอ่านไว้ด้านหน้าระหว่างตามเก็บ แล้วคืนแท็บเดิมเมื่อพักอ่าน อย่าย่อหน้าต่างทั้งบาน",
      };
    })(),
    await (async () => {
      const r = await readerHealth(new Date(now)).catch(() => null);
      const stallPct = r && r.minimized ? r.stalledMinimized / r.minimized : 0;
      const ver = r && "extVersion" in r && r.extVersion ? String(r.extVersion) : EXPECTED_EXTENSION_VERSION;
      return {
        key: "ext-reader-health",
        label: "การอ่านเบื้องหลัง (24 ชม.)",
        level: (!r || !r.total ? "off" : stallPct >= 0.3 || r.throttled > 0 ? "warn" : "ok") as "ok" | "warn" | "off",
        value: r && r.total ? `${r.total} รอบ · นอกจอ/ย่อ ${r.minimized} · ค้าง ${r.stalled} (ขณะพื้นหลัง ${r.stalledMinimized}) · รีโหลดซ้ำ ${r.reloaded} · หน่วง ${r.throttled}` : "ยังไม่มีข้อมูล",
        detail: r && r.total
          ? `เฉพาะส่วนขยาย v${ver} · พบใหม่ ${r.fresh} · ${r.freshPerMinute} โพสต์/นาทีอ่าน · จบตรวจ ${r.completed} · นัดอ่านต่อ ${r.continuations} · กู้ฟีด ${r.recovering} · ผิดพลาด ${r.errors} รอบ · เฉลี่ย ${r.avgSeconds} วินาที/รอบ`
          : `ยังไม่มีรอบจากส่วนขยาย v${ver} ใน 24 ชม. (ไม่นับเวอร์ชันเก่า)`,
        hint: r && stallPct >= 0.3 ? "Chrome หน่วงแท็บพื้นหลังบ่อย — ลดจำนวนกลุ่มที่เปิด และเปิด Chrome ทิ้งไว้ (อย่าย่อหน้าต่าง Facebook ทั้งบาน)" : undefined,
      };
    })(),
    (() => {
      const capture = parseJson<{ pendingPosts?: number; oldestPendingAt?: number; parkedFeeds?: number; at?: string }>(map.extension_capture, {});
      const fresh = Boolean(capture.at && now - Date.parse(capture.at) < 180_000);
      const pending = fresh ? capture.pendingPosts || 0 : 0;
      const overdue = enabledFb.filter(source => source.nextRunAt && source.nextRunAt.getTime() < now);
      const maxOverdue = overdue.length ? Math.max(...overdue.map(source => now - source.nextRunAt!.getTime())) : 0;
      return {
        key: "ext-capture-progress",
        label: "คิวรับโพสต์และการอ่านต่อ",
        level: (!fresh ? "off" : pending || maxOverdue > 15 * 60_000 ? "warn" : "ok") as "off" | "warn" | "ok",
        value: fresh ? `รอส่ง ${pending} โพสต์ · แท็บรออ่านต่อ ${capture.parkedFeeds || 0}` : "รอ heartbeat จากส่วนขยาย",
        detail: `แหล่งเกินเวลานัด ${overdue.length} · รอนานสุด ${Math.round(maxOverdue / 60_000)} นาที${fresh && capture.oldestPendingAt ? ` · ข้อมูลรอส่งเก่าสุด ${thaiAgo(Math.max(0, now - capture.oldestPendingAt))}` : ""}`,
      };
    })(),
    tabLifecycleCheck(map.extension_tab_status, EXPECTED_EXTENSION_VERSION, now),
    {
      key: "ext-last-post",
      label: "โพสต์ล่าสุดที่ได้รับจาก Facebook",
      level: lastFbPost ? ((ageMs(lastFbPost.createdAt, now) ?? Infinity) < DAY_MS ? "ok" : "warn") : enabledFb.length ? "warn" : "off",
      value: lastFbPost ? thaiAgo(ageMs(lastFbPost.createdAt, now)) : "ยังไม่เคยได้รับ",
      detail: lastFbPost?.source?.name ? `จาก ${lastFbPost.source.name}` : undefined,
    },
    {
      key: "ext-errors",
      label: "ข้อผิดพลาด 24 ชม.",
      level: lastErrors.length || fbErrors24h.length ? "warn" : "ok",
      value: lastErrors.length || fbErrors24h.length ? `${lastErrors.length + fbErrors24h.length} รายการ` : "ไม่มี",
      detail: [
        ...lastErrors.map((row) => clean(row.lastError)),
        ...fbErrors24h.map((log) => `${log.source?.name ?? "กลุ่ม"}: ${clean(log.message)}`),
      ]
        .slice(0, 4)
        .join(" · ") || undefined,
    },
  ];
  const installRows: InstallRow[] = installs.map((row) => ({
    id: row.id.slice(0, 8),
    version: row.version,
    browser: row.browser,
    profileLabel: row.profileLabel,
    enabled: row.enabled,
    level: heartbeatLevel(row.lastSeenAt, now),
    lastSeenAt: row.lastSeenAt.toISOString(),
    fbLoggedIn: row.fbLoggedIn,
    fbUserId: row.fbUserId,
    fbUserName: row.fbUserName,
    tabs: parseJson<{ title: string; url: string }[]>(row.tabsJson, []).slice(0, 10),
    lastError: clean(row.lastError),
    lastErrorAt: row.lastErrorAt?.toISOString() ?? null,
    lastPostAt: row.lastPostAt?.toISOString() ?? null,
    postsSent: row.postsSent,
    errorCount24h: row.errorCount24h ?? 0,
    errorLog: parseJson<{ at: number; message: string; count: number }[]>(row.errorLogJson ?? "[]", [])
      .slice(0, 10)
      .map((entry) => ({ at: Number(entry.at) || 0, message: clean(String(entry.message || "")), count: Number(entry.count) || 1 })),
    outboxSize: row.outboxSize ?? 0,
  }));

  // ---------- Per-source scrape stats ----------
  const coverage = await coverageBySource(facebookSources.filter((source) => source.enabled), new Date(now));
  const scrapeLevels = new Map(facebookSources.map((source) => {
    const interval = source.currentIntervalMinutes || source.intervalMinutes;
    const overdueMs = source.nextRunAt ? now - source.nextRunAt.getTime() : 0;
    const coverageLevel = coverage.get(source.id)?.level;
    const level: Level = !source.enabled
      ? "off"
      : coverageLevel === "bad"
        ? "bad"
        : source.lastRunStop === "error" || overdueMs > Math.max(15, interval * 2) * 60_000 || coverageLevel === "warn"
          ? "warn"
          : "ok";
    return [source.id, level] as const;
  }));
  const scrapeRows: ScrapeRow[] = facebookSources.map((source) => ({
    coverage: coverage.get(source.id) ?? null,
    id: source.id,
    name: source.name,
    level: scrapeLevels.get(source.id) ?? "off",
    kind: source.type === "facebook_marketplace" ? "marketplace" : "group",
    enabled: source.enabled,
    priority: normalizePriority(source.priority),
    intervalMinutes: source.intervalMinutes,
    currentIntervalMinutes: source.currentIntervalMinutes || source.intervalMinutes,
    maxIntervalMinutes: maxIntervalFor(source.intervalMinutes),
    lastRunAt: source.lastRunAt?.toISOString() ?? null,
    lastRunFound: source.lastRunFound,
    lastRunNew: source.lastRunNew,
    lastRunStop: source.lastRunStop,
    nextRunAt: source.nextRunAt?.toISOString() ?? null,
    lastError: clean(source.lastError ?? ""),
  }));
  const scrapeChecks: Check[] = facebookSources.length
    ? facebookSources.slice(0, 20).map((source) => {
        const interval = source.currentIntervalMinutes || source.intervalMinutes;
        const overdueMs = source.nextRunAt ? now - source.nextRunAt.getTime() : 0;
        const cov = coverage.get(source.id);
        const level = scrapeLevels.get(source.id) ?? "off";
        const next = !source.enabled
          ? "ปิดอยู่"
          : !source.nextRunAt || overdueMs >= 0
            ? "ถึงรอบแล้ว"
            : `อีก ${Math.max(1, Math.round(-overdueMs / 60000))} นาที`;
        return {
          key: `scrape-${source.id}`,
          label: `${source.type === "facebook_marketplace" ? "Marketplace" : "กลุ่ม"}: ${source.name}`,
          level,
          value: (cov && source.enabled ? `ความครบ: ${cov.label} · ` : "") + (source.lastRunAt ? `ใหม่ ${source.lastRunNew} จาก ${source.lastRunFound} · ${thaiAgo(ageMs(source.lastRunAt, now))}` : "ยังไม่มีรอบอ่านแบบใหม่"),
          detail: `สำคัญ${PRIORITY_LABEL[normalizePriority(source.priority)]} · ตอนนี้ทุก ${Math.round(interval * 10) / 10} นาที (ตั้งไว้ ${source.intervalMinutes}) · รอบถัดไป ${next}${source.lastRunStop ? ` · หยุดเพราะ${STOP_REASON_LABEL[source.lastRunStop] ?? source.lastRunStop}` : ""}`,
          hint: cov?.reasons.length && source.enabled ? cov.reasons.join(" · ") : level === "warn" ? (source.lastError ? clean(source.lastError) : "เลยรอบมานาน ตรวจว่า Chrome และส่วนขยายเปิดอยู่") : undefined,
        };
      })
    : [{ key: "scrape-none", label: "แหล่งที่ส่วนขยายอ่าน", level: "off" as Level, value: "ยังไม่ได้เพิ่มกลุ่มหรือ Marketplace" }];
  const hiddenScrapeLevels = facebookSources.slice(20).map((source) => scrapeLevels.get(source.id) ?? "off");
  if (hiddenScrapeLevels.length) {
    const hiddenCounts = { ok: 0, warn: 0, bad: 0, off: 0 } as Record<Level, number>;
    for (const level of hiddenScrapeLevels) hiddenCounts[level] += 1;
    scrapeChecks.push({
      key: "scrape-more",
      label: `แหล่งข้อมูลที่เหลือ ${hiddenScrapeLevels.length} แหล่ง`,
      level: worstLevel(hiddenScrapeLevels),
      value: `ปกติ ${hiddenCounts.ok} · ควรดู ${hiddenCounts.warn} · มีปัญหา ${hiddenCounts.bad} · ปิด ${hiddenCounts.off}`,
      hint: hiddenCounts.bad || hiddenCounts.warn ? "เปิดหน้าแหล่งข้อมูลเพื่อดูสถานะของแต่ละแหล่ง" : undefined,
    });
  }

  // ---------- Others ----------
  const workerTick = map.worker_last_tick ?? null;
  const wLevel = workerLevel(workerTick, now);
  const summaryNext = nextDailyRun(settings.summaryTime, map.summary_last_day ?? null, new Date(now));
  const backupNext = nextDailyRun("03:00", map.backup_last_day ?? null, new Date(now));
  const replyNext = settings.replyQueueEnabled ? nextTimesRun(settings.replyQueueTimes, new Date(now)) : null;
  const channel = (key: "discord" | "line" | "email", label: string, configured: boolean): Check => {
    const last = parseJson<{ ok: boolean; message: string; at: string } | null>(map[`notify_last_${key}`], null);
    return {
      key: `notify-${key}`,
      label,
      level: !configured ? "off" : !last ? "ok" : last.ok ? "ok" : "bad",
      value: !configured ? "ยังไม่ได้ตั้งค่า" : last ? (last.ok ? "ส่งสำเร็จล่าสุด" : "ส่งล่าสุดไม่สำเร็จ") : "ตั้งค่าแล้ว (ยังไม่เคยส่ง)",
      detail: last ? `${thaiAgo(ageMs(last.at, now))}${last.message ? ` · ${clean(last.message)}` : ""}` : undefined,
      hint: configured && last && !last.ok ? "ตรวจค่าในหน้า ตั้งค่า > แจ้งเตือน แล้วกดทดสอบส่ง" : undefined,
    };
  };
  let disk: { free: number; total: number } | null = null;
  try {
    const info = await statfs(process.cwd());
    disk = { free: info.bavail * info.bsize, total: info.blocks * info.bsize };
  } catch {
    disk = null;
  }
  const backupFile = settings.lastBackupFile ? path.join(process.cwd(), settings.lastBackupFile) : "";
  const backupSize = backupFile ? await stat(backupFile).then((info) => info.size).catch(() => null) : null;
  const backupAge = ageMs(settings.lastBackupAt || null, now);
  const backupErrorAge = ageMs(map.backup_last_error_at ?? null, now);
  const workerStarted = map.worker_started_at ?? null;
  const processingWhere = { processingState: { in: ["pending_new", "pending_edit"] } };
  const [processingPending, processingFailed, oldestProcessing] = await Promise.all([
    prisma.post.count({ where: processingWhere }),
    prisma.post.count({ where: { ...processingWhere, processingError: { not: "" } } }),
    prisma.post.findFirst({ where: processingWhere, orderBy: { processingQueuedAt: "asc" }, select: { processingQueuedAt: true } }),
  ]);
  const processingAge = oldestProcessing ? Math.max(0, now - oldestProcessing.processingQueuedAt.getTime()) : 0;
  const webPerf = runtimeMetrics();
  const workerPerf = parseJson<RuntimeMetrics | null>(map.worker_perf, null);
  const workerPerfAge = workerPerf ? ageMs(workerPerf.at, now) : null;
  const workerDbP95 = workerPerf?.timings.db_query?.p95 ?? null;
  const webDbP95 = webPerf.timings.db_query?.p95 ?? null;
  const workerDbP99 = workerPerf?.timings.db_query?.p99 ?? null;
  const webDbP99 = webPerf.timings.db_query?.p99 ?? null;
  const workerLoop = workerPerf?.eventLoop ?? null;
  const webLoop = webPerf.eventLoop;
  const dbP95 = Math.max(workerDbP95 ?? 0, webDbP95 ?? 0);
  const perfLevel: Level = !dbP95 ? "off" : dbP95 > 2_000 ? "bad" : dbP95 > 750 ? "warn" : "ok";
  const otherChecks: Check[] = [
    {
      key: "post-processing", label: "คิวประมวลผลโพสต์ด้วยกฎ",
      level: processingAge > 300_000 ? "bad" : processingFailed || processingAge > 60_000 ? "warn" : "ok",
      value: `รอ ${processingPending} โพสต์ · รอลองใหม่ ${processingFailed}`,
      detail: processingPending ? `เก่าสุด ${thaiDuration(processingAge)} · กู้ต่อจากฐานข้อมูลได้เมื่อ Worker เริ่มใหม่` : "ประมวลผลครบแล้ว",
      hint: processingAge > 60_000 ? "ตรวจ Worker และฐานข้อมูล โพสต์ที่ประมวลผลไม่ครบจะยังไม่ถูกเลือกไปคอมเมนต์" : undefined,
    },
    {
      key: "db",
      label: "ฐานข้อมูล",
      level: dbOk ? (dbLatencyMs > 1500 ? "warn" : "ok") : "bad",
      value: dbOk ? `เชื่อมต่อได้ · ${dbLatencyMs} ms` : "เชื่อมต่อไม่ได้",
      detail: supabaseLabel(process.env.DATABASE_URL),
      hint: dbOk ? undefined : "ตรวจอินเทอร์เน็ต และสถานะโปรเจกต์ใน Supabase (โปรเจกต์ฟรีอาจถูกพักถ้าไม่ได้ใช้นาน)",
    },
    {
      key: "runtime-performance",
      label: "ประสิทธิภาพ runtime",
      level: perfLevel,
      value: dbP95 ? `DB p95 ${dbP95} ms · loop max ${webLoop.maxMs} ms · SSE เปิด ${webPerf.counters.sse_active}` : "ยังไม่มีตัวอย่างเพียงพอ",
      detail: [
        workerDbP95 != null ? `worker DB p95 ${workerDbP95} ms` : null,
        workerDbP99 != null ? `worker DB p99 ${workerDbP99} ms` : null,
        webDbP95 != null ? `web DB p95 ${webDbP95} ms` : null,
        webDbP99 != null ? `web DB p99 ${webDbP99} ms` : null,
        `web loop p99/max ${webLoop.p99Ms}/${webLoop.maxMs} ms`,
        workerLoop ? `worker loop p99/max ${workerLoop.p99Ms}/${workerLoop.maxMs} ms` : null,
        workerPerf ? `worker active/idle ${workerPerf.counters.worker_active_polls}/${workerPerf.counters.worker_idle_polls}` : null,
        workerPerf ? `worker RSS ${formatBytes(workerPerf.memoryRss)}` : null,
        workerPerfAge != null ? `snapshot ${thaiAgo(workerPerfAge)}` : null,
      ].filter(Boolean).join(" · ") || undefined,
      hint: perfLevel === "bad" || perfLevel === "warn" ? "ตรวจ DB latency, จำนวน query ต่อนาที และจำนวนแท็บ/SSE ที่เปิดค้าง" : undefined,
    },
    {
      key: "worker",
      label: "Worker (ตัวทำงานเบื้องหลัง)",
      level: wLevel,
      value: wLevel === "ok" ? "ทำงานอยู่" : wLevel === "warn" ? "ช้ากว่าปกติ" : "ไม่ทำงาน",
      detail: `รอบล่าสุด ${thaiAgo(ageMs(workerTick, now))}${workerStarted ? ` · ทำงานมา ${thaiDuration(ageMs(workerStarted, now) ?? 0)}` : ""}`,
      hint: wLevel === "ok" ? undefined : "รีสตาร์ต MY-BOT (สคริปต์ start-all) เพื่อให้ worker กลับมาทำงาน",
    },
    {
      key: "schedule",
      label: "งานตามเวลา (รอบถัดไป)",
      level: "ok",
      value: `สรุปรายวัน ${bangkokLabel(summaryNext)}`,
      detail: `สำรองข้อมูล ${bangkokLabel(backupNext)} · คิวตอบลีด ${settings.replyQueueEnabled ? bangkokLabel(replyNext) : "ปิดอยู่"}`,
    },
    channel("discord", "Discord", Boolean(settings.discordWebhook)),
    channel("line", "LINE", Boolean(settings.lineToken && settings.lineUserId)),
    {
      key: "backup",
      label: "สำรองข้อมูลล่าสุด",
      level: backupErrorAge != null && (backupAge == null || backupErrorAge < backupAge) ? "bad"
        : backupAge == null ? "warn" : backupAge < 2 * DAY_MS ? "ok" : "warn",
      value: backupErrorAge != null && (backupAge == null || backupErrorAge < backupAge)
        ? `ล้มเหลวล่าสุด ${thaiAgo(backupErrorAge)}`
        : backupAge == null ? "ยังไม่เคยสำรอง" : thaiAgo(backupAge),
      detail: settings.lastBackupFile ? `${path.basename(settings.lastBackupFile)}${backupSize != null ? ` · ${formatBytes(backupSize)}` : " · ไม่พบไฟล์"}` : undefined,
      hint: backupErrorAge != null && (backupAge == null || backupErrorAge < backupAge)
        ? "ตรวจ BACKUP_UPLOAD_URL บน Render หรือดิสก์ปลายทาง แล้วรันสำรองใหม่"
        : backupAge == null || backupAge >= 2 * DAY_MS ? "worker สำรองให้ทุกวันตอน 03:00 — ตรวจว่า worker ทำงานอยู่" : undefined,
    },
    {
      key: "disk",
      label: "พื้นที่ดิสก์",
      level: disk ? diskLevel(disk.free, disk.total) : "off",
      value: disk ? `ว่าง ${formatBytes(disk.free)} จาก ${formatBytes(disk.total)}` : "ตรวจไม่ได้",
      hint: disk && diskLevel(disk.free, disk.total) !== "ok" ? "ลบไฟล์ที่ไม่ใช้ หรือย้ายข้อมูลไปไดรฟ์อื่น" : undefined,
    },
    {
      key: "version",
      label: "เวอร์ชันและเวลาทำงาน",
      level: "ok",
      value: `MY-BOT v${APP_VERSION}`,
      detail: `เว็บทำงานมา ${thaiDuration(process.uptime() * 1000)} · Node ${process.version}`,
    },
    {
      key: "today",
      label: "วันนี้",
      level: "ok",
      value: `โพสต์ ${postsToday} · ลีด ${leadsToday}`,
      detail: "ลีด = โพสต์ที่กำลังหาซื้อ/หาจ้าง ไม่ใช่โฆษณา ไม่ซ้ำ",
    },
  ];

  // ---------- One status board (watchdog runs on the leader worker every 5 minutes) ----------
  const watch = parseWatchState(map.watchdog_state);
  const boardChecks: Check[] = Object.entries(watch).filter(([key]) => key !== "ai").map(([key, item]) => ({
    key: `watch_${key}`,
    label: item.label,
    level: item.level,
    value: clean(item.message),
    detail: item.level === "ok" ? `ตรวจล่าสุด ${thaiAgo(ageMs(map.watchdog_checked_at, now))}` : `เป็นแบบนี้มา ${thaiAgo(ageMs(item.since, now))} · ปกติล่าสุด ${item.lastOkAt ? thaiAgo(ageMs(item.lastOkAt, now)) : "ไม่เคย"}`,
    hint: item.level === "ok" ? undefined : item.hint || undefined,
  }));
  const botChecks: Check[] = [{ key: "bot-mode", label: "บอทตามกฎ", level: "ok", value: "คำสำคัญ · กฎจัดประเภท · ข้อความสำเร็จรูป" }];
  const checkedAge = ageMs(map.watchdog_checked_at, now);
  if (!boardChecks.length || (checkedAge ?? Infinity) > 20 * 60_000) {
    boardChecks.unshift({
      key: "watch_fresh",
      label: "ตัวเฝ้าระวัง",
      level: "warn",
      value: map.watchdog_checked_at ? `ไม่ได้ตรวจมา ${thaiAgo(checkedAge)}` : "ยังไม่เคยตรวจ",
      hint: "ตัวเฝ้าระวังทำงานใน worker ทุก 5 นาที ถ้าค้าง ให้รีสตาร์ต MY-BOT",
    });
  }
  if (map.worker_leader) {
    boardChecks.push({ key: "watch_leader", label: "เครื่องที่รันงานเบื้องหลัง", level: "ok", value: map.worker_leader.split(":")[0], detail: "local และ Render ใช้ฐานข้อมูลเดียวกัน — รันคิว/แจ้งเตือนเพียงเครื่องเดียวเพื่อไม่ให้ซ้ำ" });
  }

  const cls = await classificationPromise;
  const short = (name: string) => name.replace(/^กลุ่ม\s*/, "").slice(0, 24);
  const withReview = cls.filter((row) => row.accuracy !== null);
  const corrected = cls.reduce((sum, row) => sum + row.corrected, 0);
  const reviewed = cls.reduce((sum, row) => sum + row.reviewed, 0);
  const worst = withReview.length ? Math.min(...withReview.map((row) => row.accuracy ?? 1)) : 1;
  botChecks.push({
    key: "bot-accuracy",
    label: "ความแม่นยำการจัดหมวดต่อกลุ่ม (30 วัน)",
    level: !reviewed ? "off" : worst < 0.7 ? "warn" : "ok",
    value: reviewed ? `ดูแล้ว ${reviewed} โพสต์ · แก้ “หมวดผิด” ${corrected} · แม่น ${Math.round(((reviewed - corrected) / reviewed) * 100)}%` : "ยังไม่มีโพสต์ที่ตรวจ",
    detail: withReview.slice(0, 8).map((row) => `${short(row.name)} ${Math.round((row.accuracy ?? 0) * 100)}% (${row.corrected}/${row.reviewed})`).join(" · ") || undefined,
    hint: "กด “หมวดผิด” ที่การ์ดโพสต์เพื่อแก้หมวด/เจตนา ระบบจะนับเป็นค่าจริงและปรับกฎให้ตรงกับงานจริง",
  });
  const otherWeek = cls.reduce((sum, row) => sum + row.other7d, 0);
  botChecks.push({
    key: "bot-other-weekly",
    label: "โพสต์หมวด “อื่นๆ” 7 วันล่าสุด",
    level: otherWeek >= 20 ? "warn" : "ok",
    value: `${otherWeek} โพสต์ · จัดด้วยกฎ (30 วัน) ${cls.reduce((sum, row) => sum + row.ruleDecided, 0)}`,
    detail: cls.filter((row) => row.other7d).slice(0, 8).map((row) => `${short(row.name)} ${row.other7d}`).join(" · ") || undefined,
    hint: otherWeek ? "ปรับคำจับคู่ในหมวด หรือเลือกหมวดให้โพสต์เพื่อให้ตรงกับงานของคุณ" : undefined,
  });

  const sections = [
    section("board", "สถานะรวม", boardChecks),
    section("bot", "บอทตามกฎ", botChecks),
    section("facebook", "บัญชี Facebook", fbChecks),
    section("extension", "ส่วนขยาย (Extension)", extChecks),
    section("scrape", "รอบอ่านแต่ละแหล่ง", scrapeChecks),

    section("system", "ระบบอื่น ๆ", otherChecks),
  ];
  const all = sections.flatMap((item) => item.checks).filter((check) => check.key !== "scrape-more");
  const counts = { ok: 0, warn: 0, bad: 0, off: 0 } as Record<Level, number>;
  for (const check of all) counts[check.level] += 1;
  for (const level of hiddenScrapeLevels) counts[level] += 1;

  return {
    generatedAt: new Date(now).toISOString(),
    overall: worstLevel(sections.map((item) => item.level)),
    counts,
    sections,
    facebook: { loggedIn: facebookLoggedIn, accountCount: accountRows.length, loggedInCount: loggedInIds.size, accounts: accountRows },
    extension: { expectedVersion: EXPECTED_EXTENSION_VERSION, installs: installRows, openTabs: openTabs.slice(0, 20) },
    scrape: scrapeRows,
    activity: { postsToday, leadsToday },
  };
}

export type SystemOverview = Awaited<ReturnType<typeof collectSystemOverview>>;
