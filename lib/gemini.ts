import type { EvaluationResult } from "./types";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const DISCOVERY_TIMEOUT_MS = 8_000;
const PER_ATTEMPT_TIMEOUT_MS = 12_000;
const MAX_CANDIDATE_MODELS = 3;
const MODEL_CACHE_TTL_MS = 10 * 60 * 1000;

const FALLBACK_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];

const EXCLUDED_MODEL_PATTERNS = [
  "embedding",
  "imagen",
  "veo",
  "lyria",
  "tts",
  "audio",
  "image",
  "vision",
  "aqa",
  "bisection",
  "robotics",
  "computer-use",
  "deep-research",
  "transcribe",
  "live",
  "genie",
  "gemma",
  "decision",
  "omni",
];

const DEPRECATED_MODEL_PREFIXES = [
  "gemini-1.0",
  "gemini-1.5",
  "gemini-2.0",
  "gemini-2.5",
];

let cachedModels: { models: string[]; expiresAt: number } | null = null;

export function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY ?? "").trim();
}

export function isGeminiConfigured(): boolean {
  return getGeminiApiKey().length > 0;
}

interface GeminiModelItem {
  name?: string;
  supportedGenerationMethods?: string[];
}

interface GeminiListModelsResponse {
  models?: GeminiModelItem[];
}

function normalizeModelId(name: string): string {
  return name.replace(/^models\//, "").trim();
}

function extractVersionScore(id: string): number {
  const match = id.match(/gemini-(\d+)(?:\.(\d+))?/i);
  if (!match) return 0;
  const major = Number(match[1] ?? 0);
  const minor = Number(match[2] ?? 0);
  return major * 100 + minor;
}

export function rankDiscoveredModels(items: GeminiModelItem[]): string[] {
  const candidates = items
    .filter((item) => {
      if (!item.name) return false;
      const methods = item.supportedGenerationMethods ?? [];
      if (!methods.includes("generateContent")) return false;
      const id = normalizeModelId(item.name).toLowerCase();
      if (!id.startsWith("gemini-")) return false;
      if (DEPRECATED_MODEL_PREFIXES.some((prefix) => id.startsWith(prefix))) {
        return false;
      }
      if (EXCLUDED_MODEL_PATTERNS.some((pat) => id.includes(pat))) {
        return false;
      }
      return true;
    })
    .map((item) => normalizeModelId(item.name!));

  const unique = Array.from(new Set(candidates));
  const isExperimental = (id: string) => {
    const l = id.toLowerCase();
    return l.includes("exp") || l.includes("thinking") || l.includes("preview");
  };

  const sortByStabilityAndVersion = (list: string[]) =>
    [...list].sort((a, b) => {
      const expDiff = Number(isExperimental(a)) - Number(isExperimental(b));
      if (expDiff !== 0) return expDiff;
      const verDiff = extractVersionScore(b) - extractVersionScore(a);
      if (verDiff !== 0) return verDiff;
      return a.localeCompare(b);
    });

  const selected: string[] = [];
  const addCandidate = (id: string | undefined) => {
    if (id && !selected.includes(id) && selected.length < MAX_CANDIDATE_MODELS) {
      selected.push(id);
    }
  };

  const byLower = new Map(unique.map((id) => [id.toLowerCase(), id]));
  const flashLiteModels = sortByStabilityAndVersion(
    unique.filter((id) => {
      const l = id.toLowerCase();
      return l.includes("flash") && l.includes("lite") && !l.endsWith("-latest");
    })
  );
  const flashFullModels = sortByStabilityAndVersion(
    unique.filter((id) => {
      const l = id.toLowerCase();
      return l.includes("flash") && !l.includes("lite") && !l.endsWith("-latest");
    })
  );
  const otherModels = sortByStabilityAndVersion(
    unique.filter((id) => !id.toLowerCase().includes("flash"))
  );

  // Diversify up to 3 Flash-prioritized candidates across aliases and pinned tiers
  addCandidate(byLower.get("gemini-flash-lite-latest") ?? flashLiteModels[0]);
  addCandidate(byLower.get("gemini-flash-latest") ?? flashFullModels[0]);

  for (const id of [...flashLiteModels, ...flashFullModels, ...otherModels]) {
    addCandidate(id);
    if (selected.length >= MAX_CANDIDATE_MODELS) break;
  }

  return selected;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function discoverCandidateModels(apiKey: string): Promise<string[]> {
  if (cachedModels && Date.now() < cachedModels.expiresAt) {
    return cachedModels.models;
  }

  try {
    const res = await fetchWithTimeout(
      `${GEMINI_API_BASE}/models?pageSize=100`,
      {
        method: "GET",
        headers: {
          "x-goog-api-key": apiKey,
        },
        cache: "no-store",
      },
      DISCOVERY_TIMEOUT_MS
    );

    if (res.ok) {
      const data = (await res.json()) as GeminiListModelsResponse;
      const ranked = rankDiscoveredModels(data.models ?? []);
      if (ranked.length > 0) {
        cachedModels = {
          models: ranked,
          expiresAt: Date.now() + MODEL_CACHE_TTL_MS,
        };
        return ranked;
      }
    }
  } catch {
    // Fall back to static current model candidates if discovery fails
  }

  return FALLBACK_MODELS.slice(0, MAX_CANDIDATE_MODELS);
}

function clampAxis(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) {
    throw new Error("Invalid numeric score in model output");
  }
  return Math.max(0, Math.min(25, Math.round(n)));
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function parseEvaluationJson(
  text: string,
  modelId: string
): EvaluationResult {
  const jsonStr = extractJsonText(text);
  const parsed = JSON.parse(jsonStr) as Record<string, unknown>;

  const openingHook = clampAxis(parsed.openingHook);
  const endingLingering = clampAxis(parsed.endingLingering);
  const narrativeGap = clampAxis(parsed.narrativeGap);
  const surprise = clampAxis(parsed.surprise);
  const comment =
    typeof parsed.comment === "string" ? parsed.comment.trim() : "";

  if (!comment) {
    throw new Error("Empty comment in model output");
  }

  const total = openingHook + endingLingering + narrativeGap + surprise;

  return {
    openingHook,
    endingLingering,
    narrativeGap,
    surprise,
    total,
    comment,
    model: modelId,
  };
}

const SYSTEM_INSTRUCTION = `あなたは日本文学と短編小説に精通した辛口かつ公正な文芸編集者です。
「毎日のお題キーワード」に対し、小説の「書き出し」と「書き終わり」の2つだけを書いて中身（本文）を省く創作ゲームの採点を行います。

以下の4軸（各0〜25点の整数、合計100点満点）で厳格に採点してください。

1. openingHook（書き出しの掴み /25）
   最初の一文で読者の視線を奪い、続きを読みたくなる推進力・具体性・違和感・情景があるか。
2. endingLingering（書き終わりの余韻 /25）
   最後の一文の着地の美しさ・静けさ・衝撃、読み終えた後に心に残る余韻があるか。
3. narrativeGap（始まりと終わりの落差 /25）
   書き出しと書き終わりの2文の間に、語られていない本文（時間経過、関係の変化、事件、喪失、心情の反転など）をどれだけ豊かに想像させる距離と広がりがあるか。
4. surprise（意外性 /25）
   予想外の組み合わせ・視点の転換・常識や期待を裏切る飛躍があるか。

採点基準（厳守・インフレ禁止）:
- 安易に高得点や無難な60〜80点を出さず、0〜25のレンジを明確に使い分けること。
- 【厳格な減点ルール】日常の単純な行動報告や予定調和の往復（例：「彼は駅に行った。」「彼は家に帰った。」のような平板な組）で、物語の飛躍・葛藤・変化・余白の広がりが感じられない場合は容赦なく減点すること。その場合、特に narrativeGap と surprise は 1〜6点、openingHook と endingLingering も 2〜8点程度に厳しく抑えること。
- 2文がほぼ同じ状況・同じトーンのまま終わっている場合も narrativeGap と surprise を低く（8点以下）採点すること。
- 逆に、2文だけで背後に濃密な物語・長い時間・感情や立場の劇的な反転・鮮やかな余韻を立ち上げている作品には、惜しみなく高得点（各軸18〜25点）を与えること。
- お題のキーワード文字列そのものが本文に含まれていなくても減点しない（テーマとの響き合い・解釈の妙として評価する）。
- comment は日本語で70〜140字程度。良い点や余白の効き方、あるいは平板な場合は何が足りないかを具体的に述べること。

必ず指定のJSONスキーマのみで出力してください。`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    openingHook: {
      type: "INTEGER",
      description: "書き出しの掴み (0-25)",
    },
    endingLingering: {
      type: "INTEGER",
      description: "書き終わりの余韻 (0-25)",
    },
    narrativeGap: {
      type: "INTEGER",
      description: "始まりと終わりの落差 (0-25)",
    },
    surprise: {
      type: "INTEGER",
      description: "意外性 (0-25)",
    },
    comment: {
      type: "STRING",
      description: "日本語の短い講評 (70-140字程度)",
    },
  },
  required: [
    "openingHook",
    "endingLingering",
    "narrativeGap",
    "surprise",
    "comment",
  ],
};

interface GenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
      }>;
    };
  }>;
  error?: {
    message?: string;
    code?: number;
  };
}

export async function evaluateNovelPair(params: {
  word: string;
  opening: string;
  ending: string;
}): Promise<EvaluationResult> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("GEMINI_NOT_CONFIGURED");
  }

  const candidateModels = await discoverCandidateModels(apiKey);
  const userPrompt = [
    `お題キーワード: ${params.word}`,
    `書き出し: ${params.opening}`,
    `書き終わり: ${params.ending}`,
    "",
    "上記の作品を厳格に採点し、JSONのみで返してください。",
  ].join("\n");

  const payload = {
    systemInstruction: {
      parts: [{ text: SYSTEM_INSTRUCTION }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: userPrompt }],
      },
    ],
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 1024,
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  let lastError = "AI評価の呼び出しに失敗しました。";

  for (const modelId of candidateModels) {
    try {
      const res = await fetchWithTimeout(
        `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(payload),
          cache: "no-store",
        },
        PER_ATTEMPT_TIMEOUT_MS
      );

      if (!res.ok) {
        lastError = `モデル呼び出しエラー (status ${res.status})`;
        continue;
      }

      const data = (await res.json()) as GenerateContentResponse;
      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const text = parts
        .filter((part) => !part.thought && typeof part.text === "string")
        .map((part) => part.text ?? "")
        .join("")
        .trim();

      if (!text) {
        lastError = "モデルから空の応答が返されました。";
        continue;
      }

      return parseEvaluationJson(text, modelId);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        lastError = "AI評価がタイムアウトしました。";
      } else {
        lastError = "AI評価の処理中にエラーが発生しました。";
      }
    }
  }

  throw new Error(lastError);
}
