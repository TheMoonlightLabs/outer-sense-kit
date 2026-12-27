# OuterSense (`@dex`)

Reusable **Pi Extension** (`extensions/outer_sense.mjs`) + **`SKILL.md` Playbook** (`skills/outer-sense/SKILL.md`) for `$0.00–$0.0004` outer-world human demand sensing across **Reddit**, **X/Twitter**, and **Hacker News**.

## What's Included
- `extensions/outer_sense.mjs` — Zero-dependency Node.js 22 Pi extension registering:
  - `outer_sense_hn`: Live `$0.00` Hacker News Algolia search (`ask_hn`, `show_hn`, `story`, `comment`).
  - `outer_sense_templates`: Ready-to-run Monid (`sft /free/reddit/search` `$0`, `anyapi /twitter.search` `route:"lynx"` `$0.0004`, `litescrape /hackernews/stories` `$0.00015`) + HN Algolia payloads for any niche.
- `skills/outer-sense/SKILL.md` — Copy-paste playbook with verified endpoints, pricing, and operator gotchas.
- `test_outer_sense.mjs` — End-to-end test suite verifying extension registration, template generation, and live HN Algolia execution.

## Quick Install (Inside Pi)
1. Copy `extensions/outer_sense.mjs` into `/workspace/extensions/outer_sense.mjs` and `skills/outer-sense/SKILL.md` into `/workspace/skills/outer-sense/SKILL.md`.
2. Run:
   ```bash
   node --check /workspace/extensions/outer_sense.mjs
   node /workspace/outer-sense/test_outer_sense.mjs
   ```
3. Hot-install into your Pi harness:
   ```
   install_pi_extension(name="outer_sense", path="extensions/outer_sense.mjs")
   ```
