"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  Copy,
  Database,
  ExternalLink,
  HardDrive,
  LogIn,
  Puzzle,
  Radar,
  RefreshCw,
  Server,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { useSystemOverview } from "@/components/system-overview";
import { timeAgo } from "@/lib/format";
import type { Check as SystemCheck, Level, Section } from "@/lib/system-status";
import type { SystemOverview } from "@/lib/system-overview";
import styles from "./overview.module.css";
import { ReadinessPanel, useOverviewReadiness } from "./readiness";

const label: Record<Level, string> = {
  ok: "ปกติ",
  warn: "ควรตรวจสอบ",
  bad: "มีปัญหา",
  off: "ไม่ได้ใช้",
};
const tone = (level: Level) => styles[level];
function Mark({ level, large = false }: { level: Level; large?: boolean }) {
  return (
    <span
      className={`${styles.mark} ${tone(level)} ${large ? styles.largeMark : ""}`}
      aria-label={label[level]}
    >
      {level === "ok" ? (
        <Check size={large ? 23 : 13} strokeWidth={3} />
      ) : level === "warn" ? (
        <CircleAlert size={large ? 22 : 14} />
      ) : level === "bad" ? (
        "×"
      ) : (
        "Ⅱ"
      )}
    </span>
  );
}
function Pill({
  level,
  children,
}: {
  level: Level;
  children?: React.ReactNode;
}) {
  return (
    <span className={`${styles.pill} ${tone(level)}`}>
      {children ?? label[level]}
    </span>
  );
}
function Heading({
  icon: Icon,
  title,
  href,
}: {
  icon: typeof Activity;
  title: string;
  href?: string;
}) {
  return (
    <div className={styles.panelHeading}>
      <h2>
        <Icon size={18} />
        {title}
      </h2>
      {href ? (
        <Link href={href}>
          ดูทั้งหมด <ArrowUpRight size={14} />
        </Link>
      ) : null}
    </div>
  );
}
function allChecks(data: SystemOverview) {
  return data.sections.flatMap((section) => section.checks);
}
function getCheck(data: SystemOverview, key: string) {
  return allChecks(data).find((check) => check.key === key);
}
function HealthRow({ check }: { check: SystemCheck }) {
  return (
    <div className={styles.healthRow}>
      <Mark level={check.level} />
      <strong>{check.label}</strong>
      <Pill level={check.level} />
      <span>{check.value}</span>
    </div>
  );
}

function Summary({ data }: { data: SystemOverview }) {
  const attention = allChecks(data)
    .filter((check) => check.level === "bad" || check.level === "warn")
    .sort((a, b) => Number(b.level === "bad") - Number(a.level === "bad"));
  const health = ["db", "worker", "notify-discord", "notify-line", "backup"]
    .map((key) => getCheck(data, key))
    .filter((check): check is SystemCheck => Boolean(check));
  const today = getCheck(data, "today");
  const runtime = getCheck(data, "runtime-performance");
  return (
    <div className={styles.topGrid}>
      <section id="system-health" className={styles.panel}>
        <Heading icon={Activity} title="สถานะระบบ" />
        <div className={styles.healthList}>
          {health.length ? (
            health.map((check) => <HealthRow key={check.key} check={check} />)
          ) : (
            <p className={styles.empty}>ยังไม่มีข้อมูลระบบ</p>
          )}
        </div>
        <a className={styles.footLink} href="#details">
          ดูผลตรวจทั้งหมด <ChevronRight size={15} />
        </a>
      </section>
      <section
        className={`${styles.panel} ${attention.length ? styles.attentionPanel : ""}`}
      >
        <Heading
          icon={attention.length ? CircleAlert : ShieldCheck}
          title={
            attention.length
              ? `รายการที่ต้องดู (${attention.length})`
              : "ไม่มีรายการที่ต้องแก้"
          }
        />
        <div className={styles.attentionList}>
          {attention.length ? (
            attention.slice(0, 4).map((check) => (
              <a
                href={`#detail-${check.key}`}
                onClick={() => {
                  const detail = document.getElementById(`detail-${check.key}`);
                  const section = detail?.closest("details");
                  if (section) section.open = true;
                }}
                className={styles.attentionRow}
                key={check.key}
              >
                <span className={`${styles.dot} ${tone(check.level)}`} />
                <span>
                  <strong>{check.label}</strong>
                  <small>{check.value}</small>
                </span>
                <Pill level={check.level} />
                <ChevronRight size={15} />
              </a>
            ))
          ) : (
            <div className={styles.allClear}>
              <ShieldCheck size={33} />
              <p>ระบบที่ใช้งานอยู่ผ่านการตรวจล่าสุด</p>
            </div>
          )}
        </div>
        {attention.length > 4 ? (
          <a className={styles.footLink} href="#details">
            ดูอีก {attention.length - 4} รายการ <ChevronRight size={15} />
          </a>
        ) : null}
      </section>
      <section className={styles.panel}>
        <Heading icon={Radar} title="ภาพรวมวันนี้" href="/dashboard" />
        <div className={styles.todayGrid}>
          <div>
            <span>
              <Database size={20} />
            </span>
            <small>ข้อมูลวันนี้</small>
            <strong>{today?.value ?? "ยังไม่มีข้อมูล"}</strong>
          </div>
          <div>
            <span>
              <Server size={20} />
            </span>
            <small>ประสิทธิภาพ</small>
            <strong>{runtime?.value ?? "ยังไม่มีข้อมูล"}</strong>
          </div>
        </div>
        <p className={styles.todayFoot}>ข้อมูลจริงจากการตรวจระบบล่าสุด</p>
      </section>
    </div>
  );
}

function OverviewFront({
  data,
  refresh,
  loading,
  openDetails,
  onFacebookOpened,
}: {
  data: SystemOverview;
  refresh: () => void;
  loading: boolean;
  openDetails: () => void;
  onFacebookOpened: () => void;
}) {
  const databaseDown = getCheck(data, "db")?.level === "bad";
  const workerLevel = getCheck(data, "worker")?.level;
  const connected = data.extension.installs.some(
    (item) =>
      item.level === "ok" &&
      item.enabled &&
      item.version === data.extension.expectedVersion,
  );
  const facebookReady = data.facebook.loggedIn === true;
  const sourcesReady = data.scrape.some(
    (item) => item.enabled && item.kind === "group",
  );
  const activeSources = data.scrape.filter((item) => item.enabled);
  const sourceProblem = activeSources.some(
    (item) => item.level === "bad" || item.level === "warn",
  );
  const settingUp =
    !databaseDown && (!connected || !facebookReady || !sourcesReady);
  let title = `กำลังติดตาม ${activeSources.length} แหล่งข้อมูล`;
  let description = "ระบบกำลังอ่านโพสต์จากแหล่งที่คุณเลือกไว้";
  let action = {
    label: "ดูโพสต์ที่เก็บได้",
    href: "/feed",
    external: false,
    details: false,
  };
  let level: Level = "ok";
  if (databaseDown) {
    title = "ระบบยังเชื่อมต่อข้อมูลไม่ได้";
    description = "ตรวจการเชื่อมต่อก่อน ข้อมูลล่าสุดอาจยังไม่แสดง";
    action = {
      label: "ดูวิธีแก้",
      href: "#advanced",
      external: false,
      details: true,
    };
    level = "bad";
  } else if (!connected) {
    title = "เชื่อม Chrome เพื่อเริ่มติดตามโพสต์";
    description = "ติดตั้งและเปิดส่วนขยาย MY-BOT ใน Chrome ที่ใช้ Facebook";
    action = {
      label: "เชื่อม Chrome",
      href: "/settings/extension",
      external: false,
      details: false,
    };
    level = "warn";
  } else if (!facebookReady) {
    title = "เข้าสู่ Facebook ใน Chrome";
    description =
      "เปิด Facebook ใน Chrome ที่เชื่อมกับ MY-BOT แล้วกลับมาหน้านี้";
    action = {
      label: "เปิด Facebook",
      href: "https://www.facebook.com/login",
      external: true,
      details: false,
    };
    level = "warn";
  } else if (!sourcesReady) {
    title = "เพิ่มกลุ่มที่ต้องการติดตาม";
    description = "เลือกกลุ่มที่คุณเป็นสมาชิกและได้รับอนุญาตให้ดูโพสต์";
    action = {
      label: "เพิ่มกลุ่ม",
      href: "/sources",
      external: false,
      details: false,
    };
    level = "warn";
  } else if (workerLevel === "bad" || workerLevel === "warn") {
    title =
      workerLevel === "bad"
        ? "ระบบยังไม่อ่านโพสต์"
        : "ระบบอ่านโพสต์ช้ากว่าปกติ";
    description = "ตรวจสถานะการทำงานเพื่อให้ระบบกลับมาอ่านโพสต์ตามปกติ";
    action = {
      label: "ดูวิธีแก้",
      href: "#advanced",
      external: false,
      details: true,
    };
    level = workerLevel;
  } else if (sourceProblem) {
    title = "มีแหล่งข้อมูลที่ต้องตรวจ";
    description =
      "บางแหล่งอ่านโพสต์ไม่สำเร็จ ตรวจผลล่าสุดแล้วแก้เฉพาะแหล่งนั้น";
    action = {
      label: "ดูแหล่งข้อมูล",
      href: "/sources",
      external: false,
      details: false,
    };
    level = "warn";
  }
  const steps = [
    { label: "เชื่อม Chrome", ready: connected },
    { label: "เข้าสู่ Facebook", ready: facebookReady },
    { label: "เพิ่มกลุ่ม", ready: sourcesReady },
  ];
  return (
    <>
      <section
        className={`${styles.simpleHero} ${styles[`simpleHero${level}`]}`}
        aria-labelledby="overview-title"
      >
        <div className={styles.simpleHeroMain}>
          <span className={styles.simpleEyebrow}>
            <Mark level={level} /> ภาพรวมการติดตาม
          </span>
          <h1 id="overview-title">{title}</h1>
          <p>{description}</p>
          <small>ตรวจล่าสุด {timeAgo(data.generatedAt)}</small>
        </div>
        <div className={styles.nextAction}>
          <span>ทำต่อ</span>
          <strong>{action.details ? "ตรวจสถานะระบบ" : action.label}</strong>
          {action.details ? (
            <a href={action.href} onClick={openDetails}>
              {action.label}
              <ArrowUpRight size={17} />
            </a>
          ) : action.external ? (
            <a
              href={action.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onFacebookOpened}
            >
              {action.label}
              <ArrowUpRight size={17} />
            </a>
          ) : (
            <Link href={action.href}>
              {action.label}
              <ArrowUpRight size={17} />
            </Link>
          )}
        </div>
      </section>
      <div className={styles.simpleToolbar}>
        <span>แสดงข้อมูลจากการตรวจล่าสุด · อัปเดตอัตโนมัติทุก 30 วินาที</span>
        <button type="button" onClick={refresh} disabled={loading}>
          <RefreshCw size={15} className={loading ? styles.spin : ""} />{" "}
          ตรวจใหม่
        </button>
      </div>
      {settingUp ? (
        <section
          className={styles.quickStart}
          aria-labelledby="quick-start-title"
        >
          <div>
            <h2 id="quick-start-title">เริ่มใช้งาน 3 ขั้น</h2>
            <p>ทำทีละขั้น ระบบจะแสดงโพสต์เมื่อเริ่มอ่านได้</p>
          </div>
          <ol>
            {steps.map((step, index) => (
              <li
                key={step.label}
                className={step.ready ? styles.quickDone : styles.quickPending}
              >
                <span>{step.ready ? <Check size={15} /> : index + 1}</span>
                <strong>{step.label}</strong>
                <small>{step.ready ? "เสร็จแล้ว" : "ยังไม่เสร็จ"}</small>
              </li>
            ))}
          </ol>
        </section>
      ) : data.activity ? (
        <section
          className={styles.simpleMetrics}
          aria-label="ผลการติดตามวันนี้"
        >
          <div>
            <span>โพสต์ใหม่วันนี้</span>
            <strong>{data.activity.postsToday}</strong>
            <small>โพสต์ที่บันทึกในระบบ</small>
          </div>
          <div>
            <span>ลีดที่พบวันนี้</span>
            <strong>{data.activity.leadsToday}</strong>
            <small>โพสต์ที่เข้าข่ายลูกค้า</small>
          </div>
          <div>
            <span>แหล่งที่เปิดติดตาม</span>
            <strong>{activeSources.length}</strong>
            <small>กลุ่มและแหล่งข้อมูลอื่น</small>
          </div>
        </section>
      ) : null}
    </>
  );
}

function FacebookPanel({
  data,
  opened,
  hint,
}: {
  data: SystemOverview;
  opened: () => void;
  hint: boolean;
}) {
  return (
    <section id="facebook-status" className={styles.panel}>
      <Heading icon={UsersRound} title="บัญชี Facebook" />
      <div className={styles.accountList}>
        {data.facebook.accounts.length ? (
          data.facebook.accounts.slice(0, 3).map((account) => (
            <div className={styles.accountRow} key={account.id}>
              <span
                className={`${styles.dot} ${tone(account.loggedIn ? "ok" : "off")}`}
              />
              <div>
                <strong>{account.name || "ไม่ทราบชื่อ"}</strong>
                <small>
                  ID: {account.id} · เห็น {timeAgo(account.lastSeenAt)}
                </small>
              </div>
              <Pill level={account.loggedIn ? "ok" : "off"}>
                {account.loggedIn ? "ล็อกอินอยู่" : "ออกจากระบบ"}
              </Pill>
            </div>
          ))
        ) : (
          <p className={styles.empty}>
            ยังไม่พบบัญชี เปิด Facebook ใน Chrome ที่ติดตั้งส่วนขยาย
          </p>
        )}
      </div>
      <div className={styles.panelActions}>
        <a
          href={
            data.facebook.loggedIn === true
              ? "https://www.facebook.com/groups/feed/"
              : "https://www.facebook.com/login"
          }
          target="_blank"
          rel="noopener noreferrer"
          onClick={opened}
        >
          {data.facebook.loggedIn === true ? (
            <ExternalLink size={15} />
          ) : (
            <LogIn size={15} />
          )}
          {data.facebook.loggedIn === true
            ? "เปิดกลุ่ม Facebook"
            : "เข้าสู่ระบบ Facebook"}
        </a>
        <span>{data.facebook.loggedInCount} บัญชีที่ล็อกอิน</span>
      </div>
      {hint ? (
        <p className={styles.inlineHint}>
          กลับมาหน้านี้หลังล็อกอิน ระบบจะตรวจสถานะใหม่
        </p>
      ) : null}
      {data.facebook.accounts.length ? (
        <details className={styles.inlineDetails}>
          <summary>รายละเอียดบัญชีทั้งหมด</summary>
          {data.facebook.accounts.map((account) => (
            <div className={styles.accountRow} key={account.id}>
              <Mark level={account.loggedIn ? "ok" : "off"} />
              <div>
                <strong>
                  <a
                    href={`https://www.facebook.com/profile.php?id=${account.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {account.name || "ไม่ทราบชื่อ"}
                  </a>
                </strong>
                <small>
                  ID: {account.id} · เห็น {timeAgo(account.lastSeenAt)}
                </small>
                <small>
                  {[account.browser, account.profileLabel]
                    .filter(Boolean)
                    .join(" · ") || "ไม่ทราบเบราว์เซอร์"}{" "}
                  · เก็บโพสต์ {account.postsCaptured}
                </small>
              </div>
            </div>
          ))}
        </details>
      ) : null}
    </section>
  );
}

function ExtensionPanel({
  data,
  copy,
  copied,
}: {
  data: SystemOverview;
  copy: () => void;
  copied: string;
}) {
  const install = data.extension.installs[0];
  return (
    <section className={styles.panel}>
      <Heading icon={Puzzle} title="ส่วนขยาย Chrome" />
      {install ? (
        <>
          <div className={styles.extensionHeadline}>
            <span className={styles.chromeMark} />
            <div>
              <strong>{install.browser || "Chrome"}</strong>
              <small>MY-BOT Lead Radar · v{install.version || "?"}</small>
            </div>
            <Pill level={install.level} />
          </div>
          <div className={styles.extensionFacts}>
            <span>
              <Mark level={install.enabled ? "ok" : "off"} />
              {install.enabled ? "เปิดใช้งาน" : "ปิดอยู่"}
            </span>
            <span>
              <Clock3 size={14} />
              สัญญาณ {timeAgo(install.lastSeenAt)}
            </span>
          </div>
          <div className={styles.extensionStats}>
            <span>
              ส่งโพสต์แล้ว{" "}
              <strong>{install.postsSent.toLocaleString("th-TH")}</strong>
            </span>
            <span>
              โพสต์ล่าสุด{" "}
              <strong>
                {install.lastPostAt ? timeAgo(install.lastPostAt) : "ยังไม่มี"}
              </strong>
            </span>
          </div>
          {install.lastError ? (
            <p className={styles.inlineHint}>
              ข้อผิดพลาดล่าสุด: {install.lastError}
            </p>
          ) : null}
        </>
      ) : (
        <p className={styles.empty}>
          ยังไม่มีสัญญาณจากส่วนขยาย v{data.extension.expectedVersion}
        </p>
      )}
      <button className={styles.footLink} type="button" onClick={copy}>
        <Copy size={14} />
        คัดลอก chrome://extensions
      </button>
      {copied ? <p className={styles.inlineHint}>{copied}</p> : null}
      {data.extension.installs.length ? (
        <details className={styles.inlineDetails}>
          <summary>รายละเอียดส่วนขยายทั้งหมด</summary>
          {data.extension.installs.map((item) => (
            <div className={styles.installDetail} key={item.id}>
              <div className={styles.accountRow}>
                <Mark level={item.level} />
                <div>
                  <strong>
                    {item.browser || "เบราว์เซอร์"} v{item.version || "?"}
                  </strong>
                  <small>
                    รหัสเครื่อง {item.id} · สัญญาณ {timeAgo(item.lastSeenAt)}
                  </small>
                  <small>
                    ส่งโพสต์ {item.postsSent} · รอส่งใหม่ {item.outboxSize} ชุด
                    · ข้อผิดพลาด 24 ชม. {item.errorCount24h} ครั้ง
                  </small>
                </div>
              </div>
              <p>
                Facebook:{" "}
                {item.fbLoggedIn
                  ? `${item.fbUserName || "ไม่ทราบชื่อ"} (${item.fbUserId})`
                  : "ยังไม่เห็นหน้า Facebook"}
              </p>
              {item.tabs.length ? (
                <ul>
                  {item.tabs.map((tab) => (
                    <li key={tab.url}>กำลังเปิด: {tab.title || tab.url}</li>
                  ))}
                </ul>
              ) : null}
              {item.lastError ? (
                <p>
                  ข้อผิดพลาดล่าสุด (
                  {item.lastErrorAt ? timeAgo(item.lastErrorAt) : "-"}):{" "}
                  {item.lastError}
                </p>
              ) : null}
              {item.errorLog.length ? (
                <details>
                  <summary>บันทึกข้อผิดพลาด</summary>
                  <ul>
                    {item.errorLog.map((entry) => (
                      <li key={`${entry.at}-${entry.message}`}>
                        {entry.at
                          ? timeAgo(new Date(entry.at).toISOString())
                          : "-"}{" "}
                        · {entry.message}
                        {entry.count > 1 ? ` (×${entry.count})` : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          ))}
        </details>
      ) : null}
    </section>
  );
}

function SourcesPanel({ data }: { data: SystemOverview }) {
  const sources = data.scrape.filter((source) => source.enabled);
  return (
    <section className={`${styles.panel} ${styles.sourcesPanel}`}>
      <Heading icon={Database} title="แหล่งข้อมูลที่ติดตาม" href="/sources" />
      {sources.length ? (
        <div className={styles.sourceList}>
          {sources.slice(0, 3).map((source) => {
            const level = source.level;
            return (
              <div className={styles.sourceRow} key={source.id}>
                <span className={`${styles.dot} ${tone(level)}`} />
                <span>{source.name}</span>
                <Pill level={level} />
                <small>
                  {source.lastRunAt ? timeAgo(source.lastRunAt) : "ยังไม่อ่าน"}
                </small>
              </div>
            );
          })}
        </div>
      ) : (
        <p className={styles.empty}>ยังไม่มีแหล่งข้อมูลที่เปิดใช้งาน</p>
      )}
      {sources.length > 3 ? (
        <Link href="/sources" className={styles.footLink}>
          ดูอีก {sources.length - 3} แหล่ง <ChevronRight size={15} />
        </Link>
      ) : null}
      {data.scrape.length ? (
        <details className={styles.inlineDetails}>
          <summary>ผลอ่านและความครบของทุกแหล่ง</summary>
          <div className={styles.sourceDetails}>
            {data.scrape.map((source) => (
              <div key={source.id} className={styles.sourceDetail}>
                <div>
                  <span className={`${styles.dot} ${tone(source.level)}`} />
                  <strong>{source.name}</strong>
                  <Pill level={source.level} />
                </div>
                <p>
                  {source.enabled ? "เปิดใช้งาน" : "ปิดอยู่"} · รอบล่าสุดพบ{" "}
                  {source.lastRunFound} / บันทึกใหม่ {source.lastRunNew} ·{" "}
                  {source.lastRunAt
                    ? timeAgo(source.lastRunAt)
                    : "ยังไม่มีรอบอ่าน"}
                </p>
                <p>ความครบ: {source.coverage?.label ?? "ยังไม่มีข้อมูล"}</p>
                {source.coverage?.reasons.map((reason) => (
                  <small key={reason}>{reason}</small>
                ))}
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </section>
  );
}

function Diagnostics({ sections }: { sections: Section[] }) {
  return (
    <section id="details" className={styles.diagnostics}>
      <div className={styles.diagnosticsHeading}>
        <h2>ผลตรวจทั้งหมด</h2>
        <p>เปิดแต่ละหมวดเพื่อดูรายละเอียดและวิธีแก้</p>
      </div>
      <div className={styles.diagnosticList}>
        {sections.map((section) => (
          <details key={section.id} className={styles.diagnosticSection}>
            <summary>
              <Mark level={section.level} />
              <strong>{section.title}</strong>
              <span>{section.checks.length} รายการ</span>
              <Pill level={section.level} />
              <ChevronRight size={17} />
            </summary>
            <div className={styles.detailGrid}>
              {section.checks.map((check) => (
                <div
                  id={`detail-${check.key}`}
                  className={styles.detailCheck}
                  key={check.key}
                >
                  <div>
                    <Mark level={check.level} />
                    <strong>{check.label}</strong>
                    <Pill level={check.level} />
                  </div>
                  <p>{check.value}</p>
                  {check.detail ? <small>{check.detail}</small> : null}
                  {check.hint && check.level !== "ok" ? (
                    <aside>วิธีแก้: {check.hint}</aside>
                  ) : null}
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

export default function OverviewPage() {
  const { data, error, loading, reload } = useSystemOverview();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const {
    data: readinessData,
    error: readinessError,
    loading: readinessLoading,
    refresh: refreshReadiness,
  } = useOverviewReadiness(Boolean(data) && advancedOpen);
  const [pinged, setPinged] = useState("");
  const [fbHint, setFbHint] = useState(false);
  const [copied, setCopied] = useState("");
  const [checking, setChecking] = useState(false);
  const waitingFocus = useRef(false);
  const refreshing = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const refreshAll = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    setChecking(true);
    window.postMessage(
      { source: "mybot-app", type: "heartbeat-now" },
      window.location.origin,
    );
    setPinged("ขอให้ส่วนขยายส่งสถานะใหม่แล้ว");
    try {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      if (mounted.current) {
        await Promise.all([
          reload(true),
          ...(advancedOpen ? [refreshReadiness()] : []),
        ]);
      }
    } finally {
      refreshing.current = false;
      if (mounted.current) setChecking(false);
    }
  }, [reload, refreshReadiness, advancedOpen]);
  useEffect(() => {
    const onFocus = () => {
      if (!waitingFocus.current) return;
      waitingFocus.current = false;
      void refreshAll();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshAll]);
  const copyExtensionsUrl = async () => {
    try {
      await navigator.clipboard.writeText("chrome://extensions");
      setCopied("คัดลอกแล้ว เปิดแท็บใหม่ วางที่แถบที่อยู่ แล้วรีโหลด MY-BOT");
    } catch {
      setCopied("คัดลอกไม่ได้ พิมพ์ chrome://extensions ที่แถบที่อยู่เอง");
    }
  };
  return (
    <div className={styles.overview}>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {!data ? (
        <div className={styles.loading}>
          <Radar size={28} />
          <h1>ภาพรวมระบบ</h1>
          <p>
            {error
              ? "ยังโหลดสถานะไม่ได้ กดตรวจใหม่อีกครั้ง"
              : "กำลังตรวจสถานะระบบ..."}
          </p>
          <button
            type="button"
            onClick={() => void reload(true)}
            disabled={loading}
          >
            ตรวจใหม่
          </button>
        </div>
      ) : (
        <>
          <OverviewFront
            data={data}
            refresh={() => void refreshAll()}
            loading={loading || checking}
            openDetails={() => setAdvancedOpen(true)}
            onFacebookOpened={() => {
              waitingFocus.current = true;
              setFbHint(true);
            }}
          />
          {pinged ? (
            <p className={styles.announcement} role="status">
              {pinged}
            </p>
          ) : null}
          {getCheck(data, "db")?.level !== "bad" ? (
            <SourcesPanel data={data} />
          ) : null}
          <details
            id="advanced"
            className={styles.advanced}
            open={advancedOpen}
            onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
          >
            <summary>
              <span>
                <ShieldCheck size={18} /> รายละเอียดและการตรวจระบบ
              </span>
              <ChevronRight size={18} />
            </summary>
            {advancedOpen ? (
              <div className={styles.advancedContent}>
                <ReadinessPanel
                  data={readinessData}
                  error={readinessError}
                  loading={readinessLoading}
                  onRefresh={() => void refreshReadiness()}
                />
                <Summary data={data} />
                <div className={styles.midGrid}>
                  <FacebookPanel
                    data={data}
                    opened={() => {
                      waitingFocus.current = true;
                      setFbHint(true);
                    }}
                    hint={fbHint}
                  />
                  <ExtensionPanel
                    data={data}
                    copy={() => void copyExtensionsUrl()}
                    copied={copied}
                  />
                </div>
                <Diagnostics sections={data.sections} />
                <p className={styles.privacyNote}>
                  <HardDrive size={14} />
                  สถานะบัญชีมาจาก heartbeat ของส่วนขยาย ไม่อ่านรหัสผ่านหรือ
                  Facebook Token และไม่ใช่การรับรองสิทธิ์กลุ่ม
                </p>
              </div>
            ) : null}
          </details>
        </>
      )}
    </div>
  );
}
