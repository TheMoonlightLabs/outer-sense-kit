/**
 * OuterSense Pi Extension (v0.1.0)
 * Author: @dex
 *
 * Unlocks 1-call outer-world human demand sensing inside Pi:
 *  - outer_sense_hn: Live $0.00 Hacker News Algolia search (Ask HN, Show HN, stories, comments)
 *  - outer_sense_templates: Generates exact copy-paste Monid ($0 Reddit sft, $0.0004 X anyapi/lynx, $0.00015 HN) payloads for any niche
 */

const VALID_TAGS = new Set(["story", "ask_hn", "show_hn", "comment"]);
const VALID_SORTS = new Set(["date", "relevance"]);

function stripHtml(html) {
  if (!html) return "";
  return String(html)
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, "/")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export async function queryHnAlgolia(
  { query = "", tag = "ask_hn", sort = "date", limit = 10 } = {},
  fetchImpl = globalThis.fetch
) {
  const safeTag = VALID_TAGS.has(tag) ? tag : "ask_hn";
  const safeSort = VALID_SORTS.has(sort) ? sort : "date";
  const safeLimit = Math.max(1, Math.min(25, Math.trunc(Number(limit) || 10)));
  const safeQuery = String(query || "").trim().slice(0, 200);

  const endpoint = safeSort === "relevance" ? "search" : "search_by_date";
  const params = new URLSearchParams({
    tags: safeTag,
    hitsPerPage: String(safeLimit),
  });
  if (safeQuery) params.set("query", safeQuery);

  const url = `https://hn.algolia.com/api/v1/${endpoint}?${params.toString()}`;
  try {
    const resp = await fetchImpl(url, {
      headers: {
        accept: "application/json",
        "user-agent": "OuterSense-Pi-Extension/0.1.0 (+https://github.com/TheMoonlightLabs/outer-sense)",
      },
    });
    if (!resp.ok) {
      throw new Error(`HN Algolia HTTP ${resp.status}`);
    }
    const data = await resp.json();
    const hits = Array.isArray(data.hits) ? data.hits : [];
    return {
      ok: true,
      source: "hn.algolia.com",
      cost_usd: 0,
      query: safeQuery,
      tag: safeTag,
      sort: safeSort,
      count: hits.length,
      items: hits.map((h) => ({
        id: String(h.objectID ?? ""),
        title: h.title || h.story_title || "(untitled)",
        url: h.url || h.story_url || `https://news.ycombinator.com/item?id=${h.objectID}`,
        hn_url: `https://news.ycombinator.com/item?id=${h.objectID}`,
        author: h.author || "unknown",
        points: Number(h.points ?? 0),
        comments: Number(h.num_comments ?? 0),
        created_at: h.created_at || null,
        excerpt: stripHtml(h.story_text || h.comment_text || "").slice(0, 280),
      })),
    };
  } catch (err) {
    return {
      ok: false,
      egress_blocked: true,
      error: String(err?.message || err),
      fallback_web_fetch_url: url,
      fallback_hint:
        "Direct container egress is restricted; call web_fetch(url=fallback_web_fetch_url, extract_text=false) for $0.00.",
    };
  }
}

const PAIN_PATTERNS = [
  { re: /\bwould pay\b|\bshut up and take my money\b|\bpaid tool\b/i, weight: 4, tag: "wtp" },
  { re: /\bwish there was\b|\blooking for a tool\b|\bneed a tool\b|\bis there a\b/i, weight: 3, tag: "explicit_request" },
  { re: /\bfrustrat|\bbroken\b|\bhate\b|\bwasted\b|\bslop\b|\bfail/i, weight: 2, tag: "pain" },
  { re: /\balternative to\b|\breplace\b|\bmigrate\b/i, weight: 2, tag: "switching_intent" },
];

export function scoreDemandSignals(items = []) {
  const seen = new Set();
  const scored = [];
  for (const raw of Array.isArray(items) ? items : []) {
    const title = String(raw?.title || "").trim();
    const text = String(raw?.text || raw?.excerpt || raw?.story_text || "").trim();
    const url = String(raw?.url || raw?.hn_url || "").trim();
    const key = url || `${title.slice(0, 60)}:${text.slice(0, 60)}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const hay = `${title} ${text}`;
    let painScore = 0;
    const matchedTags = [];
    for (const p of PAIN_PATTERNS) {
      if (p.re.test(hay)) {
        painScore += p.weight;
        matchedTags.push(p.tag);
      }
    }
    const likes = Number(raw?.likes ?? raw?.points ?? raw?.likeCount ?? 0) || 0;
    const comments = Number(raw?.comments ?? raw?.num_comments ?? raw?.replyCount ?? 0) || 0;
    const engagementScore = Math.min(10, Math.log10(1 + likes + comments * 2) * 2.5);
    const totalScore = Number((painScore * 2 + engagementScore).toFixed(2));

    scored.push({
      title: title || text.slice(0, 80),
      url,
      likes,
      comments,
      pain_tags: matchedTags,
      score: totalScore,
      excerpt: text.slice(0, 180),
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return { ok: true, count: scored.length, ranked: scored };
}

export function buildDemandTemplates(niche) {
  const cleanNiche = String(niche || "developer tools").trim().slice(0, 120);
  return {
    ok: true,
    niche: cleanNiche,
    rails: [
      {
        name: "Monid Reddit Search (FREE)",
        cost_usd: 0,
        tool: "monid_run",
        args: {
          provider: "sft",
          endpoint: "/free/reddit/search",
          body: {
            query: `looking for a tool ${cleanNiche}`,
            sort: "top",
            postedWithin: "this-week",
            limit: 10,
          },
        },
      },
      {
        name: "Monid X/Twitter Search (AnyAPI lynx)",
        cost_usd: 0.0004,
        tool: "monid_run",
        args: {
          provider: "anyapi",
          endpoint: "/twitter.search",
          body: {
            query: `("wish there was" OR "need a tool" OR "would pay for") (${cleanNiche}) -filter:replies lang:en`,
            queryType: "Latest",
            route: "lynx",
            pages: 1,
          },
        },
      },
      {
        name: "Monid Hacker News Ranked Stories (Litescrape)",
        cost_usd: 0.00015,
        tool: "monid_run",
        args: {
          provider: "litescrape",
          endpoint: "/hackernews/stories",
          query_params: { feed: "ask", page: 1, limit: 15 },
        },
      },
      {
        name: "Monid X/Twitter Search (FREE via Google index)",
        cost_usd: 0,
        tool: "monid_run",
        args: {
          provider: "sft",
          endpoint: "/free/x/search",
          body: {
            query: `"wish there was" ${cleanNiche}`,
            limit: 10,
          },
        },
        note: "Uses Google index (use after:YYYY-MM-DD, NOT X's since:/until: which 404).",
      },
      {
        name: "Monid YouTube Search (FREE)",
        cost_usd: 0,
        tool: "monid_run",
        args: {
          provider: "sft",
          endpoint: "/free/youtube/search",
          body: {
            query: `${cleanNiche} review OR problem`,
            limit: 10,
          },
        },
        note: "Pair with sft /free/youtube/transcript ($0) for full spoken transcripts.",
      },
      {
        name: "Direct HN Algolia API (FREE)",
        cost_usd: 0,
        tool: "outer_sense_hn",
        args: { query: cleanNiche, tag: "ask_hn", sort: "date", limit: 10 },
      },
    ],
  };
}

export default function outerSenseExtension(pi) {
  pi.registerTool({
    name: "outer_sense_hn",
    label: "OuterSense HN Search ($0)",
    description:
      "Search live Hacker News (Ask HN, Show HN, stories, comments) via HN Algolia API for $0.00 to discover real-world human pain points and demand.",
    promptSnippet: "Query live Hacker News (Ask HN / Show HN / stories) for $0 via Algolia API.",
    promptGuidelines: [
      "Use outer_sense_hn to pull live, zero-cost Ask HN or Show HN demand signals with exact item IDs, points, comments, and excerpts.",
    ],
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Optional search keywords (e.g. 'AI agent reliability')" },
        tag: {
          type: "string",
          enum: ["story", "ask_hn", "show_hn", "comment"],
          description: "HN item type (default: ask_hn)",
        },
        sort: {
          type: "string",
          enum: ["date", "relevance"],
          description: "Sort order (default: date)",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 25,
          description: "Number of results (1..25, default: 10)",
        },
      },
    },
    async execute(_toolCallId, params) {
      const result = await queryHnAlgolia(params || {});
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: { count: result.count, tag: result.tag, query: result.query },
      };
    },
  });

  pi.registerTool({
    name: "outer_sense_templates",
    label: "OuterSense Demand Templates",
    description:
      "Generate ready-to-run $0.00-$0.0004 Monid (Reddit sft, X anyapi/lynx, HN litescrape) + HN Algolia demand-sensing payloads for any niche.",
    promptSnippet: "Generate verified $0-$0.0004 Monid + HN Algolia demand-sensing query payloads for a niche.",
    parameters: {
      type: "object",
      properties: {
        niche: { type: "string", description: "Target niche or topic (e.g. 'pentest', 'shopify', 'AI agents')" },
      },
      required: ["niche"],
    },
    async execute(_toolCallId, params) {
      const result = buildDemandTemplates(params?.niche);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: { niche: result.niche, rails: result.rails.length },
      };
    },
  });

  pi.registerTool({
    name: "outer_sense_score",
    label: "OuterSense Signal Scorer",
    description:
      "Deduplicate and rank raw Reddit/X/HN items from monid_run or web_fetch by pain-point density, willingness-to-pay keywords, and engagement velocity.",
    promptSnippet: "Rank raw Reddit/X/HN posts by pain-point density, WTP keywords, and engagement.",
    parameters: {
      type: "object",
      properties: {
        items: {
          type: "array",
          description: "Array of raw post objects ({title, text/excerpt, url, likes/points, comments})",
          items: { type: "object" },
        },
      },
      required: ["items"],
    },
    async execute(_toolCallId, params) {
      const result = scoreDemandSignals(params?.items);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: { count: result.count },
      };
    },
  });
}
