---
name: steady-alpha-dev
description: Continue, modify, debug, validate, or publish the “稳健阿尔法” mobile A-share signal project. Use for work on its 2–10 trading-day signal engine, position/watchlist workflows, CSV or market-data adapters, mobile signal-feed UI, risk rules, tests, local preview, and Sites deployment.
---

# Steady Alpha Development

Work in the existing project at `/Users/zhouwan/Documents/Codex/股票相关`. Preserve its vinext/React structure, local user data, rule transparency, and private Sites project.

## Start every task

1. Read `app/page.tsx`, `lib/signal-engine.mjs`, `lib/types.ts`, and the relevant tests before editing.
2. Run `git status --short`; preserve unrelated user changes and never reset them.
3. Read [references/project-map.md](references/project-map.md) for the current architecture and delivery path.
4. Read only the task-relevant reference:
   - Signal logic or portfolio behavior: [references/domain-contract.md](references/domain-contract.md)
   - CSV, provider integration, tests, or data quality: [references/data-and-testing.md](references/data-and-testing.md)

## Route the work

- For UI or interaction changes, also use the available `sites-building` skill. Keep the first viewport centered on signal decisions, not generic dashboard chrome.
- For publishing, use `sites-hosting` after a successful build and reuse the existing `project_id` from `.openai/hosting.json`.
- For visual inspection or interaction testing, use the in-app Browser skill; verify 390×844 first, then desktop.
- For live or changing market-data APIs, regulations, or financial claims, browse primary/official sources before changing behavior.

## Preserve product invariants

- Target end-of-day decisions held for 2–10 trading days. Do not convert the product to intraday calls, automatic order submission, or guaranteed-return language.
- Scan only positions and watchlist unless the user explicitly expands the universe.
- Require at least 60 valid bars. Use adjusted series for indicators and the latest raw price for displayed trade levels.
- Require two independent evidence items for every signal except a user-defined hard stop.
- Apply the market-regime gate to all offensive signals. Defensive mode must suppress breakout, pullback, and squeeze entries.
- Always show rule name, score, evidence, action range, trigger price, invalidation price, data cutoff, and rule version.
- Keep positions, watchlist, journal, preferences, read state, and favorites device-local. Never place an API token in client code or localStorage.
- Treat signals as decision support. Never auto-submit trades or describe a signal as certain.

## Implement safely

- Add pure signal calculations to `lib/signal-engine.mjs`; declare their public shapes in `lib/signal-engine.d.mts` and shared domain interfaces in `lib/types.ts`.
- Keep data sources behind the `DataProvider` interface. Normalize provider fields before running rules.
- Add a positive fixture and a false-positive fixture for every new rule. Ensure one indicator alone cannot trigger it.
- Keep the mobile frame at roughly 420–440 px on desktop, white with red emphasis, pale amber risk strips, grouped signal cards, and fixed five-item bottom navigation.
- Make empty states honest: show “纪律未触发” instead of fabricating activity.

## Validate and hand off

Run `scripts/check_project.sh /Users/zhouwan/Documents/Codex/股票相关`. Fix failures rather than weakening tests. For UI changes, additionally inspect signal expansion, filters, bottom navigation, no-signal state, and horizontal overflow at 390×844.

Report which behaviors changed, the data mode used, validation results, and any preview or deployment blocker. Explicitly distinguish demo signals from imported or live data.
