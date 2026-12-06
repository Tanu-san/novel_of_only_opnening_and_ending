import { NextResponse } from "next/server";
import {
  createPost,
  isDatabaseConfigured,
  listPosts,
  type SortMode,
} from "@/lib/db";
import {
  validateDeviceId,
  validateEntry,
  validateEvaluationPayload,
} from "@/lib/validation";
import { getDailyTopic } from "@/lib/words";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const preferredRegion = "hnd1";

function parseSort(raw: string | null): SortMode {
  if (raw === "votes" || raw === "score" || raw === "latest") {
    return raw;
  }
  return "latest";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const scope = url.searchParams.get("scope") === "all" ? "all" : "today";
  const sort = parseSort(url.searchParams.get("sort"));
  const rawDeviceId =
    request.headers.get("x-device-id") ?? url.searchParams.get("deviceId");
  const deviceId = validateDeviceId(rawDeviceId);
  const topic = getDailyTopic();

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        ready: false,
        status: "preparing",
        topic,
        posts: [],
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  try {
    const posts = await listPosts({
      topicDate: scope === "all" ? null : topic.dateKey,
      deviceId,
      sort,
    });

    return NextResponse.json(
      {
        ready: true,
        topic,
        posts,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch {
    return NextResponse.json(
      {
        error: "掲示板データの読み込みに失敗しました。",
      },
      { status: 500 }
    );
  }
}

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

  const entryValidation = validateEntry(obj.opening, obj.ending);
  if (!entryValidation.ok) {
    return NextResponse.json(
      { error: entryValidation.error },
      { status: 400 }
    );
  }

  const deviceId = validateDeviceId(
    obj.deviceId ?? request.headers.get("x-device-id")
  );
  if (!deviceId) {
    return NextResponse.json(
      { error: "端末識別子が不正です。" },
      { status: 400 }
    );
  }

  const evalValidation = validateEvaluationPayload(obj.evaluation);
  if (!evalValidation.ok) {
    return NextResponse.json(
      { error: evalValidation.error },
      { status: 400 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        status: "preparing",
        error: "掲示板機能は現在準備中です。",
      },
      { status: 503 }
    );
  }

  const topic = getDailyTopic();

  try {
    const post = await createPost({
      topicDate: topic.dateKey,
      topicWord: topic.word,
      opening: entryValidation.opening,
      ending: entryValidation.ending,
      authorDeviceId: deviceId,
      evaluation: evalValidation.evaluation,
    });

    return NextResponse.json(
      { post },
      {
        status: 201,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: "投稿の保存に失敗しました。" },
      { status: 500 }
    );
  }
}
