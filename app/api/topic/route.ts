import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import { isGeminiConfigured } from "@/lib/gemini";
import { getDailyTopic } from "@/lib/words";

export const dynamic = "force-dynamic";
export const preferredRegion = "hnd1";

export async function GET() {
  const topic = getDailyTopic();
  return NextResponse.json(
    {
      topic,
      status: {
        geminiReady: isGeminiConfigured(),
        dbReady: isDatabaseConfigured(),
      },
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
