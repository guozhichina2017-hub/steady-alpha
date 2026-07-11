# Project map and delivery

## Root and important surfaces

- Project root: `/Users/zhouwan/Documents/Codex/股票相关`
- Mobile product UI: `app/page.tsx`
- Visual system: `app/globals.css`
- Metadata/social card wiring: `app/layout.tsx`
- Signal calculations and CSV parser: `lib/signal-engine.mjs`
- Public domain types: `lib/types.ts`
- JS module declarations: `lib/signal-engine.d.mts`
- Rule tests: `tests/signal-engine.test.mjs`
- Server-render tests: `tests/rendered-html.test.mjs`
- Sites identity: `.openai/hosting.json`

## Current state

- vinext/React single-route app with a mobile-first frame.
- Five device-local views: positions, signals, watchlist, journal, settings.
- Demo provider plus browser CSV import.
- LocalStorage keys use the `steady-mobile-` prefix.
- Existing private Sites project must be reused; never create a second site for this repo.

## UI invariants

- Default view is the signal feed.
- Header uses Chinese title plus compact English label.
- Signal page has Trigger and Strategy tabs.
- Signal cards group under Sell Discipline, Buy Observation, and Risk Warning.
- Bottom navigation is fixed and contains exactly five destinations.
- Desktop presentation centers the mobile frame rather than expanding into a dashboard.

## Delivery

- Keep `.openai/hosting.json` limited to project ID and logical D1/R2 bindings.
- After successful build, follow the `sites-hosting` skill: commit exact validated source, push with a short-lived credential, package with the Sites helper, save one version, and prefer owner-only deployment.
- If preview or publishing is blocked, leave the tested local artifact intact and report the user-visible blocker without claiming success.
