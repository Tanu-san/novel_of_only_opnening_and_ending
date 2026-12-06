"use client";

import type { EvaluationResult } from "@/lib/types";
import { buildXShareUrl } from "@/lib/validation";

interface EvaluationPanelProps {
  word: string;
  opening: string;
  ending: string;
  evaluation: EvaluationResult;
  dbReady: boolean;
  isPosting: boolean;
  isPosted: boolean;
  postError: string | null;
  onPublish: () => void;
  onResetForEdit: () => void;
}

const AXES: Array<{
  key: keyof Pick<
    EvaluationResult,
    "openingHook" | "endingLingering" | "narrativeGap" | "surprise"
  >;
  label: string;
  code: string;
  desc: string;
}> = [
  {
    key: "openingHook",
    label: "書き出しの掴み",
    code: "01",
    desc: "最初の一文で続きを読みたくなるか",
  },
  {
    key: "endingLingering",
    label: "書き終わりの余韻",
    code: "02",
    desc: "最後の一文の着地と、残るもの",
  },
  {
    key: "narrativeGap",
    label: "始まりと終わりの落差",
    code: "03",
    desc: "2つの文の間に想像させる距離と広がり",
  },
  {
    key: "surprise",
    label: "意外性",
    code: "04",
    desc: "予想外の組み合わせ・転換があるか",
  },
];

export function EvaluationPanel({
  word,
  opening,
  ending,
  evaluation,
  dbReady,
  isPosting,
  isPosted,
  postError,
  onPublish,
  onResetForEdit,
}: EvaluationPanelProps) {
  const shareUrl = buildXShareUrl({
    word,
    opening,
    ending,
    total: evaluation.total,
  });

  return (
    <section
      aria-label="AI評価結果"
      className="relative border-2 border-[#111111] bg-[#fcfaf5] p-4 sm:p-6 decon-shadow-red"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#111111] pb-4">
        <div className="min-w-0">
          <div className="font-tech text-[11px] uppercase tracking-[0.2em] text-[#d6361f] font-bold">
            STEP 02 // AI CRITIQUE
          </div>
          <h2 className="mt-1 font-literary text-xl sm:text-2xl font-extrabold tracking-tight text-[#111111]">
            AI評価レポート
          </h2>
        </div>

        <div className="flex items-baseline gap-1 border-2 border-[#111111] bg-[#111111] px-4 py-2 text-[#fcfaf5] decon-clip">
          <span className="font-tech text-3xl sm:text-4xl font-bold leading-none">
            {evaluation.total}
          </span>
          <span className="font-tech text-xs text-[#e0ad1a]">/ 100</span>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {AXES.map((axis) => {
          const score = evaluation[axis.key];
          const pct = Math.max(0, Math.min(100, (score / 25) * 100));
          return (
            <div
              key={axis.key}
              className="border border-[#111111] bg-[#f3efe6] p-3"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-tech mr-1.5 text-[11px] font-bold text-[#1736a8]">
                    {axis.code}
                  </span>
                  <span className="text-sm font-bold text-[#111111]">
                    {axis.label}
                  </span>
                </div>
                <div className="font-tech shrink-0 text-sm font-bold text-[#111111]">
                  {score}
                  <span className="text-[11px] text-[#524e47]">/25</span>
                </div>
              </div>
              <p className="mt-0.5 text-[11px] text-[#524e47]">{axis.desc}</p>
              <div className="mt-2 h-2 w-full border border-[#111111] bg-[#fcfaf5]">
                <div
                  className="h-full bg-[#111111] transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-5 border-l-4 border-[#d6361f] bg-[#f3efe6] px-4 py-3">
        <div className="font-tech text-[11px] font-bold uppercase tracking-[0.16em] text-[#524e47]">
          EDITOR NOTE
        </div>
        <p className="mt-1.5 text-sm leading-relaxed text-[#111111] break-anywhere">
          {evaluation.comment}
        </p>
      </div>

      {postError && (
        <div
          role="alert"
          className="mt-4 border-2 border-[#d6361f] bg-[#fff1ee] px-3 py-2 text-xs font-bold text-[#d6361f]"
        >
          {postError}
        </div>
      )}

      <div className="mt-5 border-t-2 border-dashed border-[#111111] pt-4">
        <div className="font-tech mb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[#524e47]">
          STEP 03 // PUBLISH OR REWRITE
        </div>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={onPublish}
            disabled={!dbReady || isPosting || isPosted}
            className={`inline-flex min-h-[44px] items-center justify-center border-2 border-[#111111] px-5 py-2.5 text-sm font-bold transition-transform active:translate-x-[2px] active:translate-y-[2px] ${
              isPosted
                ? "bg-[#1736a8] text-[#fcfaf5] cursor-default"
                : !dbReady
                  ? "bg-[#e7e0d2] text-[#524e47] cursor-not-allowed"
                  : "bg-[#d6361f] text-[#fcfaf5] hover:bg-[#b82b17] decon-shadow cursor-pointer"
            }`}
          >
            {isPosted
              ? "掲示板に投稿しました"
              : !dbReady
                ? "掲示板は準備中"
                : isPosting
                  ? "投稿中..."
                  : "この評価で掲示板に投稿する"}
          </button>

          <a
            href={shareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center border-2 border-[#111111] bg-[#111111] px-4 py-2.5 text-sm font-bold text-[#fcfaf5] hover:bg-[#2a2a2a] transition-colors"
          >
            Xで結果を共有
          </a>

          <button
            type="button"
            onClick={onResetForEdit}
            className="inline-flex min-h-[44px] items-center justify-center border-2 border-[#111111] bg-[#fcfaf5] px-4 py-2.5 text-sm font-bold text-[#111111] hover:bg-[#e7e0d2] transition-colors cursor-pointer"
          >
            書き直す
          </button>
        </div>
      </div>
    </section>
  );
}
