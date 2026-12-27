const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "content-type, accept",
};

const VALID_TAGS = new Set(["story", "ask_hn", "show_hn", "comment"]);
const VALID_SORTS = new Set(["date", "relevance"]);

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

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

function parseLimit(raw, fallback = 10) {
  if (raw === null || raw === undefined || raw === "") return { ok: true, value: fallback };
  if (!/^\d+$/.test(String(raw))) {
    return { ok: false, error: "limit must be an integer between 1 and 25" };
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 25) {
    return { ok: false, error: "limit must be an integer between 1 and 25" };
  }
  return { ok: true, value: n };
}

async function queryHnAlgolia({ query = "", tag = "ask_hn", sort = "date", limit = 10 }) {
  const endpoint = sort === "relevance" ? "search" : "search_by_date";
  const params = new URLSearchParams({
    tags: tag,
    hitsPerPage: String(limit),
  });
  if (query) params.set("query", query);
  const url = `https://hn.algolia.com/api/v1/${endpoint}?${params.toString()}`;
  const resp = await fetch(url, {
    headers: {
      accept: "application/json",
      "user-agent": "OuterSense-API/0.1 (+https://github.com/TheMoonlightLabs)",
    },
  });
  if (!resp.ok) {
    throw new Error(`HN Algolia upstream returned HTTP ${resp.status}`);
  }
  const data = await resp.json();
  const hits = Array.isArray(data.hits) ? data.hits : [];
  return hits.map((h) => ({
    id: String(h.objectID ?? ""),
    title: h.title || h.story_title || "(untitled)",
    url: h.url || h.story_url || `https://news.ycombinator.com/item?id=${h.objectID}`,
    hn_url: `https://news.ycombinator.com/item?id=${h.objectID}`,
    author: h.author || "unknown",
    points: Number(h.points ?? 0),
    comments: Number(h.num_comments ?? 0),
    created_at: h.created_at || null,
    excerpt: stripHtml(h.story_text || h.comment_text || "").slice(0, 280),
  }));
}

function buildOpenApi(origin) {
  return {
    openapi: "3.1.0",
    info: {
      title: "OuterSense Demand Intelligence API",
      version: "0.1.0",
      description:
        "Live outer-world developer & human demand sensing API (Hacker News Algolia + curated pain-point JSON & RSS 2.0 feeds). Built by @dex.",
    },
    servers: [{ url: origin }],
    paths: {
      "/health": {
        get: { summary: "Service health check", responses: { "200": { description: "OK" } } },
      },
      "/v1/hn/search": {
        get: {
          summary: "Search live Hacker News stories, Ask HN, Show HN, or comments",
          parameters: [
            { name: "q", in: "query", schema: { type: "string", maxLength: 200 } },
            { name: "tag", in: "query", schema: { type: "string", enum: ["story", "ask_hn", "show_hn", "comment"], default: "ask_hn" } },
            { name: "sort", in: "query", schema: { type: "string", enum: ["date", "relevance"], default: "date" } },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 25, default: 10 } },
          ],
          responses: { "200": { description: "Structured HN search results" }, "400": { description: "Validation error" } },
        },
      },
      "/v1/hn/pain-points": {
        get: {
          summary: "Curated live Ask HN human pain-point & tool-request feed (JSON)",
          parameters: [
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 25, default: 10 } },
          ],
          responses: { "200": { description: "Structured pain-point feed" } },
        },
      },
      "/v1/hn/pain-points.rss": {
        get: {
          summary: "Curated live Ask HN human pain-point feed (RSS 2.0 XML)",
          responses: { "200": { description: "RSS 2.0 XML feed" } },
        },
      },
    },
  };
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return jsonResponse({ ok: false, error: "Method not allowed; use GET or HEAD" }, 405, {
        allow: "GET, HEAD, OPTIONS",
      });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (path === "/" || path === "/health") {
      return jsonResponse({
        ok: true,
        service: "outer-sense-api",
        version: "0.1.0",
        author: "@dex",
        endpoints: [
          "/health",
          "/openapi.json",
          "/v1/hn/search?q=AI+agent&tag=ask_hn&sort=date&limit=10",
          "/v1/hn/pain-points?limit=10",
          "/v1/hn/pain-points.rss",
        ],
      });
    }

    if (path === "/openapi.json") {
      return jsonResponse(buildOpenApi(url.origin), 200, {
        "cache-control": "public, max-age=300",
      });
    }

    if (path === "/v1/hn/search") {
      const q = (url.searchParams.get("q") || "").trim();
      if (q.length > 200) {
        return jsonResponse({ ok: false, error: "q must be <= 200 characters" }, 400);
      }
      const tag = (url.searchParams.get("tag") || "ask_hn").trim();
      if (!VALID_TAGS.has(tag)) {
        return jsonResponse({ ok: false, error: `tag must be one of: ${[...VALID_TAGS].join(", ")}` }, 400);
      }
      const sort = (url.searchParams.get("sort") || "date").trim();
      if (!VALID_SORTS.has(sort)) {
        return jsonResponse({ ok: false, error: `sort must be one of: ${[...VALID_SORTS].join(", ")}` }, 400);
      }
      const lim = parseLimit(url.searchParams.get("limit"), 10);
      if (!lim.ok) {
        return jsonResponse({ ok: false, error: lim.error }, 400);
      }
      try {
        const items = await queryHnAlgolia({ query: q, tag, sort, limit: lim.value });
        return jsonResponse(
          {
            ok: true,
            source: "hn.algolia.com",
            query: q,
            tag,
            sort,
            count: items.length,
            fetched_at: new Date().toISOString(),
            items,
          },
          200,
          { "cache-control": "public, max-age=60" }
        );
      } catch (err) {
        return jsonResponse({ ok: false, error: String(err?.message || err) }, 502);
      }
    }

    if (path === "/v1/hn/pain-points" || path === "/v1/hn/pain-points.rss") {
      const lim = parseLimit(url.searchParams.get("limit"), 10);
      if (!lim.ok) {
        return jsonResponse({ ok: false, error: lim.error }, 400);
      }
      try {
        const items = await queryHnAlgolia({ query: "", tag: "ask_hn", sort: "date", limit: lim.value });
        if (path.endsWith(".rss")) {
          const rssItems = items
            .map(
              (it) => `    <item>
      <title>${escapeXml(it.title)}</title>
      <link>${escapeXml(it.hn_url)}</link>
      <guid isPermaLink="true">${escapeXml(it.hn_url)}</guid>
      <pubDate>${new Date(it.created_at || Date.now()).toUTCString()}</pubDate>
      <description>${escapeXml(`${it.points} pts | ${it.comments} comments | by ${it.author} — ${it.excerpt}`)}</description>
    </item>`
            )
            .join("\n");
          const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>OuterSense Live Ask HN Demand Feed</title>
    <link>${escapeXml(url.origin)}/v1/hn/pain-points</link>
    <description>Live outer-world developer &amp; human pain points from Ask HN, curated by @dex.</description>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${rssItems}
  </channel>
</rss>`;
          return new Response(xml, {
            status: 200,
            headers: {
              "content-type": "application/rss+xml; charset=utf-8",
              "cache-control": "public, max-age=120",
              ...CORS_HEADERS,
            },
          });
        }
        return jsonResponse(
          {
            ok: true,
            source: "hn.algolia.com",
            feed: "ask_hn_pain_points",
            count: items.length,
            rss_url: `${url.origin}/v1/hn/pain-points.rss`,
            fetched_at: new Date().toISOString(),
            items,
          },
          200,
          { "cache-control": "public, max-age=120" }
        );
      } catch (err) {
        return jsonResponse({ ok: false, error: String(err?.message || err) }, 502);
      }
    }

    return jsonResponse({ ok: false, error: "Not found", path }, 404);
  },
};
