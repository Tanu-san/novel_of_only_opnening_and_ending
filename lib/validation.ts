import type { EvaluationResult } from "./types";

export const MAX_TOTAL_CHARS = 200;

export function normalizeText(value: string): string {
  return value.replace(/\r\n/g, "\n").trim();
}

export function countChars(value: string): number {
  return Array.from(value).length;
}

export type EntryValidationResult =
  | {
      ok: true;
      opening: string;
      ending: string;
      openingLength: number;
      endingLength: number;
      totalLength: number;
    }
  | {
      ok: false;
      error: string;
      openingLength: number;
      endingLength: number;
      totalLength: number;
    };

export function validateEntry(
  rawOpening: unknown,
  rawEnding: unknown
): EntryValidationResult {
  if (typeof rawOpening !== "string" || typeof rawEnding !== "string") {
    return {
      ok: false,
      error: "書き出しと書き終わりは文字列で入力してください。",
      openingLength: 0,
      endingLength: 0,
      totalLength: 0,
    };
  }

  const opening = normalizeText(rawOpening);
  const ending = normalizeText(rawEnding);
  const openingLength = countChars(opening);
  const endingLength = countChars(ending);
  const totalLength = openingLength + endingLength;

  if (openingLength === 0) {
    return {
      ok: false,
      error: "書き出しを入力してください。",
      openingLength,
      endingLength,
      totalLength,
    };
  }

  if (endingLength === 0) {
    return {
      ok: false,
      error: "書き終わりを入力してください。",
      openingLength,
      endingLength,
      totalLength,
    };
  }

  if (totalLength > MAX_TOTAL_CHARS) {
    return {
      ok: false,
      error: `書き出しと書き終わりの合計は${MAX_TOTAL_CHARS}字以内にしてください（現在${totalLength}字）。`,
      openingLength,
      endingLength,
      totalLength,
    };
  }

  return {
    ok: true,
    opening,
    ending,
    openingLength,
    endingLength,
    totalLength,
  };
}

const DEVICE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;

export function validateDeviceId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!DEVICE_ID_PATTERN.test(trimmed)) return null;
  return trimmed;
}

function isAxisScore(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 25
  );
}

export function validateEvaluationPayload(
  raw: unknown
): { ok: true; evaluation: EvaluationResult } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "AI評価データが不正です。" };
  }
  const obj = raw as Record<string, unknown>;
  const openingHook = obj.openingHook;
  const endingLingering = obj.endingLingering;
  const narrativeGap = obj.narrativeGap;
  const surprise = obj.surprise;
  const comment = typeof obj.comment === "string" ? obj.comment.trim() : "";

  if (
    !isAxisScore(openingHook) ||
    !isAxisScore(endingLingering) ||
    !isAxisScore(narrativeGap) ||
    !isAxisScore(surprise)
  ) {
    return { ok: false, error: "AI評価スコアの範囲が不正です。" };
  }

  if (!comment || countChars(comment) > 600) {
    return { ok: false, error: "AI評価コメントが不正です。" };
  }

  const total = openingHook + endingLingering + narrativeGap + surprise;
  if (typeof obj.total === "number" && obj.total !== total) {
    return { ok: false, error: "AI評価の合計点が一致しません。" };
  }

  return {
    ok: true,
    evaluation: {
      openingHook,
      endingLingering,
      narrativeGap,
      surprise,
      total,
      comment,
    },
  };
}

function truncateChars(text: string, maxLen: number): string {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  if (chars.length <= maxLen) return chars.join("");
  if (maxLen <= 1) return "…";
  return `${chars.slice(0, maxLen - 1).join("")}…`;
}

export function buildXShareText(params: {
  word: string;
  opening: string;
  ending: string;
  total: number;
}): string {
  const prefix = `お題「${params.word}」／書き出し：`;
  const mid = "／書き終わり：";
  const suffix = `／AI評価 ${params.total}点 #始まりと終わり #ことば遊び`;

  const cleanOpening = params.opening.replace(/\s+/g, " ").trim();
  const cleanEnding = params.ending.replace(/\s+/g, " ").trim();

  const fixedLen = countChars(prefix) + countChars(mid) + countChars(suffix);
  const budget = Math.max(20, 140 - fixedLen);

  let openingOut = cleanOpening;
  let endingOut = cleanEnding;

  if (countChars(cleanOpening) + countChars(cleanEnding) > budget) {
    const half = Math.floor(budget / 2);
    const openingLen = countChars(cleanOpening);
    const endingLen = countChars(cleanEnding);
    if (openingLen <= half) {
      endingOut = truncateChars(cleanEnding, budget - openingLen);
    } else if (endingLen <= half) {
      openingOut = truncateChars(cleanOpening, budget - endingLen);
    } else {
      openingOut = truncateChars(cleanOpening, half);
      endingOut = truncateChars(cleanEnding, budget - half);
    }
  }

  return `${prefix}${openingOut}${mid}${endingOut}${suffix}`;
}

export function buildXShareUrl(params: {
  word: string;
  opening: string;
  ending: string;
  total: number;
}): string {
  const text = buildXShareText(params);
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
}
