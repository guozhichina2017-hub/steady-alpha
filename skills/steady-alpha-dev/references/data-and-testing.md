# Data and testing

## CSV contract

Required columns, in any order:

`ts_code,trade_date,open,high,low,close,vol,amount,turnover_rate,adj_factor`

- Accept `YYYYMMDD` or `YYYY-MM-DD` dates and normalize to ISO format.
- Reject missing required columns, duplicate symbol/date rows, non-positive prices, volume, or adjustment factor, and high below low.
- Warn when a symbol has fewer than 60 bars, an adjustment-factor ratio above 5, or a calendar gap above 10 days.
- Compute indicators on adjusted OHLC. Convert final trigger and invalidation levels back to the latest raw-price scale.

## Provider adapters

Implement a provider adapter only on the server side when it needs credentials. Never expose tokens in the browser bundle.

Normalize external fields to `MarketBar` before validation. Preserve provider timestamps and label delayed, end-of-day, and real-time data accurately. Add retries and rate-limit handling at the adapter boundary, not inside signal rules.

For Tushare or another changing API, verify current official documentation and licensing before implementation. Do not scrape an undocumented public endpoint as a production data source.

## Required tests

- Positive and negative fixtures for breakout, pullback, squeeze, exhaustion, trend break, support break, time stop, and hard stop.
- Defensive regime suppresses every offensive entry rule.
- A single RSI, moving-average, MACD, candlestick, or volume observation never triggers a normal signal alone.
- CSV missing fields, duplicates, invalid numeric rows, insufficient history, long gaps, and abnormal adjustment factors.
- Position sizing respects both per-trade risk and single-stock allocation caps and rounds A-share quantities to board lots.
- Server render includes the signal feed, mobile navigation, metadata, disclaimer, and no starter artifacts.

## Acceptance sequence

1. `git diff --check`
2. `npm run lint`
3. `./node_modules/.bin/tsc --noEmit`
4. `npm test`
5. Browser check at 390×844 and desktop when UI changes

Never delete or weaken an existing test solely to make a build pass.
