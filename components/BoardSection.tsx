"use client";

import type { PostItem, SortMode } from "@/lib/types";

interface BoardSectionProps {
  dbReady: boolean;
  topicWord: string;
  posts: PostItem[];
  scope: "today" | "all";
  sort: SortMode;
  isLoading: boolean;
  error: string | null;
  votingId: string | null;
  voteFeedback: Record<string, string>;
  lastUpdatedLabel: string;
  onScopeChange: (scope: "today" | "all") => void;
  onSortChange: (sort: SortMode) => void;
  onRefresh: () => void;
  onVote: (postId: string) => void;
}

function formatCreatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const jstMs = date.getTime() + 9 * 60 * 60 * 1000;
  const d = new Date(jstMs);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mi = String(d.getUTCMinutes()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${mi} JST`;
}

export function BoardSection({
  dbReady,
  topicWord,
  posts,
  scope,
  sort,
  isLoading,
  error,
  votingId,
  voteFeedback,
  lastUpdatedLabel,
  onScopeChange,
  onSortChange,
  onRefresh,
  onVote,
}: BoardSectionProps) {
  return (
    <section aria-label="投稿掲示板" className="mt-10 sm:mt-14">
      <div className="border-t-4 border-[#111111] pt-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="font-tech text-[11px] font-bold uppercase tracking-[0.2em] text-[#1736a8]">
              STEP 04 // PUBLIC ARCHIVE (VOTE ONLY)
            </div>
            <h2 className="mt-1 font-literary text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111111]">
              余白の掲示板
            </h2>
            <p className="mt-1 text-xs text-[#524e47]">
              コメント欄はありません。AI評価と、あなたの想像を動かした一票だけで響き合います。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-tech text-[11px] text-[#524e47]">
              {lastUpdatedLabel ? `更新: ${lastUpdatedLabel}` : "随時更新"}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={!dbReady || isLoading}
              className="border-2 border-[#111111] bg-[#fcfaf5] px-3 py-1.5 font-tech text-xs font-bold text-[#111111] hover:bg-[#e7e0d2] disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? "同期中..." : "更新"}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between border-y border-[#111111] py-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onScopeChange("today")}
              className={`border-2 border-[#111111] px-3 py-1.5 text-xs font-bold cursor-pointer ${
                scope === "today"
                  ? "bg-[#111111] text-[#fcfaf5]"
                  : "bg-[#fcfaf5] text-[#111111] hover:bg-[#e7e0d2]"
              }`}
            >
              今日のお題「{topicWord}」
            </button>
            <button
              type="button"
              onClick={() => onScopeChange("all")}
              className={`border-2 border-[#111111] px-3 py-1.5 text-xs font-bold cursor-pointer ${
                scope === "all"
                  ? "bg-[#111111] text-[#fcfaf5]"
                  : "bg-[#fcfaf5] text-[#111111] hover:bg-[#e7e0d2]"
              }`}
            >
              すべての投稿
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-tech text-[11px] font-bold text-[#524e47] mr-1">
              SORT:
            </span>
            {(
              [
                { value: "latest", label: "新着" },
                { value: "votes", label: "投票順" },
                { value: "score", label: "AI評価順" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onSortChange(opt.value)}
                className={`border border-[#111111] px-2.5 py-1 text-xs font-bold cursor-pointer ${
                  sort === opt.value
                    ? "bg-[#1736a8] text-[#fcfaf5]"
                    : "bg-[#fcfaf5] text-[#111111] hover:bg-[#e7e0d2]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!dbReady ? (
        <div className="mt-6 border-2 border-[#111111] bg-[#fcfaf5] p-6 void-hatch">
          <div className="inline-block border-2 border-[#111111] bg-[#e0ad1a] px-2.5 py-0.5 font-tech text-xs font-bold text-[#111111]">
            STANDBY // 準備中
          </div>
          <p className="mt-3 text-sm font-bold text-[#111111]">
            掲示板・投票機能は現在準備中です。
          </p>
          <p className="mt-1 text-xs text-[#524e47]">
            データベース環境（DATABASE_URL）が設定されると、作品の投稿と投票が自動的に有効になります。
          </p>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="mt-6 border-2 border-[#d6361f] bg-[#fff1ee] p-4 text-sm font-bold text-[#d6361f]"
        >
          {error}
        </div>
      ) : posts.length === 0 ? (
        <div className="mt-6 border-2 border-[#111111] bg-[#fcfaf5] p-8 text-center">
          <p className="font-literary text-base font-bold text-[#111111]">
            まだ投稿がありません。
          </p>
          <p className="mt-1 text-xs text-[#524e47]">
            最初の「書き出し」と「書き終わり」を刻んでみてください。
          </p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6">
          {posts.map((post, idx) => {
            const isVoting = votingId === post.id;
            const feedback = voteFeedback[post.id];
            const voteDisabled = post.isMine || post.hasVoted || isVoting;

            return (
              <article
                key={post.id}
                className="relative border-2 border-[#111111] bg-[#fcfaf5] p-4 sm:p-5 decon-shadow"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111111] pb-2.5">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-tech bg-[#111111] px-2 py-0.5 text-[11px] font-bold text-[#fcfaf5]">
                      #{String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="border border-[#111111] bg-[#e0ad1a] px-2 py-0.5 text-xs font-bold text-[#111111]">
                      お題「{post.topicWord}」
                    </span>
                    {post.isMine && (
                      <span className="border border-[#1736a8] bg-[#eef2ff] px-2 py-0.5 text-[11px] font-bold text-[#1736a8]">
                        あなたの投稿
                      </span>
                    )}
                  </div>
                  <time className="font-tech text-[11px] text-[#524e47]">
                    {formatCreatedAt(post.createdAt)}
                  </time>
                </div>

                <div className="mt-4 space-y-3">
                  <div className="min-w-0">
                    <div className="font-tech text-[10px] font-bold uppercase tracking-[0.18em] text-[#524e47]">
                      OPENING // 書き出し
                    </div>
                    <p className="mt-1 font-literary text-base sm:text-lg leading-relaxed text-[#111111] whitespace-pre-wrap break-anywhere">
                      {post.opening}
                    </p>
                  </div>

                  <div className="void-hatch border-y border-dashed border-[#111111] px-3 py-1.5 text-center">
                    <span className="font-tech text-[10px] tracking-[0.22em] text-[#524e47]">
                      /// 本文不在 — READERS IMAGINE THE MIDDLE ///
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="font-tech text-[10px] font-bold uppercase tracking-[0.18em] text-[#524e47]">
                      ENDING // 書き終わり
                    </div>
                    <p className="mt-1 font-literary text-base sm:text-lg leading-relaxed text-[#111111] whitespace-pre-wrap break-anywhere">
                      {post.ending}
                    </p>
                  </div>
                </div>

                <div className="mt-4 border-t-2 border-[#111111] pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-tech text-xs font-bold text-[#d6361f]">
                        AI SCORE
                      </span>
                      <span className="font-tech text-xl font-bold text-[#111111]">
                        {post.scoreTotal}
                        <span className="text-xs text-[#524e47]">/100</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 font-tech text-[11px] text-[#111111]">
                      <span className="border border-[#111111] bg-[#f3efe6] px-1.5 py-0.5">
                        掴み {post.scoreOpening}
                      </span>
                      <span className="border border-[#111111] bg-[#f3efe6] px-1.5 py-0.5">
                        余韻 {post.scoreEnding}
                      </span>
                      <span className="border border-[#111111] bg-[#f3efe6] px-1.5 py-0.5">
                        落差 {post.scoreGap}
                      </span>
                      <span className="border border-[#111111] bg-[#f3efe6] px-1.5 py-0.5">
                        意外性 {post.scoreSurprise}
                      </span>
                    </div>
                  </div>

                  <p className="mt-2.5 border-l-2 border-[#111111] pl-3 text-xs leading-relaxed text-[#524e47] break-anywhere">
                    {post.aiComment}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[#111111] pt-3">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-tech text-[11px] font-bold uppercase text-[#524e47]">
                      VOTES
                    </span>
                    <span className="font-tech text-xl font-bold text-[#1736a8]">
                      {post.votesCount}
                    </span>
                    <span className="text-xs text-[#524e47]">票</span>
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    <button
                      type="button"
                      disabled={voteDisabled}
                      onClick={() => onVote(post.id)}
                      className={`min-h-[40px] border-2 border-[#111111] px-4 py-1.5 text-xs font-bold transition-colors ${
                        post.isMine
                          ? "bg-[#e7e0d2] text-[#524e47] cursor-not-allowed"
                          : post.hasVoted
                            ? "bg-[#1736a8] text-[#fcfaf5] cursor-default"
                            : "bg-[#fcfaf5] text-[#111111] hover:bg-[#e0ad1a] decon-shadow-blue cursor-pointer"
                      }`}
                    >
                      {post.isMine
                        ? "自分の投稿には投票不可"
                        : post.hasVoted
                          ? "投票済み"
                          : isVoting
                            ? "投票中..."
                            : "この作品に投票 (+1)"}
                    </button>
                    {feedback && (
                      <span className="text-[11px] font-bold text-[#d6361f]">
                        {feedback}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
