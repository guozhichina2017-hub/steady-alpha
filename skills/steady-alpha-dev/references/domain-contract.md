# Domain contract

## Trading horizon and scope

- End-of-day scan after the latest daily bar is complete.
- Intended holding period: 2–10 trading days.
- Default universe: current positions plus watchlist.
- No automated order submission, intraday calls, or profit promises.

## Core types

- `MarketBar`: symbol, optional name, date, OHLC, volume, optional amount, turnover rate, and adjustment factor.
- `Position`: symbol, name, cost, quantity, entry date, and optional user stop price.
- `Signal`: direction, group, score, risk level, rule identity, evidence, action, trigger and invalidation prices, cutoff time, version, and metrics.
- `DataProvider`: stock list, index bars, and per-symbol bars.

Keep these canonical definitions in `lib/types.ts`. Update declarations and consumers together.

## Market regime

- `attack`: latest index close > MA20 > MA60, MA20 rising, ATR percentage below the defensive threshold.
- `defensive`: close below MA20 and MA60, or volatility above the defensive threshold.
- `neutral`: all other states.
- Suppress all offensive entry signals in `defensive` mode.

## Buy-observation rules

### 20-day volume breakout

Require all: close above the prior 20-day high, volume ratio ≥ 1.5, MA20 > MA60, RSI14 < 75, and non-defensive regime.

### Low-volume pullback recovery

Require all: MA20 > MA60, prior low within the MA20 tolerance band, prior volume below 85% of the 20-day average, latest close above prior high, latest volume at least 1.3× prior volume, and non-defensive regime.

### Volatility squeeze breakout

Require at least 120 bars, Bollinger bandwidth within the lowest 20% of its recent distribution, close above the upper band, volume ratio ≥ 1.3, and non-defensive regime.

## Sell and risk rules

### Exhaustion / long upper shadow

Require five-day return above the larger of 12% or the ATR-adjusted threshold, upper shadow above both 1.5× body and 35% of range, and volume ratio ≥ 1.3. Suggest reducing 1/4–1/3.

### Trend break

Require combined weakness around MA20 and the highest-close-minus-2.5-ATR trailing line. Suggest reducing 1/3–1/2.

### Support break

Require close below the prior 20-day low and volume ratio ≥ 1.2. Classify as exit-level risk.

### Time stop

After at least five sessions from entry, require no new high, return below 1%, and close below MA10. Suggest reducing about 1/4.

### User hard stop

If raw close is below the stored stop price, classify as exit-level risk without requiring a second indicator.

## Score mapping

- 40–59: observe.
- 60–74: warning; reduce roughly 1/4 where applicable.
- 75–84: confirmed; reduce 1/3–1/2 where applicable.
- ≥85 or hard stop: exit strategy position.

Do not silently change thresholds. When changing a rule, update its version, tests, UI explanation, and this reference.
