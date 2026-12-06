import { NextResponse } from "next/server";
import { isDatabaseConfigured, votePost } from "@/lib/db";
import { validateDeviceId } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const preferredRegion = "hnd1";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const postId = typeof id === "string" ? id.trim() : "";

  if (!postId || postId.length > 128) {
    return NextResponse.json(
      { error: "投稿IDが不正です。" },
      { status: 400 }
    );
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const obj = (body && typeof body === "object" ? body : {}) as Record<
    string,
    unknown
  >;
  const voterDeviceId = validateDeviceId(
    obj.deviceId ?? request.headers.get("x-device-id")
  );

  if (!voterDeviceId) {
    return NextResponse.json(
      { error: "端末識別子が不正です。" },
      { status: 400 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        status: "preparing",
        error: "投票機能は現在準備中です。",
      },
      { status: 503 }
    );
  }

  try {
    const result = await votePost({
      postId,
      voterDeviceId,
    });

    if (!result.ok) {
      if (result.code === "NOT_FOUND") {
        return NextResponse.json(
          { error: "対象の投稿が見つかりません。" },
          { status: 404 }
        );
      }
      if (result.code === "SELF_VOTE") {
        return NextResponse.json(
          { error: "自分の投稿には投票できません。" },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: "この作品にはすでに投票済みです。" },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        postId,
        votesCount: result.votesCount,
        hasVoted: true,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: "投票の記録に失敗しました。" },
      { status: 500 }
    );
  }
}
