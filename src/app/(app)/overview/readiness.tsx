"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  Clock3,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { api } from "@/components/api";
import type { automationReadiness } from "@/lib/automation-readiness";
import { timeAgo } from "@/lib/format";
import styles from "./overview.module.css";

type Serialized<T> = T extends Date
  ? string
  : T extends Array<infer Item>
    ? Serialized<Item>[]
    : T extends object
      ? { [Key in keyof T]: Serialized<T[Key]> }
      : T;
export type ReadinessData = Serialized<
  Awaited<ReturnType<typeof automationReadiness>>
>;

export function useOverviewReadiness(enabled: boolean) {
  const [data, setData] = useState<ReadinessData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    try {
      const next = await api<ReadinessData>("/api/automation-readiness", {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!Array.isArray(next.steps) || !Array.isArray(next.extensions)) {
        throw new Error("invalid readiness response");
      }
      setData(next);
      setError("");
    } catch {
      if (!controller.signal.aborted)
        setError("ตรวจความพร้อมไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    return () => {
      const controller = controllerRef.current;
      controllerRef.current = null;
      controller?.abort();
    };
  }, [enabled, refresh]);

  return { data, error, loading, refresh };
}

function stepTarget(key: string, href: string) {
  if (key === "worker") return { href: "#system-health", label: "ดูสถานะ" };
  if (key === "facebook") return { href: "#facebook-status", label: "ดูบัญชี" };
  return { href, label: "ไปตั้งค่า" };
}

export function ReadinessPanel({
  data,
  error,
  loading,
  onRefresh,
}: {
  data: ReadinessData | null;
  error: string;
  loading: boolean;
  onRefresh: () => void;
}) {
  const ready = data?.steps.filter((step) => step.ready).length ?? 0;
  const total = data?.steps.length ?? 7;
  return (
    <section
      id="readiness"
      className={[styles.panel, styles.readinessPanel].join(" ")}
      aria-labelledby="readiness-title"
    >
      <div className={styles.readinessHeading}>
        <div>
          <h2 id="readiness-title">
            <ShieldCheck size={19} /> เริ่มใช้งานและตรวจความพร้อม
          </h2>
          <p>
            ทำตามขั้นตอนที่ยังต้องตรวจ แล้วเปิดหน้าตั้งค่าจากรายการนั้นได้เลย
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className={styles.readinessRefresh}
        >
          <RefreshCw size={15} className={loading ? styles.spin : ""} />{" "}
          ตรวจขั้นตอน
        </button>
      </div>
      {data ? (
        <div
          className={styles.readinessProgress}
          aria-label={
            "พร้อมตามการตั้งค่า " + ready + " จาก " + total + " ขั้นตอน"
          }
        >
          <strong>
            {ready}
            <span>/{total}</span>
          </strong>
          <div>
            <span
              style={{ width: (total ? (ready / total) * 100 : 0) + "%" }}
            />
          </div>
          <small>
            ขั้นตอนพร้อมตามการตั้งค่า · ตรวจล่าสุด {timeAgo(data.generatedAt)}
          </small>
        </div>
      ) : null}
      {error ? (
        <p className={styles.readinessError} role="alert">
          {error}
        </p>
      ) : null}
      {!data && !error ? (
        <p className={styles.empty}>
          {loading ? "กำลังตรวจความพร้อม..." : "ยังไม่มีผลตรวจความพร้อม"}
        </p>
      ) : null}
      {data ? (
        <div className={styles.readinessLayout}>
          <ol className={styles.readinessSteps}>
            {data.steps.map((step, index) => {
              const target = stepTarget(step.key, step.href);
              return (
                <li
                  key={step.key}
                  className={[
                    styles.readinessStep,
                    step.ready ? styles.stepReady : styles.stepNeedsWork,
                  ].join(" ")}
                >
                  <span className={styles.stepNumber}>{index + 1}</span>
                  <div>
                    <div className={styles.stepTop}>
                      <h3>{step.title}</h3>
                      <span>
                        {step.ready ? (
                          <Check size={13} />
                        ) : (
                          <CircleAlert size={13} />
                        )}
                        {step.ready ? "พร้อมตามการตั้งค่า" : "ต้องตรวจเพิ่ม"}
                      </span>
                    </div>
                    <p>{step.detail}</p>
                    <Link href={target.href}>
                      {target.label}
                      <ArrowUpRight size={13} />
                    </Link>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className={styles.readinessSide}>
            <h3>เครื่องอ่านและเครื่องส่ง</h3>
            {data.extensions.length ? (
              data.extensions.map((device) => (
                <div className={styles.readinessDevice} key={device.id}>
                  <div className={styles.deviceHeading}>
                    <strong>{device.name || "อุปกรณ์"}</strong>
                    <span
                      className={
                        device.online
                          ? styles.deviceOnline
                          : styles.deviceOffline
                      }
                    >
                      {device.online ? "ออนไลน์" : "ออฟไลน์"}
                    </span>
                  </div>
                  <p>
                    Facebook: {device.fbUserId || "ยังไม่ทราบ"} ·
                    รับงานคอมเมนต์:{" "}
                    {device.commentsEnabled ? "พร้อมตามการตั้งค่า" : "ไม่พร้อม"}
                  </p>
                  {!device.runtimeCurrent ? (
                    <p className={styles.deviceWarning}>
                      ส่วนขยายยังไม่รายงานรุ่นปัจจุบัน
                    </p>
                  ) : null}
                  {device.quietReason ? (
                    <p className={styles.deviceWarning}>
                      พักอ่าน: {device.quietReason}
                    </p>
                  ) : null}
                  {device.reading?.groupName ? (
                    <p>
                      กำลังอ่าน: {device.reading.groupName}
                      {device.reading.phase === "detail"
                        ? " (ข้อความเต็ม)"
                        : ""}
                    </p>
                  ) : null}
                  {device.commentPending ? (
                    <p className={styles.deviceWarning}>
                      มีงานส่งที่ยังรอสรุปผล ตรวจประวัติก่อนส่งใหม่
                    </p>
                  ) : null}
                  <small>
                    <Clock3 size={12} /> สัญญาณล่าสุด{" "}
                    {device.lastSeenAt
                      ? timeAgo(device.lastSeenAt)
                      : "ยังไม่มี"}
                  </small>
                </div>
              ))
            ) : (
              <p className={styles.empty}>ยังไม่มีอุปกรณ์ที่จับคู่กับระบบ</p>
            )}
            <p className={styles.readinessCaveat}>
              ผลตรวจนี้บอกความพร้อมของการตั้งค่าและสัญญาณล่าสุด
              ไม่ยืนยันสิทธิ์กลุ่มหรือผลการส่ง Facebook ปิด Chrome
              หรือปิดเครื่องแล้วงานผ่านส่วนขยายจะหยุด
            </p>
          </div>
        </div>
      ) : null}
      <details className={styles.readinessSafety}>
        <summary>ลำดับเปิดส่งคอมเมนต์และข้อควรรู้</summary>
        <p>
          บันทึกกฎที่ปิดอยู่ → เลือกข้อความ กลุ่ม อุปกรณ์และบัญชี →
          ตรวจวันเวลาและระยะพัก → ยืนยันสิทธิ์และกฎกลุ่ม → เปิดกฎ →
          กดเริ่มส่งจริงที่หน้าคอมเมนต์อัตโนมัติ
        </p>
        <p>
          การตรวจความพร้อมไม่เริ่มส่งคอมเมนต์ Emergency Stop ป้องกันงานใหม่
          แต่สิทธิ์กดส่งที่ออกไปแล้วอาจยังมีผลไม่เกิน 3 วินาที
          และคอมเมนต์ที่ส่งแล้วเรียกคืนไม่ได้
        </p>
        <Link href="/auto-comment">
          ไปหน้าคอมเมนต์อัตโนมัติ <ArrowUpRight size={13} />
        </Link>
      </details>
    </section>
  );
}
