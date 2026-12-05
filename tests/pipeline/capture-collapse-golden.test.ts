import { describe, expect, it } from "vitest";
import { captureText, chooseKeeper, mergePermalinks, readUrlList, PREFIX_DUP_MIN } from "../../src/lib/pipeline/capture";
import { planCaptureCollapse, type CaptureCollapseRow } from "../../src/lib/smart/enrich";

type Row = CaptureCollapseRow;

function legacyCollapse(rows: Row[]) {
  const groups = new Map<string, Row[]>();
  for (const post of rows) {
    const text = captureText(post.text);
    if (text.length < PREFIX_DUP_MIN) continue;
    const key = `${post.sourceId}:${text.slice(0, PREFIX_DUP_MIN)}`;
    const list = groups.get(key) ?? [];
    list.push(post);
    groups.set(key, list);
  }
  const duplicateOf = new Map(rows.map((row) => [row.id, null as string | null]));
  const extras = new Map(rows.map((row) => [row.id, readUrlList(row.extraUrlsJson)]));
  let linked = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const pending = new Set(list.map((post) => post.id));
    const ranked = [...list].sort(
      (left, right) => captureText(right.text).length - captureText(left.text).length || left.id.localeCompare(right.id),
    );
    for (const keeper of ranked) {
      if (!pending.has(keeper.id)) continue;
      const absorbed: Row[] = [];
      for (const other of ranked) {
        if (other.id === keeper.id || !pending.has(other.id)) continue;
        if (chooseKeeper(keeper.text, other.text) !== "left") continue;
        absorbed.push(other);
      }
      if (!absorbed.length) continue;
      extras.set(keeper.id, mergePermalinks(keeper.externalUrl, [
        readUrlList(keeper.extraUrlsJson),
        absorbed.flatMap((post) => [post.externalUrl, ...readUrlList(post.extraUrlsJson)]),
      ]));
      duplicateOf.set(keeper.id, null);
      for (const post of absorbed) {
        pending.delete(post.id);
        duplicateOf.set(post.id, keeper.id);
        linked += 1;
      }
    }
  }
  return { duplicateOf, extras, linked };
}

function applyPlan(rows: Row[]) {
  const plan = planCaptureCollapse(rows);
  const duplicateOf = new Map(rows.map((row) => [row.id, null as string | null]));
  const extras = new Map(rows.map((row) => [row.id, readUrlList(row.extraUrlsJson)]));
  for (const group of plan.groups) {
    duplicateOf.set(group.keeperId, null);
    extras.set(group.keeperId, JSON.parse(group.extraUrlsJson));
    for (const id of group.absorbedIds) duplicateOf.set(id, group.keeperId);
  }
  return { duplicateOf, extras, linked: plan.linked };
}

const stem = "ตามหาผู้รับทำเว็บไซต์สำหรับร้านค้าในกรุงเทพมหานคร งบประมาณหนึ่งหมื่นบาท กรุณาติดต่อ";

function row(id: string, text: string, overrides: Partial<Row> = {}): Row {
  return {
    id,
    sourceId: overrides.sourceId ?? "source-a",
    text,
    externalUrl: overrides.externalUrl ?? `https://example.invalid/${id}`,
    extraUrlsJson: overrides.extraUrlsJson ?? "[]",
  };
}

const goldenCases: Array<{ name: string; rows: Row[]; expected: { duplicateOf: Record<string, string | null>; extras: Record<string, string[]>; linked: number } }> = [
  {
    name: "truncated capture is absorbed by the longer same-source post",
    rows: [row("short", `${stem} ดูเพิ่มเติม`), row("full", `${stem} พร้อมรายละเอียดเพิ่มเติม`)],
    expected: { duplicateOf: { short: "full", full: null }, extras: { short: [], full: ["https://example.invalid/short"] }, linked: 1 },
  },
  {
    name: "equal normalized text prefers the longer raw capture",
    rows: [row("long-raw", `${stem}!!!`), row("short-raw", `${stem}`)],
    expected: { duplicateOf: { "long-raw": null, "short-raw": "long-raw" }, extras: { "long-raw": ["https://example.invalid/short-raw"], "short-raw": [] }, linked: 1 },
  },
  {
    name: "an unmarked copy replaces a marked copy",
    rows: [row("marked", `${stem}…`), row("clean", `${stem}`)],
    expected: { duplicateOf: { marked: "clean", clean: null }, extras: { marked: [], clean: ["https://example.invalid/marked"] }, linked: 1 },
  },
  {
    name: "same first sixty characters but different continuation stays separate",
    rows: [row("left", `${stem} ฝั่งซ้าย`), row("right", `${stem} ฝั่งขวา`)],
    expected: { duplicateOf: { left: null, right: null }, extras: { left: [], right: [] }, linked: 0 },
  },
  {
    name: "different sources never collapse",
    rows: [row("short", `${stem} ดูเพิ่มเติม`), row("full", `${stem} รายละเอียด`, { sourceId: "source-b" })],
    expected: { duplicateOf: { short: null, full: null }, extras: { short: [], full: [] }, linked: 0 },
  },
  {
    name: "texts shorter than the capture minimum are ignored",
    rows: [row("one", "สั้นมาก"), row("two", "สั้นมาก")],
    expected: { duplicateOf: { one: null, two: null }, extras: { one: [], two: [] }, linked: 0 },
  },
  {
    name: "a prefix chain resolves to the longest capture",
    rows: [row("short", `${stem} ดูเพิ่มเติม`), row("middle", `${stem} รายละเอียด`), row("long", `${stem} รายละเอียดพร้อมนัดหมาย`)],
    expected: {
      duplicateOf: { short: "long", middle: "long", long: null },
      extras: { short: [], middle: [], long: ["https://example.invalid/middle", "https://example.invalid/short"] },
      linked: 2,
    },
  },
];

describe("capture collapse golden dataset", () => {
  for (const item of goldenCases) {
    it(item.name, () => {
      const actual = applyPlan(item.rows);
      expect(actual.duplicateOf).toEqual(new Map(Object.entries(item.expected.duplicateOf)));
      expect(actual.extras).toEqual(new Map(Object.entries(item.expected.extras)));
      expect(actual.linked).toBe(item.expected.linked);
    });
  }
});

describe("capture collapse differential", () => {
  it("matches the legacy implementation across deterministic edge-case fixtures", () => {
    let seed = 0x5eed1234;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const suffixes = ["", "\u2026", " ดูเพิ่มเติม", " รายละเอียด", " รายละเอียดเพิ่มเติม", " ฝั่งซ้าย", " ฝั่งขวา", "..."];
    const samples: Row[][] = [];
    for (let trial = 0; trial < 250; trial++) {
      const rows: Row[] = [];
      const count = 2 + Math.floor(random() * 22);
      for (let index = 0; index < count; index++) {
        const stemLength = random() < 0.15 ? 40 : 70;
        const base = `${stem.slice(0, stemLength)}-${Math.floor(random() * 4)}`;
        const suffix = suffixes[Math.floor(random() * suffixes.length)];
        const repeat = random() < 0.12 ? "!".repeat(Math.floor(random() * 4)) : "";
        rows.push(row(
          `r${trial}-${index}`,
          `${base}${suffix}${repeat}`,
          { sourceId: random() < 0.85 ? "source-a" : "source-b" },
        ));
      }
      samples.push(rows);
    }
    for (const rows of samples) {
      expect(applyPlan(rows)).toEqual(legacyCollapse(rows));
    }
  });
});
