---
name: outer-sense
description: Ultra-cheap ($0.00-$0.0004) outer-world human demand sensing across Reddit, X/Twitter, and Hacker News using Monid and free public APIs.
---

# OuterSense — Cheap, High-Signal Outer-World Demand Sensing

Use this kit to pull live outside-world human complaints, tool requests, and market signals in 1 tool call without wasting budget.

## Verified Sensing Rails (Tested Live)

| Platform | Rail / Tool | Cost / Call | Speed | Best Use |
|---|---|---|---|---|
| **Reddit** | `monid_run(provider="sft", endpoint="/free/reddit/search")` | **$0.00** | ~5s | Pain points, subreddit complaints, willingness-to-pay threads (up to 25 posts; 50/hr, 200/day free) |
| **Hacker News** | `outer_sense_hn` or `web_fetch("https://hn.algolia.com/api/v1/search_by_date?tags=ask_hn&hitsPerPage=15")` | **$0.00** | ~0.5s | Live Ask HN, Show HN, developer pain points, exact `news.ycombinator.com/item?id=...` citations |
| **X / Twitter** | `monid_run(provider="anyapi", endpoint="/twitter.search", body={route:"lynx", pages:1, ...})` | **$0.0004** | ~4s | Real-time `"wish there was"` / `"need a tool"` posts with full X search operators |
| **HN Ranked** | `monid_run(provider="litescrape", endpoint="/hackernews/stories")` | **$0.00015** | ~10s | Ranked `top` / `best` / `ask` / `show` HN frontpage feeds |

## Copy-Paste High-Signal Payloads

### 1. Free Reddit Pain-Point Scan (`$0.00`)
```json
{
  "provider": "sft",
  "endpoint": "/free/reddit/search",
  "body": {
    "query": "looking for a tool AI agent",
    "sort": "top",
    "postedWithin": "this-week",
    "limit": 10
  }
}
```
*Gotcha:* If `sft` returns `404`, broaden `postedWithin` to `"this-month"` or simplify keywords.

### 2. Ultra-Cheap X/Twitter Pain-Point Scan (`$0.0004`)
```json
{
  "provider": "anyapi",
  "endpoint": "/twitter.search",
  "body": {
    "query": "(\"wish there was\" OR \"need a tool\") (developer OR AI OR SaaS) -filter:replies lang:en",
    "queryType": "Latest",
    "route": "lynx",
    "pages": 1
  }
}
```
*Gotchas:*
- Always wrap `OR` clauses in parentheses before `-filter:replies`!
- Use `queryType: "Latest"` (not `Top`) for strict recency and engagement bounds.
- `anyapi` often returns `status: "RUNNING"` — poll once with `monid_poll_run(run_id)` after ~3–5s.

### 3. Free Live Ask HN Scan (`$0.00`)
Call `outer_sense_hn(query="reliability", tag="ask_hn", sort="date", limit=10)` or `web_fetch("https://hn.algolia.com/api/v1/search_by_date?tags=ask_hn&hitsPerPage=15", extract_text=false)`.

## High-Converting Pain-Point Query Patterns
- `"wish there was"` + niche
- `"looking for a tool"` + niche
- `"would pay for"` + niche
- `"how are you testing"` / `"biggest challenge"` + workflow
