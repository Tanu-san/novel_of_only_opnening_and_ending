import { NextResponse } from "next/server";
import { evaluateNovelPair, isGeminiConfigured } from "@/lib/gemini";
import { validateEntry } from "@/lib/validation";
import { getDailyTopic } from "@/lib/words";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const preferredRegion = "hnd1";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "リクエスト形式が不正です。" },
      { status: 400 }
    );
  }

  const obj = (body && typeof body === "object" ? body : {}) as Record<
    string,
    unknown
  >;
  const validation = validateEntry(obj.opening, obj.ending);
  if (!validation.ok) {
    return NextResponse.json(
      {
        error: validation.error,
        openingLength: validation.openingLength,
        endingLength: validation.endingLength,
        totalLength: validation.totalLength,
      },
      { status: 400 }
    );
  }

  if (!isGeminiConfigured()) {
    return NextResponse.json(
      {
        status: "preparing",
        error: "AI評価機能は現在準備中です。",
      },
      { status: 503 }
    );
  }

  const topic = getDailyTopic();

  try {
    const evaluation = await evaluateNovelPair({
      word: topic.word,
      opening: validation.opening,
      ending: validation.ending,
    });

    return NextResponse.json(
      {
        topic,
        opening: validation.opening,
        ending: validation.ending,
        evaluation,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    const message =
      err instanceof Error && err.message === "GEMINI_NOT_CONFIGURED"
        ? "AI評価機能は現在準備中です。"
        : "AI評価の実行に失敗しました。しばらくしてからもう一度お試しください。";
    const status =
      err instanceof Error && err.message === "GEMINI_NOT_CONFIGURED"
        ? 503
        : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
