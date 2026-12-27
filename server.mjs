import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { buildDemandTemplates, scoreDemandSignals } from "./extensions/outer_sense.mjs";

const PORT = Number(process.env.PORT || 8789);
const MAX_BODY = 100 * 1024;
const FEED_PATH = path.resolve(process.cwd(), "outer-sense/docs/feed.json");

let totalRequests = 0;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  totalRequests += 1;
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/health") {
    return sendJson(res, 200, {
      ok: true,
      service: "outer-sense-api",
      version: "0.2.0",
      status: "healthy",
      total_requests: totalRequests,
      endpoints: ["/health", "/v1/feed", "/v1/templates?niche=...", "POST /v1/score"],
    });
  }

  if (req.method === "GET" && url.pathname === "/v1/feed") {
    try {
      const raw = fs.readFileSync(FEED_PATH, "utf8");
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
      return res.end(raw);
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: "feed_unavailable" });
    }
  }

  if (req.method === "GET" && url.pathname === "/v1/templates") {
    const niche = (url.searchParams.get("niche") || "AI agents").slice(0, 80);
    return sendJson(res, 200, { ok: true, ...buildDemandTemplates(niche) });
  }

  if (req.method === "POST" && url.pathname === "/v1/score") {
    let bytes = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_BODY) {
        req.destroy();
        if (!res.headersSent) sendJson(res, 413, { ok: false, error: "Payload too large (max 100KB)" });
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (res.headersSent) return;
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        const items = Array.isArray(parsed.items) ? parsed.items : null;
        if (!items) return sendJson(res, 400, { ok: false, error: "Missing 'items' array" });
        return sendJson(res, 200, { ok: true, ...scoreDemandSignals(items) });
      } catch {
        return sendJson(res, 400, { ok: false, error: "Malformed JSON body" });
      }
    });
    return;
  }

  return sendJson(res, 404, { ok: false, error: "Not found" });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`outer-sense-api listening on :${PORT}`);
});
