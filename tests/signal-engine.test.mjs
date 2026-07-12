import assert from "node:assert/strict";
import test from "node:test";
import { buildDemoDataset, buildPositionPlan, calculatePositionSize, detectMarketRegime, parseMarketCsv, scanSignals } from "../lib/signal-engine.mjs";

function trendBars(symbol = "600000.SH", count = 90) {
  const bars = [];
  let close = 20;
  for (let index = 0; index < count; index += 1) {
    const open = close;
    close *= 1.002;
    bars.push({ symbol, name: "测试股票", date: `2026-${String(Math.floor(index / 28) + 1).padStart(2, "0")}-${String(index % 28 + 1).padStart(2, "0")}`, open, high: close * 1.006, low: open * 0.994, close, volume: 1000000, amount: close * 1000000, turnoverRate: 1, adjFactor: 1 });
  }
  return bars;
}

test("演示数据由真实规则触发买入、减仓和退出信号", () => {
  const demo = buildDemoDataset();
  const regime = detectMarketRegime(demo.indexBars);
  const keys = [];
  for (const [symbol, bars] of demo.stocks) {
    const position = demo.positions.find((item) => item.symbol === symbol);
    keys.push(...scanSignals(bars, position, regime, bars[0].name).map((signal) => signal.ruleKey));
  }
  assert.ok(keys.includes("breakout-20"));
  assert.ok(keys.includes("exhaustion"));
  assert.ok(keys.includes("support-break"));
  assert.ok(keys.includes("hard-stop"));
  assert.ok(keys.includes("time-stop"));
});

test("防守市场关闭所有追涨型买入信号", () => {
  const demo = buildDemoDataset();
  const breakout = demo.stocks.get("603083.SH");
  const signals = scanSignals(breakout, null, "defensive", "剑桥科技");
  assert.equal(signals.some((signal) => signal.direction === "buy"), false);
});

test("单一指标变化不会强行生成信号", () => {
  const bars = trendBars();
  bars.at(-1).close *= 1.01;
  bars.at(-1).high = bars.at(-1).close * 1.002;
  bars.at(-1).volume = 1000000;
  assert.deepEqual(scanSignals(bars, null, "neutral", "测试股票"), []);
});

test("缩量回踩转强需要量价与趋势同时确认", () => {
  const bars = trendBars("600001.SH");
  const ma20 = bars.slice(-20).reduce((sum, bar) => sum + bar.close, 0) / 20;
  const previous = bars.at(-2);
  Object.assign(previous, { open: ma20 * 1.002, close: ma20 * 0.998, high: ma20 * 1.005, low: ma20 * 0.992, volume: 500000 });
  Object.assign(bars.at(-1), { open: previous.close, close: previous.high * 1.012, high: previous.high * 1.016, low: previous.close * 0.998, volume: 900000 });
  const keys = scanSignals(bars, null, "neutral", "测试股票").map((signal) => signal.ruleKey);
  assert.ok(keys.includes("pullback"));
});

test("跌破ATR移动止盈线触发趋势走弱", () => {
  const bars = trendBars("600002.SH");
  const previousLow = Math.min(...bars.slice(-21, -1).map((bar) => bar.low));
  Object.assign(bars.at(-1), { open: previousLow * 1.01, close: previousLow * 0.985, high: previousLow * 1.015, low: previousLow * 0.98, volume: 1000000 });
  const keys = scanSignals(bars, null, "neutral", "测试股票").map((signal) => signal.ruleKey);
  assert.ok(keys.includes("trend-break"));
  assert.equal(keys.includes("support-break"), false);
});

test("CSV拒绝缺字段和重复日期，并警告数据不足", () => {
  const missing = parseMarketCsv("ts_code,trade_date,open\n600000.SH,20260101,10");
  assert.match(missing.errors[0], /缺少字段/);
  const header = "ts_code,trade_date,open,high,low,close,vol,amount,turnover_rate,adj_factor";
  const duplicate = parseMarketCsv(`${header}\n600000.SH,20260101,10,11,9,10,100,1000,1,1\n600000.SH,20260101,10,11,9,10,100,1000,1,1`);
  assert.ok(duplicate.errors.some((error) => error.includes("重复数据")));
  assert.ok(duplicate.warnings.some((warning) => warning.includes("不足以生成信号")));
});

test("仓位计算同时受单笔风险和单股仓位上限约束", () => {
  const result = calculatePositionSize({ capital: 200000, riskPerTradePct: 0.5, maxSinglePct: 8, entryPrice: 20, stopPrice: 18 });
  assert.ok(result.amount <= 16000);
  assert.ok(result.riskBudget <= 1000);
  assert.equal(result.shares % 100, 0);
});

test("未触发卖出时仍为持仓生成透明的减仓线和退出线", () => {
  const series = trendBars("600003.SH");
  const plan = buildPositionPlan(series, { id: "p", symbol: "600003.SH", name: "测试股票", cost: 18, quantity: 100, entryDate: series.at(-8).date }, "neutral", "测试股票");
  assert.equal(plan.status, "watching");
  assert.equal(plan.direction, "hold");
  assert.ok(plan.reducePrice > 0);
  assert.ok(plan.exitPrice > 0);
  assert.match(plan.action, /减仓/);
});
