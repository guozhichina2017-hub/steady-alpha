import assert from "node:assert/strict";
import test from "node:test";
import { parseLiveSnapshot } from "../lib/live-data.mjs";

function bars(symbol, count = 70, lastDate = "2026-07-10") {
  return Array.from({ length: count }, (_, index) => ({
    symbol, date: index === count - 1 ? lastDate : `2026-${String(Math.floor(index / 28) + 1).padStart(2, "0")}-${String(index % 28 + 1).padStart(2, "0")}`,
    open: 10 + index / 10, high: 10.2 + index / 10, low: 9.8 + index / 10, close: 10.1 + index / 10,
    volume: 1000000, amount: 10000000, turnoverRate: 1, adjFactor: 1,
  }));
}

test("真实行情快照通过校验并生成Map数据集", () => {
  const result = parseLiveSnapshot({ schemaVersion: 1, generatedAt: "2026-07-10T16:30:00+08:00", dataAsOf: "2026-07-10", providers: ["akshare"], warnings: [], indexBars: bars("000300.SH"), datasets: { "600000.SH": { name: "浦发银行", bars: bars("600000.SH") } }, candidates: [] }, { now: Date.parse("2026-07-12T12:00:00+08:00") });
  assert.equal(result.valid, true);
  assert.equal(result.datasets.get("600000.SH").length, 70);
});

test("快照版本错误、重复日期和大面积过期时停止生成信号", () => {
  const stale = bars("600000.SH", 70, "2026-07-09");
  stale[1].date = stale[0].date;
  const result = parseLiveSnapshot({ schemaVersion: 2, dataAsOf: "2026-07-10", warnings: [], indexBars: bars("000300.SH"), datasets: { "600000.SH": { bars: stale } }, candidates: [] }, { now: Date.parse("2026-07-12T12:00:00+08:00") });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("版本")));
});
