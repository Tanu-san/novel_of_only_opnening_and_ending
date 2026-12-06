import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import crypto from "node:crypto";
import type { EvaluationResult, PostItem, SortMode } from "./types";

let schemaPromise: Promise<void> | null = null;

export function getDatabaseUrl(): string {
  return (process.env.DATABASE_URL ?? "").trim();
}

export function isDatabaseConfigured(): boolean {
  return getDatabaseUrl().length > 0;
}

function getSqlClient(): NeonQueryFunction<false, false> {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error("DB_NOT_CONFIGURED");
  }
  return neon(url);
}

export async function ensureSchema(): Promise<void> {
  if (!schemaPromise) {
    const sql = getSqlClient();
    schemaPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS posts (
          id TEXT PRIMARY KEY,
          topic_date TEXT NOT NULL,
          topic_word TEXT NOT NULL,
          opening TEXT NOT NULL,
          ending TEXT NOT NULL,
          author_device_id TEXT NOT NULL,
          score_opening INTEGER NOT NULL,
          score_ending INTEGER NOT NULL,
          score_gap INTEGER NOT NULL,
          score_surprise INTEGER NOT NULL,
          score_total INTEGER NOT NULL,
          ai_comment TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS votes (
          post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
          voter_device_id TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (post_id, voter_device_id)
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_posts_topic_date_created
        ON posts (topic_date, created_at DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_votes_post_id
        ON votes (post_id)
      `;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}

interface RawPostRow {
  id: string;
  topic_date: string;
  topic_word: string;
  opening: string;
  ending: string;
  author_device_id: string;
  score_opening: number;
  score_ending: number;
  score_gap: number;
  score_surprise: number;
  score_total: number;
  ai_comment: string;
  votes_count: number;
  has_voted: boolean;
  created_at: string | Date;
}

function mapRowToPostItem(row: RawPostRow, deviceId: string | null): PostItem {
  return {
    id: row.id,
    topicDate: row.topic_date,
    topicWord: row.topic_word,
    opening: row.opening,
    ending: row.ending,
    scoreOpening: Number(row.score_opening),
    scoreEnding: Number(row.score_ending),
    scoreGap: Number(row.score_gap),
    scoreSurprise: Number(row.score_surprise),
    scoreTotal: Number(row.score_total),
    aiComment: row.ai_comment,
    votesCount: Number(row.votes_count ?? 0),
    hasVoted: Boolean(row.has_voted),
    isMine: Boolean(deviceId && row.author_device_id === deviceId),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
  };
}

export type { SortMode };

export async function listPosts(params: {
  topicDate?: string | null;
  deviceId: string | null;
  sort?: SortMode;
  limit?: number;
}): Promise<PostItem[]> {
  await ensureSchema();
  const sql = getSqlClient();
  const viewerId = params.deviceId ?? "";
  const limit = Math.max(1, Math.min(100, params.limit ?? 60));
  const sort = params.sort ?? "latest";

  let rows: RawPostRow[];

  if (params.topicDate) {
    if (sort === "votes") {
      rows = (await sql`
        SELECT
          p.id,
          p.topic_date,
          p.topic_word,
          p.opening,
          p.ending,
          p.author_device_id,
          p.score_opening,
          p.score_ending,
          p.score_gap,
          p.score_surprise,
          p.score_total,
          p.ai_comment,
          p.created_at,
          COALESCE(v.cnt, 0)::int AS votes_count,
          EXISTS (
            SELECT 1 FROM votes mv
            WHERE mv.post_id = p.id AND mv.voter_device_id = ${viewerId}
          ) AS has_voted
        FROM posts p
        LEFT JOIN (
          SELECT post_id, COUNT(*)::int AS cnt
          FROM votes
          GROUP BY post_id
        ) v ON v.post_id = p.id
        WHERE p.topic_date = ${params.topicDate}
        ORDER BY COALESCE(v.cnt, 0) DESC, p.score_total DESC, p.created_at DESC
        LIMIT ${limit}
      `) as RawPostRow[];
    } else if (sort === "score") {
      rows = (await sql`
        SELECT
          p.id,
          p.topic_date,
          p.topic_word,
          p.opening,
          p.ending,
          p.author_device_id,
          p.score_opening,
          p.score_ending,
          p.score_gap,
          p.score_surprise,
          p.score_total,
          p.ai_comment,
          p.created_at,
          COALESCE(v.cnt, 0)::int AS votes_count,
          EXISTS (
            SELECT 1 FROM votes mv
            WHERE mv.post_id = p.id AND mv.voter_device_id = ${viewerId}
          ) AS has_voted
        FROM posts p
        LEFT JOIN (
          SELECT post_id, COUNT(*)::int AS cnt
          FROM votes
          GROUP BY post_id
        ) v ON v.post_id = p.id
        WHERE p.topic_date = ${params.topicDate}
        ORDER BY p.score_total DESC, COALESCE(v.cnt, 0) DESC, p.created_at DESC
        LIMIT ${limit}
      `) as RawPostRow[];
    } else {
      rows = (await sql`
        SELECT
          p.id,
          p.topic_date,
          p.topic_word,
          p.opening,
          p.ending,
          p.author_device_id,
          p.score_opening,
          p.score_ending,
          p.score_gap,
          p.score_surprise,
          p.score_total,
          p.ai_comment,
          p.created_at,
          COALESCE(v.cnt, 0)::int AS votes_count,
          EXISTS (
            SELECT 1 FROM votes mv
            WHERE mv.post_id = p.id AND mv.voter_device_id = ${viewerId}
          ) AS has_voted
        FROM posts p
        LEFT JOIN (
          SELECT post_id, COUNT(*)::int AS cnt
          FROM votes
          GROUP BY post_id
        ) v ON v.post_id = p.id
        WHERE p.topic_date = ${params.topicDate}
        ORDER BY p.created_at DESC
        LIMIT ${limit}
      `) as RawPostRow[];
    }
  } else {
    if (sort === "votes") {
      rows = (await sql`
        SELECT
          p.id,
          p.topic_date,
          p.topic_word,
          p.opening,
          p.ending,
          p.author_device_id,
          p.score_opening,
          p.score_ending,
          p.score_gap,
          p.score_surprise,
          p.score_total,
          p.ai_comment,
          p.created_at,
          COALESCE(v.cnt, 0)::int AS votes_count,
          EXISTS (
            SELECT 1 FROM votes mv
            WHERE mv.post_id = p.id AND mv.voter_device_id = ${viewerId}
          ) AS has_voted
        FROM posts p
        LEFT JOIN (
          SELECT post_id, COUNT(*)::int AS cnt
          FROM votes
          GROUP BY post_id
        ) v ON v.post_id = p.id
        ORDER BY COALESCE(v.cnt, 0) DESC, p.score_total DESC, p.created_at DESC
        LIMIT ${limit}
      `) as RawPostRow[];
    } else if (sort === "score") {
      rows = (await sql`
        SELECT
          p.id,
          p.topic_date,
          p.topic_word,
          p.opening,
          p.ending,
          p.author_device_id,
          p.score_opening,
          p.score_ending,
          p.score_gap,
          p.score_surprise,
          p.score_total,
          p.ai_comment,
          p.created_at,
          COALESCE(v.cnt, 0)::int AS votes_count,
          EXISTS (
            SELECT 1 FROM votes mv
            WHERE mv.post_id = p.id AND mv.voter_device_id = ${viewerId}
          ) AS has_voted
        FROM posts p
        LEFT JOIN (
          SELECT post_id, COUNT(*)::int AS cnt
          FROM votes
          GROUP BY post_id
        ) v ON v.post_id = p.id
        ORDER BY p.score_total DESC, COALESCE(v.cnt, 0) DESC, p.created_at DESC
        LIMIT ${limit}
      `) as RawPostRow[];
    } else {
      rows = (await sql`
        SELECT
          p.id,
          p.topic_date,
          p.topic_word,
          p.opening,
          p.ending,
          p.author_device_id,
          p.score_opening,
          p.score_ending,
          p.score_gap,
          p.score_surprise,
          p.score_total,
          p.ai_comment,
          p.created_at,
          COALESCE(v.cnt, 0)::int AS votes_count,
          EXISTS (
            SELECT 1 FROM votes mv
            WHERE mv.post_id = p.id AND mv.voter_device_id = ${viewerId}
          ) AS has_voted
        FROM posts p
        LEFT JOIN (
          SELECT post_id, COUNT(*)::int AS cnt
          FROM votes
          GROUP BY post_id
        ) v ON v.post_id = p.id
        ORDER BY p.created_at DESC
        LIMIT ${limit}
      `) as RawPostRow[];
    }
  }

  return rows.map((row) => mapRowToPostItem(row, params.deviceId));
}

export async function createPost(params: {
  topicDate: string;
  topicWord: string;
  opening: string;
  ending: string;
  authorDeviceId: string;
  evaluation: EvaluationResult;
}): Promise<PostItem> {
  await ensureSchema();
  const sql = getSqlClient();
  const id = crypto.randomUUID();

  const rows = (await sql`
    INSERT INTO posts (
      id,
      topic_date,
      topic_word,
      opening,
      ending,
      author_device_id,
      score_opening,
      score_ending,
      score_gap,
      score_surprise,
      score_total,
      ai_comment
    ) VALUES (
      ${id},
      ${params.topicDate},
      ${params.topicWord},
      ${params.opening},
      ${params.ending},
      ${params.authorDeviceId},
      ${params.evaluation.openingHook},
      ${params.evaluation.endingLingering},
      ${params.evaluation.narrativeGap},
      ${params.evaluation.surprise},
      ${params.evaluation.total},
      ${params.evaluation.comment}
    )
    RETURNING
      id,
      topic_date,
      topic_word,
      opening,
      ending,
      author_device_id,
      score_opening,
      score_ending,
      score_gap,
      score_surprise,
      score_total,
      ai_comment,
      created_at
  `) as Array<Omit<RawPostRow, "votes_count" | "has_voted">>;

  const row = rows[0];
  return mapRowToPostItem(
    {
      ...row,
      votes_count: 0,
      has_voted: false,
    },
    params.authorDeviceId
  );
}

export type VoteResult =
  | { ok: true; votesCount: number }
  | { ok: false; code: "NOT_FOUND" | "SELF_VOTE" | "ALREADY_VOTED" };

export async function votePost(params: {
  postId: string;
  voterDeviceId: string;
}): Promise<VoteResult> {
  await ensureSchema();
  const sql = getSqlClient();

  const existing = (await sql`
    SELECT author_device_id
    FROM posts
    WHERE id = ${params.postId}
    LIMIT 1
  `) as Array<{ author_device_id: string }>;

  if (existing.length === 0) {
    return { ok: false, code: "NOT_FOUND" };
  }

  if (existing[0].author_device_id === params.voterDeviceId) {
    return { ok: false, code: "SELF_VOTE" };
  }

  const inserted = (await sql`
    INSERT INTO votes (post_id, voter_device_id)
    VALUES (${params.postId}, ${params.voterDeviceId})
    ON CONFLICT (post_id, voter_device_id) DO NOTHING
    RETURNING post_id
  `) as Array<{ post_id: string }>;

  if (inserted.length === 0) {
    return { ok: false, code: "ALREADY_VOTED" };
  }

  const counted = (await sql`
    SELECT COUNT(*)::int AS cnt
    FROM votes
    WHERE post_id = ${params.postId}
  `) as Array<{ cnt: number }>;

  return {
    ok: true,
    votesCount: Number(counted[0]?.cnt ?? 1),
  };
}
