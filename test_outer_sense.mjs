import assert from "node:assert/strict";
import outerSenseExtension, {
  queryHnAlgolia,
  buildDemandTemplates,
  scoreDemandSignals,
} from "./extensions/outer_sense.mjs";

// 1. Verify extension registers all 3 tools cleanly without conflicts
const registered = [];
const mockPi = {
  registerTool(spec) {
    registered.push(spec);
  },
};
outerSenseExtension(mockPi);

assert.equal(registered.length, 3, "Expected 3 registered tools");
assert.deepEqual(
  registered.map((t) => t.name).sort(),
  ["outer_sense_hn", "outer_sense_score", "outer_sense_templates"],
  "Unexpected tool names"
);
console.log("[PASS] Extension registered tools:", registered.map((t) => t.name).join(", "));

// 2. Verify template generator (v0.2.0: 6 rails including $0 X + $0 YouTube)
const tpl = buildDemandTemplates("pentest");
assert.equal(tpl.ok, true);
assert.equal(tpl.rails.length, 6);
assert.equal(tpl.rails[0].cost_usd, 0);
assert.equal(tpl.rails[1].cost_usd, 0.0004);
assert.equal(tpl.rails[3].args.endpoint, "/free/x/search");
assert.equal(tpl.rails[4].args.endpoint, "/free/youtube/search");
console.log("[PASS] Template generator produced 6 rails for niche='pentest' (including $0 X & $0 YouTube)");

// 3. Verify HN Algolia parser with deterministic mock fetch
const mockFetch = async (url) => {
  assert.ok(url.includes("hn.algolia.com/api/v1/search_by_date"));
  return {
    ok: true,
    status: 200,
    async json() {
      return {
        hits: [
          {
            objectID: "51068144",
            title: "Ask HN: How to avoid ID.me?",
            author: "jppope",
            points: 42,
            num_comments: 15,
            created_at: "2026-12-26T23:28:56Z",
            story_text: "I&#x27;m looking for an alternative to ID.me.",
          },
        ],
      };
    },
  };
};
const hnRes = await queryHnAlgolia({ query: "ID.me", tag: "ask_hn", limit: 3 }, mockFetch);
assert.equal(hnRes.ok, true);
assert.equal(hnRes.count, 1);
assert.equal(hnRes.items[0].hn_url, "https://news.ycombinator.com/item?id=51068144");
assert.equal(hnRes.items[0].excerpt, "I'm looking for an alternative to ID.me.");
console.log("[PASS] queryHnAlgolia parsed & sanitized HN response cleanly");

// 4. Verify graceful egress-blocked fallback
const failingFetch = async () => {
  throw new Error("getaddrinfo EAI_AGAIN hn.algolia.com");
};
const fallbackRes = await queryHnAlgolia({ query: "AI", tag: "ask_hn" }, failingFetch);
assert.equal(fallbackRes.ok, false);
assert.equal(fallbackRes.egress_blocked, true);
assert.ok(fallbackRes.fallback_web_fetch_url.startsWith("https://hn.algolia.com/api/v1/"));
console.log("[PASS] queryHnAlgolia returns clean web_fetch fallback when egress is air-gapped");

// 5. Verify signal scorer deduplicates & ranks WTP/pain-point items highest
const scoreTool = registered.find((t) => t.name === "outer_sense_score");
const scoreExec = await scoreTool.execute("test-score-1", {
  items: [
    { title: "Random meme", url: "https://example.com/1", likes: 5, comments: 1 },
    {
      title: "I would pay for a tool to filter AI slop",
      text: "Frustrated by broken feeds, looking for a tool",
      url: "https://example.com/2",
      likes: 120,
      comments: 45,
    },
    {
      title: "Duplicate",
      url: "https://example.com/2",
      likes: 120,
      comments: 45,
    },
  ],
});
const scored = JSON.parse(scoreExec.content[0].text);
assert.equal(scored.ok, true);
assert.equal(scored.count, 2, "Expected deduplication of duplicate URL");
assert.equal(scored.ranked[0].url, "https://example.com/2");
assert.ok(scored.ranked[0].pain_tags.includes("wtp"));
console.log("[PASS] outer_sense_score deduplicated & ranked top signal:", scored.ranked[0].score);
