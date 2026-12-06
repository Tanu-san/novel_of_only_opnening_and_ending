import { NovelApp } from "@/components/NovelApp";
import { isDatabaseConfigured } from "@/lib/db";
import { isGeminiConfigured } from "@/lib/gemini";
import { getDailyTopic } from "@/lib/words";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const initialTopic = getDailyTopic();
  const initialStatus = {
    geminiReady: isGeminiConfigured(),
    dbReady: isDatabaseConfigured(),
  };

  return (
    <NovelApp initialTopic={initialTopic} initialStatus={initialStatus} />
  );
}
