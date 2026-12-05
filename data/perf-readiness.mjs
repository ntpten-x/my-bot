import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const now = Date.now();
const min = (d) => d ? Math.round((now - new Date(d).getTime()) / 60000) : null;
const iso = (d) => d ? new Date(d).toISOString() : null;
const parse = (v) => { try { return JSON.parse(v); } catch { return null; } };
const keys = ["worker_last_tick","worker_started_at","worker_leader","worker_perf","extension_last_seen","extension_tab_status","backup_last_at","watchdog_state","watchdog_checked_at","summary_last_day","retention_last_day"];
const [mapRows, sources, hb, perfAt, leases, postState, ai, notif, reply, auto, tasks, logs1h, runs24, posts, posts1h, posts24, dup, sessions] = await Promise.all([
  db.setting.findMany({ where: { key: { in: keys } }, select: { key: true, value: true } }),
  db.source.findMany({ where: { type: { in: ["facebook_group","facebook_marketplace"] } }, orderBy: { name: "asc" }, select: { id:true,name:true,enabled:true,priority:true,intervalMinutes:true,currentIntervalMinutes:true,nextRunAt:true,lastFetchedAt:true,lastRunAt:true,lastExtensionAt:true,lastRunStop:true,lastRunFound:true,lastError:true } }),
  db.extensionHeartbeat.findMany({ orderBy: { lastSeenAt: "desc" }, take: 10, select: { id:true,version:true,browser:true,profileLabel:true,fbLoggedIn:true,fbUserId:true,tabsJson:true,lastSeenAt:true,lastError:true,errorCount24h:true,outboxSize:true } }),
  db.setting.findUnique({ where: { key: "worker_perf" }, select: { value: true } }),
  db.lease.findMany({ select: { name:true,holder:true,expiresAt:true,updatedAt:true } }),
  db.post.groupBy({ by: ["processingState"], _count: { _all:true } }),
  db.aiJob.groupBy({ by: ["status"], _count: { _all:true } }),
  db.notification.groupBy({ by: ["channel","read"], _count: { _all:true } }),
  db.replyQueueItem.groupBy({ by: ["status"], _count: { _all:true } }),
  db.autoCommentJob.groupBy({ by: ["status"], _count: { _all:true } }),
  db.fetchTask.groupBy({ by: ["status"], _count: { _all:true } }),
  db.fetchLog.groupBy({ by: ["status"], _count: { _all:true }, where: { createdAt: { gte: new Date(now-3600e3) } } }),
  db.scrapeRun.groupBy({ by: ["extVersion","stoppedBy","ok"], _count: { _all:true }, _sum: { found:true,inserted:true,durationMs:true }, where: { createdAt: { gte: new Date(now-24*3600e3) } } }),
  db.post.count(),
  db.post.count({ where: { createdAt: { gte: new Date(now-3600e3) } } }),
  db.post.count({ where: { createdAt: { gte: new Date(now-24*3600e3) } } }),
  db.post.count({ where: { duplicateOfId: { not: null } } }),
  db.session.count({ where: { expiresAt: { gt: new Date() } } }).catch(() => null),
]);
const map = Object.fromEntries(mapRows.map(r => [r.key, r.value]));
const perf = parse(map.worker_perf);
const tabs = (v) => { const x = parse(v); return Array.isArray(x) ? x.length : null; };
const overdue = sources.filter(s => s.enabled && (!s.nextRunAt || new Date(s.nextRunAt).getTime() <= now));
const out = {
  at: new Date().toISOString(),
  node: process.version,
  worker: {
    leader: map.worker_leader || null,
    lastTick: iso(map.worker_last_tick), lastTickAgeMin: min(map.worker_last_tick),
    startedAt: iso(map.worker_started_at),
    perf: perf ? { at: perf.at, timings: perf.timings, counters: perf.counters, memoryRss: perf.memoryRss, uptimeSeconds: perf.uptimeSeconds } : null,
    leases: leases.map(l => ({ name:l.name, holder:l.holder, expiresAt:iso(l.expiresAt), updatedAt:iso(l.updatedAt), active:new Date(l.expiresAt).getTime()>now })),
  },
  extension: {
    lastSeen: iso(map.extension_last_seen), lastSeenAgeMin: min(map.extension_last_seen),
    tabStatus: parse(map.extension_tab_status),
    heartbeats: hb.map(h => ({ version:h.version, browser:h.browser, profile:h.profileLabel, fbLoggedIn:h.fbLoggedIn, fbUserIdSet:Boolean(h.fbUserId), tabs:tabs(h.tabsJson), lastSeenAt:iso(h.lastSeenAt), ageMin:min(h.lastSeenAt), lastError:h.lastError || "", errorCount24h:h.errorCount24h, outboxSize:h.outboxSize })),
  },
  sources: {
    total: sources.length, enabled: sources.filter(s=>s.enabled).length, overdue: overdue.length,
    overdueNames: overdue.map(s=>s.name),
    rows: sources.map(s => ({ name:s.name, enabled:s.enabled, priority:s.priority, interval:s.intervalMinutes, current:s.currentIntervalMinutes, lastFetchedAt:iso(s.lastFetchedAt), lastRunAt:iso(s.lastRunAt), lastExtensionAt:iso(s.lastExtensionAt), nextRunAt:iso(s.nextRunAt), overdue: s.enabled && (!s.nextRunAt || new Date(s.nextRunAt).getTime() <= now), lastRunStop:s.lastRunStop, lastRunFound:s.lastRunFound, lastError:s.lastError || "" })),
  },
  pipeline: {
    posts, posts1h, posts24, duplicates:dup,
    processingState: Object.fromEntries(postState.map(r=>[r.processingState,r._count._all])),
    aiJobs: Object.fromEntries(ai.map(r=>[r.status,r._count._all])),
    notifications: notif.map(r=>({channel:r.channel,read:r.read,count:r._count._all})),
    replyQueue: Object.fromEntries(reply.map(r=>[r.status,r._count._all])),
    autoComment: Object.fromEntries(auto.map(r=>[r.status,r._count._all])),
    fetchTasks: Object.fromEntries(tasks.map(r=>[r.status,r._count._all])),
    fetchLogs1h: Object.fromEntries(logs1h.map(r=>[r.status,r._count._all])),
    activeSessions: sessions,
    scrapeRuns24h: runs24.map(r=>({ extVersion:r.extVersion, stoppedBy:r.stoppedBy, ok:r.ok, count:r._count._all, found:r._sum.found, inserted:r._sum.inserted, durationMs:r._sum.durationMs })),
  },
  schedules: { summaryLastDay:map.summary_last_day||null, retentionLastDay:map.retention_last_day||null, backupLastAt:iso(map.backup_last_at), watchdogCheckedAt:iso(map.watchdog_checked_at) },
};
console.log(JSON.stringify(out, null, 2));
await db.$disconnect();
