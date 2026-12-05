import { normalizeText } from "./normalize";

export const PREFIX_DUP_MIN = 60;

const TRUNCATION = /ดูเพิ่มเติม|see more|…|\.{2,}/gi;

export function hasTruncationMarker(text: string) {
  return /ดูเพิ่มเติม|see more|…|\.{2,}/i.test(text);
}

export function stripTruncationMarkers(text: string) {
  return text.replace(TRUNCATION, " ").replace(/\s+/g, " ").trim();
}

export function captureText(text: string) {
  return normalizeText(stripTruncationMarkers(text));
}

export type CaptureMeta = {
  text: string;
  marked: boolean;
  rawLength: number;
};

export function captureMeta(text: string): CaptureMeta {
  return {
    text: captureText(text),
    marked: hasTruncationMarker(text),
    rawLength: text.length,
  };
}

export function chooseKeeperMeta(left: CaptureMeta, right: CaptureMeta): "left" | "right" | null {
  const leftText = left.text;
  const rightText = right.text;
  if (!leftText || !rightText) return null;
  if (leftText === rightText) {
    if (leftText.length < PREFIX_DUP_MIN) return null;
    if (left.marked && !right.marked) return "right";
    if (right.marked && !left.marked) return "left";
    return left.rawLength >= right.rawLength ? "left" : "right";
  }
  if (rightText.startsWith(leftText) && leftText.length >= PREFIX_DUP_MIN && rightText.length > leftText.length) return "right";
  if (leftText.startsWith(rightText) && rightText.length >= PREFIX_DUP_MIN && leftText.length > rightText.length) return "left";
  return null;
}

export function chooseKeeper(leftText: string, rightText: string): "left" | "right" | null {
  return chooseKeeperMeta(captureMeta(leftText), captureMeta(rightText));
}

export function sameSourceCapture(
  left: { sourceId: string; text: string },
  right: { sourceId: string; text: string },
) {
  if (left.sourceId !== right.sourceId) return null;
  return chooseKeeper(left.text, right.text);
}

export function mergePermalinks(primary: string, lists: string[][]) {
  const seen = new Set([primary.trim()]);
  const extras: string[] = [];
  for (const list of lists) {
    for (const url of list) {
      const clean = url.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      extras.push(clean);
    }
  }
  return extras;
}

export function readUrlList(value: string | null | undefined) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}
