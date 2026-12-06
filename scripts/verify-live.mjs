#!/usr/bin/env node
import assert from "node:assert/strict";
import crypto from "node:crypto";

const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  ""
);

async function req(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, options);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

async function main() {
  console.log(`Target server: ${BASE_URL}`);

  // 1. JST topic check
  const topicRes = await req("/api/topic");
  assert.equal(topicRes.status, 200, "GET /api/topic should return 200");
  assert.equal(topicRes.json.topic.totalWords, 96);
  console.log(
    `[OK] Daily JST topic: ${topicRes.json.topic.dateKey} -> ${topicRes.json.topic.word} (#${topicRes.json.topic.wordIndex + 1}/96)`
  );

  // 2. Server-side 201+ char rejection
  const overEval = await req("/api/evaluate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      opening: "あ".repeat(101),
      ending: "い".repeat(100),
    }),
  });
  assert.equal(overEval.status, 400, "201 chars must be rejected on /api/evaluate");
  console.log("[OK] Server rejected 201-char input on /api/evaluate (HTTP 400)");

  const overPost = await req("/api/posts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      opening: "あ".repeat(150),
      ending: "い".repeat(51),
      deviceId: `dev_verify_${crypto.randomBytes(6).toString("hex")}`,
      evaluation: {
        openingHook: 15,
        endingLingering: 15,
        narrativeGap: 15,
        surprise: 15,
        total: 60,
        comment: "test",
      },
    }),
  });
  assert.equal(overPost.status, 400, "201 chars must be rejected on /api/posts");
  console.log("[OK] Server rejected 201-char input on /api/posts (HTTP 400)");

  // 3. Gemini deduction test (flat pair vs dramatic gap pair)
  let richEvaluation = null;
  if (topicRes.json.status.geminiReady) {
    const flatRes = await req("/api/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        opening: "彼は駅に行った。",
        ending: "彼は家に帰った。",
      }),
    });
    assert.equal(flatRes.status, 200, "Flat pair evaluation should succeed");

    const richRes = await req("/api/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        opening:
          "「この傘は絶対に開くな」と父が遺言に書いた意味を、梅雨の最終日にようやく知った。",
        ending:
          "晴れ渡ったホームで、私はまだ濡れているビニール傘を、これから生まれてくる娘の名で遺失物係に預けた。",
      }),
    });
    assert.equal(richRes.status, 200, "Rich pair evaluation should succeed");

    const flat = flatRes.json.evaluation;
    const rich = richRes.json.evaluation;
    richEvaluation = rich;

    console.log("[INFO] Flat pair scores:", {
      total: flat.total,
      openingHook: flat.openingHook,
      endingLingering: flat.endingLingering,
      narrativeGap: flat.narrativeGap,
      surprise: flat.surprise,
    });
    console.log("[INFO] Rich pair scores:", {
      total: rich.total,
      openingHook: rich.openingHook,
      endingLingering: rich.endingLingering,
      narrativeGap: rich.narrativeGap,
      surprise: rich.surprise,
    });

    assert.ok(
      rich.total - flat.total >= 20,
      `Expected clear total gap (>=20), got rich=${rich.total}, flat=${flat.total}`
    );
    assert.ok(
      flat.narrativeGap < rich.narrativeGap,
      "Flat pair must score lower on narrativeGap"
    );
    assert.ok(
      flat.surprise < rich.surprise,
      "Flat pair must score lower on surprise"
    );
    console.log("[OK] Gemini deduction test passed with clear score gap");
  } else {
    console.log("[SKIP] GEMINI_API_KEY not configured (standby mode)");
  }

  // 4. Post -> Board -> Vote (no self-vote, no double-vote)
  if (topicRes.json.status.dbReady) {
    const authorId = `dev_author_${crypto.randomBytes(6).toString("hex")}`;
    const voterId = `dev_voter_${crypto.randomBytes(6).toString("hex")}`;
    const evalPayload = richEvaluation ?? {
      openingHook: 21,
      endingLingering: 22,
      narrativeGap: 23,
      surprise: 20,
      total: 86,
      comment: "検証用の評価コメントです。",
    };

    const createRes = await req("/api/posts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-device-id": authorId,
      },
      body: JSON.stringify({
        opening:
          "「この傘は絶対に開くな」と父が遺言に書いた意味を、梅雨の最終日にようやく知った。",
        ending:
          "晴れ渡ったホームで、私はまだ濡れているビニール傘を、これから生まれてくる娘の名で遺失物係に預けた。",
        deviceId: authorId,
        evaluation: evalPayload,
      }),
    });
    assert.equal(createRes.status, 201, "POST /api/posts should return 201");
    const postId = createRes.json.post.id;
    console.log(`[OK] Created post: ${postId}`);

    const listRes = await req("/api/posts?scope=today&sort=latest", {
      headers: { "x-device-id": authorId },
    });
    assert.equal(listRes.status, 200);
    const listed = listRes.json.posts.find((p) => p.id === postId);
    assert.ok(listed, "Created post should appear on board");
    assert.equal(listed.isMine, true);
    assert.equal(listed.votesCount, 0);

    // Self-vote must be rejected (403)
    const selfVote = await req(`/api/posts/${encodeURIComponent(postId)}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-device-id": authorId },
      body: JSON.stringify({ deviceId: authorId }),
    });
    assert.equal(selfVote.status, 403, "Self-vote must return 403");
    console.log("[OK] Self-vote rejected (HTTP 403)");

    // First vote by another device must succeed (200)
    const firstVote = await req(
      `/api/posts/${encodeURIComponent(postId)}/vote`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-device-id": voterId },
        body: JSON.stringify({ deviceId: voterId }),
      }
    );
    assert.equal(firstVote.status, 200, "Other device vote should return 200");
    assert.equal(firstVote.json.votesCount, 1);
    console.log("[OK] Other device vote succeeded (votesCount = 1)");

    // Double vote by same device must be rejected (409)
    const dupVote = await req(`/api/posts/${encodeURIComponent(postId)}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-device-id": voterId },
      body: JSON.stringify({ deviceId: voterId }),
    });
    assert.equal(dupVote.status, 409, "Duplicate vote must return 409");
    console.log("[OK] Duplicate vote rejected (HTTP 409)");

    // Verify board reflects updated vote count & hasVoted
    const afterList = await req("/api/posts?scope=today&sort=latest", {
      headers: { "x-device-id": voterId },
    });
    const afterPost = afterList.json.posts.find((p) => p.id === postId);
    assert.equal(afterPost.votesCount, 1);
    assert.equal(afterPost.hasVoted, true);
    assert.equal(afterPost.isMine, false);
    console.log("[OK] Board reflects updated vote count and hasVoted=true");
  } else {
    console.log("[SKIP] DATABASE_URL not configured (standby mode)");
  }

  console.log("LIVE VERIFICATION COMPLETED.");
}

main().catch((err) => {
  console.error("VERIFICATION FAILED:", err);
  process.exit(1);
});
