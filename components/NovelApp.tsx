"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  DailyTopic,
  EvaluationResult,
  PostItem,
  ServiceStatus,
  SortMode,
} from "@/lib/types";
import {
  MAX_TOTAL_CHARS,
  countChars,
  normalizeText,
  validateEntry,
} from "@/lib/validation";
import { BoardSection } from "./BoardSection";
import { EvaluationPanel } from "./EvaluationPanel";

const DEVICE_ID_STORAGE_KEY = "hajimari_owari_device_id";
const POLL_INTERVAL_MS = 15_000;

function getOrCreateDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `dev_${crypto.randomUUID()}`
        : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  }
}

function formatNowJstClock(): string {
  const jst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const hh = String(jst.getUTCHours()).padStart(2, "0");
  const mm = String(jst.getUTCMinutes()).padStart(2, "0");
  const ss = String(jst.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

interface NovelAppProps {
  initialTopic: DailyTopic;
  initialStatus: ServiceStatus;
}

export function NovelApp({ initialTopic, initialStatus }: NovelAppProps) {
  const [topic, setTopic] = useState<DailyTopic>(initialTopic);
  const [status, setStatus] = useState<ServiceStatus>(initialStatus);
  const [deviceId, setDeviceId] = useState<string | null>(null);

  const [opening, setOpening] = useState("");
  const [ending, setEnding] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);

  const [evaluatedSnapshot, setEvaluatedSnapshot] = useState<{
    word: string;
    opening: string;
    ending: string;
    evaluation: EvaluationResult;
  } | null>(null);

  const [isPosting, setIsPosting] = useState(false);
  const [isPosted, setIsPosted] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  const [scope, setScope] = useState<"today" | "all">("today");
  const [sort, setSort] = useState<SortMode>("latest");
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [isBoardLoading, setIsBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState("");
  const [votingId, setVotingId] = useState<string | null>(null);
  const [voteFeedback, setVoteFeedback] = useState<Record<string, string>>({});

  const openingInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setDeviceId(getOrCreateDeviceId());
  }, []);

  const openingCount = useMemo(() => countChars(normalizeText(opening)), [opening]);
  const endingCount = useMemo(() => countChars(normalizeText(ending)), [ending]);
  const totalCount = openingCount + endingCount;
  const isOverLimit = totalCount > MAX_TOTAL_CHARS;

  const isDraftMatchingEvaluation =
    evaluatedSnapshot !== null &&
    normalizeText(opening) === evaluatedSnapshot.opening &&
    normalizeText(ending) === evaluatedSnapshot.ending;

  const fetchPosts = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!deviceId) return;
      if (!opts?.silent) {
        setIsBoardLoading(true);
      }
      try {
        const params = new URLSearchParams({
          scope,
          sort,
        });
        const res = await fetch(`/api/posts?${params.toString()}`, {
          headers: {
            "x-device-id": deviceId,
          },
          cache: "no-store",
        });
        const data = (await res.json()) as {
          ready?: boolean;
          topic?: DailyTopic;
          posts?: PostItem[];
          error?: string;
        };
        if (data.topic) {
          setTopic(data.topic);
        }
        if (data.ready === false) {
          setStatus((prev) => ({ ...prev, dbReady: false }));
          setPosts([]);
          setBoardError(null);
          return;
        }
        if (!res.ok) {
          setBoardError(data.error ?? "掲示板の取得に失敗しました。");
          return;
        }
        setStatus((prev) => ({ ...prev, dbReady: true }));
        setPosts(data.posts ?? []);
        setBoardError(null);
        setLastUpdatedLabel(formatNowJstClock());
      } catch {
        if (!opts?.silent) {
          setBoardError("通信エラーにより掲示板を取得できませんでした。");
        }
      } finally {
        if (!opts?.silent) {
          setIsBoardLoading(false);
        }
      }
    },
    [deviceId, scope, sort]
  );

  useEffect(() => {
    if (!deviceId) return;
    void fetchPosts();
  }, [deviceId, fetchPosts]);

  useEffect(() => {
    if (!deviceId || !status.dbReady) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchPosts({ silent: true });
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [deviceId, status.dbReady, fetchPosts]);

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setPostError(null);

    const validation = validateEntry(opening, ending);
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    if (!status.geminiReady) {
      setFormError("AI評価機能は現在準備中です。");
      return;
    }

    setIsEvaluating(true);
    setIsPosted(false);
    try {
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          opening: validation.opening,
          ending: validation.ending,
        }),
      });
      const data = (await res.json()) as {
        topic?: DailyTopic;
        opening?: string;
        ending?: string;
        evaluation?: EvaluationResult;
        status?: string;
        error?: string;
      };

      if (res.status === 503 && data.status === "preparing") {
        setStatus((prev) => ({ ...prev, geminiReady: false }));
        setFormError(data.error ?? "AI評価機能は現在準備中です。");
        return;
      }

      if (!res.ok || !data.evaluation) {
        setFormError(data.error ?? "AI評価の取得に失敗しました。");
        return;
      }

      const activeTopic = data.topic ?? topic;
      setTopic(activeTopic);
      setEvaluatedSnapshot({
        word: activeTopic.word,
        opening: data.opening ?? validation.opening,
        ending: data.ending ?? validation.ending,
        evaluation: data.evaluation,
      });
    } catch {
      setFormError("通信エラーが発生しました。もう一度お試しください。");
    } finally {
      setIsEvaluating(false);
    }
  };

  const handlePublish = async () => {
    if (!evaluatedSnapshot || !deviceId || isPosting || isPosted) return;
    setPostError(null);
    setIsPosting(true);
    try {
      const res = await fetch("/api/posts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-device-id": deviceId,
        },
        body: JSON.stringify({
          opening: evaluatedSnapshot.opening,
          ending: evaluatedSnapshot.ending,
          deviceId,
          evaluation: evaluatedSnapshot.evaluation,
        }),
      });
      const data = (await res.json()) as {
        post?: PostItem;
        status?: string;
        error?: string;
      };
      if (res.status === 503 && data.status === "preparing") {
        setStatus((prev) => ({ ...prev, dbReady: false }));
        setPostError(data.error ?? "掲示板機能は現在準備中です。");
        return;
      }
      if (!res.ok || !data.post) {
        setPostError(data.error ?? "投稿に失敗しました。");
        return;
      }
      setIsPosted(true);
      setPosts((prev) => [data.post!, ...prev]);
      setLastUpdatedLabel(formatNowJstClock());
      void fetchPosts({ silent: true });
    } catch {
      setPostError("通信エラーにより投稿できませんでした。");
    } finally {
      setIsPosting(false);
    }
  };

  const handleVote = async (postId: string) => {
    if (!deviceId || votingId) return;
    setVotingId(postId);
    setVoteFeedback((prev) => {
      const next = { ...prev };
      delete next[postId];
      return next;
    });

    try {
      const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/vote`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-device-id": deviceId,
        },
        body: JSON.stringify({ deviceId }),
      });
      const data = (await res.json()) as {
        votesCount?: number;
        hasVoted?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setVoteFeedback((prev) => ({
          ...prev,
          [postId]: data.error ?? "投票できませんでした。",
        }));
        return;
      }

      setPosts((prev) =>
        prev.map((item) =>
          item.id === postId
            ? {
                ...item,
                votesCount: data.votesCount ?? item.votesCount + 1,
                hasVoted: true,
              }
            : item
        )
      );
      setLastUpdatedLabel(formatNowJstClock());
    } catch {
      setVoteFeedback((prev) => ({
        ...prev,
        [postId]: "通信エラーが発生しました。",
      }));
    } finally {
      setVotingId(null);
    }
  };

  const handleResetForEdit = () => {
    setEvaluatedSnapshot(null);
    setIsPosted(false);
    setPostError(null);
    openingInputRef.current?.focus();
  };

  const meterRatio = Math.min(100, (totalCount / MAX_TOTAL_CHARS) * 100);
  const meterColor = isOverLimit
    ? "bg-[#d6361f]"
    : totalCount >= 180
      ? "bg-[#e0ad1a]"
      : "bg-[#111111]";

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
      {/* Masthead & Daily Topic Monolith */}
      <header className="relative border-b-4 border-[#111111] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111111] pb-2 font-tech text-[11px] uppercase tracking-[0.16em] text-[#524e47]">
          <span>WORDPLAY SERIES // DECONSTRUCTED NOVEL</span>
          <span>JST {topic.displayDate}</span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-12 md:items-stretch">
          <div className="min-w-0 md:col-span-7 flex flex-col justify-between">
            <div>
              <div className="inline-block border border-[#111111] bg-[#111111] px-2 py-0.5 font-tech text-[10px] font-bold tracking-[0.2em] text-[#e0ad1a]">
                NO MIDDLE // ONLY TWO EDGES
              </div>
              <h1 className="mt-2.5 font-literary text-3xl sm:text-4xl font-extrabold leading-[1.15] tracking-tight text-[#111111]">
                はじまり<span className="text-[#d6361f]">と</span>おわり
              </h1>
            </div>
            <p className="mt-3 text-xs sm:text-sm leading-relaxed text-[#524e47]">
              書くのは「書き出し」と「書き終わり」だけ。本文は書かず、2つの文のあいだに広がる物語を、読む側の想像に委ねます。
            </p>
          </div>

          <div className="min-w-0 md:col-span-5">
            <div className="h-full border-2 border-[#111111] bg-[#111111] p-4 sm:p-5 text-[#fcfaf5] decon-clip decon-shadow-red flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 font-tech text-[11px] tracking-[0.16em] text-[#e0ad1a]">
                <span>TODAY&apos;S KEYWORD</span>
                <span>
                  #{String(topic.wordIndex + 1).padStart(2, "0")}/
                  {topic.totalWords}
                </span>
              </div>

              <div className="my-3 border-y border-[#fcfaf5]/25 py-3">
                <div className="font-literary text-3xl sm:text-4xl font-extrabold tracking-wider text-[#fcfaf5] break-anywhere">
                  {topic.word}
                </div>
              </div>

              <p className="text-[11px] leading-snug text-[#e7e0d2]">
                毎日 JST 0:00 に全員共通で更新。この言葉をそのまま文中に含めなくても構いません。
              </p>
            </div>
          </div>
        </div>

        {(!status.geminiReady || !status.dbReady) && (
          <div
            role="status"
            className="mt-5 border-2 border-[#111111] bg-[#e0ad1a] px-4 py-3 text-xs font-bold text-[#111111]"
          >
            <span className="font-tech mr-2 bg-[#111111] px-1.5 py-0.5 text-[10px] text-[#fcfaf5]">
              準備中
            </span>
            {!status.geminiReady && !status.dbReady
              ? "現在、AI評価機能および掲示板機能は環境設定の準備中です。お題の閲覧と下書きの作成はそのままお試しいただけます。"
              : !status.geminiReady
                ? "現在、AI評価機能は準備中です（GEMINI_API_KEY 未設定）。"
                : "現在、掲示板・投票機能は準備中です（DATABASE_URL 未設定）。"}
          </div>
        )}
      </header>

      {/* Main Writing Studio */}
      <main className="mt-7 space-y-7">
        <section
          aria-label="小説の書き出しと書き終わり作成フォーム"
          className="border-2 border-[#111111] bg-[#fcfaf5] p-4 sm:p-6 decon-shadow"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-[#111111] pb-3">
            <div>
              <div className="font-tech text-[11px] font-bold uppercase tracking-[0.2em] text-[#1736a8]">
                STEP 01 // COMPOSE TWO EDGES
              </div>
              <h2 className="mt-0.5 font-literary text-xl font-extrabold text-[#111111]">
                2文で物語の輪郭を描く
              </h2>
            </div>
            <div className="font-tech text-xs font-bold text-[#524e47]">
              時間制限なし / 合計{MAX_TOTAL_CHARS}字以内（配分自由）
            </div>
          </div>

          <form onSubmit={handleEvaluate} className="mt-5 space-y-4">
            {/* Opening Input */}
            <div className="border-2 border-[#111111] bg-[#f3efe6] p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="opening-input"
                  className="font-bold text-sm text-[#111111]"
                >
                  <span className="font-tech mr-2 bg-[#111111] px-1.5 py-0.5 text-[11px] text-[#fcfaf5]">
                    01
                  </span>
                  書き出し
                </label>
                <span className="font-tech text-xs text-[#524e47]">
                  {openingCount}字
                </span>
              </div>
              <textarea
                ref={openingInputRef}
                id="opening-input"
                name="opening"
                rows={4}
                value={opening}
                onChange={(e) => {
                  setOpening(e.target.value);
                  setFormError(null);
                  setIsPosted(false);
                }}
                placeholder="物語の最初の一文を書く（例：改札を出た瞬間、見知らぬ男が私の名前を呼んで傘を差し出した。）"
                className="mt-2.5 w-full resize-y border-2 border-[#111111] bg-[#fcfaf5] p-3 font-literary text-base leading-relaxed text-[#111111] placeholder:text-[#524e47]/60 focus:border-[#d6361f] focus:outline-none"
              />
            </div>

            {/* Fractured Unwritten Body Divider */}
            <div className="void-hatch-strong border-y-2 border-dashed border-[#111111] px-3 py-2.5 text-center">
              <span className="inline-block bg-[#fcfaf5] px-3 py-0.5 font-tech text-[11px] font-bold tracking-[0.18em] text-[#111111] border border-[#111111]">
                /// 本文は書かない — LEAVE THE MIDDLE TO IMAGINATION ///
              </span>
            </div>

            {/* Ending Input */}
            <div className="border-2 border-[#111111] bg-[#f3efe6] p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="ending-input"
                  className="font-bold text-sm text-[#111111]"
                >
                  <span className="font-tech mr-2 bg-[#d6361f] px-1.5 py-0.5 text-[11px] text-[#fcfaf5]">
                    02
                  </span>
                  書き終わり
                </label>
                <span className="font-tech text-xs text-[#524e47]">
                  {endingCount}字
                </span>
              </div>
              <textarea
                id="ending-input"
                name="ending"
                rows={4}
                value={ending}
                onChange={(e) => {
                  setEnding(e.target.value);
                  setFormError(null);
                  setIsPosted(false);
                }}
                placeholder="物語の最後の一文を書く（例：十年後、遺品整理で見つかったビニール傘の柄には、まだ私の筆跡が残っていた。）"
                className="mt-2.5 w-full resize-y border-2 border-[#111111] bg-[#fcfaf5] p-3 font-literary text-base leading-relaxed text-[#111111] placeholder:text-[#524e47]/60 focus:border-[#d6361f] focus:outline-none"
              />
            </div>

            {/* Combined 200-char meter */}
            <div className="border border-[#111111] bg-[#f3efe6] p-3">
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span className="text-[#524e47]">合計文字数（配分自由）</span>
                <span
                  className={`font-tech ${
                    isOverLimit ? "text-[#d6361f]" : "text-[#111111]"
                  }`}
                >
                  {totalCount} / {MAX_TOTAL_CHARS}字
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full border border-[#111111] bg-[#fcfaf5]">
                <div
                  className={`h-full transition-all duration-150 ${meterColor}`}
                  style={{ width: `${meterRatio}%` }}
                />
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="border-2 border-[#d6361f] bg-[#fff1ee] px-3.5 py-2.5 text-xs font-bold text-[#d6361f]"
              >
                {formError}
              </div>
            )}

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between pt-1">
              <p className="text-[11px] text-[#524e47]">
                評価結果を見てから、掲示板へ投稿するか書き直すかを決められます。
              </p>
              <button
                type="submit"
                disabled={
                  isEvaluating ||
                  !status.geminiReady ||
                  isOverLimit ||
                  openingCount === 0 ||
                  endingCount === 0
                }
                className={`min-h-[46px] shrink-0 border-2 border-[#111111] px-6 py-2.5 text-sm font-bold transition-transform active:translate-x-[2px] active:translate-y-[2px] ${
                  !status.geminiReady
                    ? "bg-[#e7e0d2] text-[#524e47] cursor-not-allowed"
                    : isEvaluating ||
                        isOverLimit ||
                        openingCount === 0 ||
                        endingCount === 0
                      ? "bg-[#e7e0d2] text-[#524e47] cursor-not-allowed"
                      : "bg-[#111111] text-[#fcfaf5] hover:bg-[#1736a8] decon-shadow-red cursor-pointer"
                }`}
              >
                {!status.geminiReady
                  ? "AI評価は準備中"
                  : isEvaluating
                    ? "AIが余白を精読中..."
                    : "AIに評価してもらう"}
              </button>
            </div>
          </form>
        </section>

        {/* Evaluation Result Slab */}
        {evaluatedSnapshot && isDraftMatchingEvaluation && (
          <EvaluationPanel
            word={evaluatedSnapshot.word}
            opening={evaluatedSnapshot.opening}
            ending={evaluatedSnapshot.ending}
            evaluation={evaluatedSnapshot.evaluation}
            dbReady={status.dbReady}
            isPosting={isPosting}
            isPosted={isPosted}
            postError={postError}
            onPublish={handlePublish}
            onResetForEdit={handleResetForEdit}
          />
        )}

        {/* Public Board */}
        <BoardSection
          dbReady={status.dbReady}
          topicWord={topic.word}
          posts={posts}
          scope={scope}
          sort={sort}
          isLoading={isBoardLoading}
          error={boardError}
          votingId={votingId}
          voteFeedback={voteFeedback}
          lastUpdatedLabel={lastUpdatedLabel}
          onScopeChange={setScope}
          onSortChange={setSort}
          onRefresh={() => void fetchPosts()}
          onVote={(postId) => void handleVote(postId)}
        />
      </main>

      <footer className="mt-14 border-t-2 border-[#111111] pt-4 text-center font-tech text-[11px] text-[#524e47]">
        はじまりとおわり // 毎日のお題 × 余白の創作
      </footer>
    </div>
  );
}
