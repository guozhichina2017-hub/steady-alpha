export const RULE_VERSION = "SA-EOD-1.0";
const REQUIRED_COLUMNS = ["ts_code", "trade_date", "open", "high", "low", "close", "vol", "amount", "turnover_rate", "adj_factor"];

const mean = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
const round = (value, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
const std = (values) => { const average = mean(values); return Math.sqrt(mean(values.map((value) => (value - average) ** 2))); };
const adjusted = (bar, key) => bar[key] * (Number.isFinite(bar.adjFactor) && bar.adjFactor > 0 ? bar.adjFactor : 1);
const sma = (bars, period, offset = 0, key = "close") => {
  const end = bars.length - offset;
  return mean(bars.slice(Math.max(0, end - period), end).map((bar) => adjusted(bar, key)));
};

export function calculateAtr(bars, period = 14) {
  if (bars.length < 2) return 0;
  const ranges = [];
  for (let index = Math.max(1, bars.length - period); index < bars.length; index += 1) {
    const high = adjusted(bars[index], "high");
    const low = adjusted(bars[index], "low");
    const previousClose = adjusted(bars[index - 1], "close");
    ranges.push(Math.max(high - low, Math.abs(high - previousClose), Math.abs(low - previousClose)));
  }
  return mean(ranges);
}

export function calculateRsi(bars, period = 14) {
  if (bars.length <= period) return 50;
  let gains = 0;
  let losses = 0;
  for (let index = bars.length - period; index < bars.length; index += 1) {
    const change = adjusted(bars[index], "close") - adjusted(bars[index - 1], "close");
    if (change >= 0) gains += change;
    else losses += Math.abs(change);
  }
  if (!losses) return 100;
  return 100 - 100 / (1 + gains / losses);
}

export function detectMarketRegime(indexBars) {
  if (!indexBars || indexBars.length < 60) return "neutral";
  const latest = adjusted(indexBars.at(-1), "close");
  const ma20 = sma(indexBars, 20);
  const ma60 = sma(indexBars, 60);
  const ma20Past = sma(indexBars.slice(0, -5), 20);
  const atrPct = calculateAtr(indexBars) / Math.max(latest, 0.01);
  if (latest > ma20 && ma20 > ma60 && ma20 > ma20Past && atrPct < 0.035) return "attack";
  if ((latest < ma20 && latest < ma60) || atrPct >= 0.035) return "defensive";
  return "neutral";
}

const riskLevel = (score, hardStop = false) => hardStop || score >= 85 ? "退出" : score >= 75 ? "确认" : score >= 60 ? "预警" : "观察";
function makeSignal({ bars, name, ruleKey, ruleName, direction, group, score, evidence, action, triggerPrice, invalidPrice, summary, metrics, hardStop = false }) {
  const latest = bars.at(-1);
  return {
    id: `${latest.symbol}-${ruleKey}-${latest.date}`, symbol: latest.symbol, name: name || latest.name || latest.symbol,
    direction, group, score, riskLevel: riskLevel(score, hardStop), ruleKey, ruleName, summary, evidence, action,
    triggerPrice: round(triggerPrice), invalidPrice: round(Math.max(invalidPrice, 0)), detectedAt: `${latest.date} 15:05`,
    dataAsOf: latest.date, ruleVersion: RULE_VERSION, metrics,
  };
}

function bollingerWidths(bars, period = 20) {
  const widths = [];
  for (let end = period; end <= bars.length; end += 1) {
    const closes = bars.slice(end - period, end).map((bar) => adjusted(bar, "close"));
    const middle = mean(closes);
    widths.push(middle ? (std(closes) * 4) / middle : 0);
  }
  return widths;
}

export function scanSignals(barsInput, position = null, regime = "neutral", name = "") {
  const bars = [...barsInput].sort((a, b) => a.date.localeCompare(b.date));
  if (bars.length < 60) return [];
  const latest = bars.at(-1);
  const previous = bars.at(-2);
  const latestClose = adjusted(latest, "close");
  const ma10 = sma(bars, 10);
  const ma20 = sma(bars, 20);
  const ma60 = sma(bars, 60);
  const volumeRatio = latest.volume / Math.max(sma(bars.slice(0, -1), 20, 0, "volume"), 1);
  const atr = calculateAtr(bars);
  const atrPct = atr / Math.max(latestClose, 0.01);
  const rsi14 = calculateRsi(bars);
  const prior20 = bars.slice(-21, -1);
  const priorHigh = Math.max(...prior20.map((bar) => adjusted(bar, "high")));
  const priorLow = Math.min(...prior20.map((bar) => adjusted(bar, "low")));
  const highest10Close = Math.max(...bars.slice(-11, -1).map((bar) => adjusted(bar, "close")));
  const chandelier = highest10Close - 2.5 * atr;
  const fiveReturn = latestClose / Math.max(adjusted(bars.at(-6), "close"), 0.01) - 1;
  const body = Math.abs(adjusted(latest, "close") - adjusted(latest, "open"));
  const upperShadow = adjusted(latest, "high") - Math.max(adjusted(latest, "open"), adjusted(latest, "close"));
  const range = Math.max(adjusted(latest, "high") - adjusted(latest, "low"), 0.01);
  const rawScale = latest.close / Math.max(latestClose, 0.01);
  const toRaw = (value) => value * rawScale;
  const metrics = { MA20: round(toRaw(ma20)), MA60: round(toRaw(ma60)), ATR14: round(toRaw(atr)), RSI14: round(rsi14, 1), 量比: round(volumeRatio, 2), "5日涨跌": `${round(fiveReturn * 100, 1)}%` };
  const signals = [];

  if (position?.stopPrice && latest.close < position.stopPrice) {
    signals.push(makeSignal({ bars, name, ruleKey: "hard-stop", ruleName: "跌破用户止损", direction: "exit", group: "风险预警", score: 96, hardStop: true,
      evidence: [`收盘价 ${latest.close.toFixed(2)} 低于预设止损 ${position.stopPrice.toFixed(2)}`, "用户风险红线已触发"], action: "退出策略仓，不自动下单",
      triggerPrice: latest.close, invalidPrice: position.stopPrice, summary: "已跌破你在持仓中设定的硬性失效价。", metrics }));
  }

  if (fiveReturn > Math.max(0.12, atrPct * Math.sqrt(5) * 2.5) && upperShadow > Math.max(body * 1.5, range * 0.35) && volumeRatio >= 1.3) {
    signals.push(makeSignal({ bars, name, ruleKey: "exhaustion", ruleName: "形态走坏", direction: "reduce", group: "卖出纪律", score: 72,
      evidence: [`近5日累计涨幅 ${round(fiveReturn * 100, 1)}% 明显超过自身波动`, `上影线占当日振幅 ${round((upperShadow / range) * 100, 0)}%`, `成交量为20日均量 ${round(volumeRatio, 2)} 倍`],
      action: "预警减仓1/4至1/3，观察次日承接", triggerPrice: latest.close, invalidPrice: toRaw(ma10),
      summary: "快速上涨后出现放量长上影，短线资金分歧扩大。", metrics }));
  }

  if (latestClose < priorLow && volumeRatio >= 1.2) {
    signals.push(makeSignal({ bars, name, ruleKey: "support-break", ruleName: "放量跌破支撑", direction: "exit", group: "卖出纪律", score: 88,
      evidence: [`收盘跌破20日最低支撑 ${toRaw(priorLow).toFixed(2)}`, `量比 ${round(volumeRatio, 2)} ≥ 1.20`, `收盘低于MA20 ${toRaw(ma20).toFixed(2)}`], action: "退出策略仓，等待重新站回支撑",
      triggerPrice: latest.close, invalidPrice: toRaw(priorLow), summary: "价格与成交量同时确认支撑失效。", metrics }));
  } else if ((latestClose < ma20 && latestClose < chandelier) || (latestClose < chandelier && volumeRatio >= 1.2)) {
    signals.push(makeSignal({ bars, name, ruleKey: "trend-break", ruleName: "趋势走弱", direction: "reduce", group: "卖出纪律", score: 78,
      evidence: [`收盘低于MA20 ${toRaw(ma20).toFixed(2)}`, `跌破ATR移动止盈线 ${toRaw(chandelier).toFixed(2)}`], action: "减仓1/3至1/2，保留仓等待趋势修复",
      triggerPrice: latest.close, invalidPrice: toRaw(chandelier), summary: "中短期趋势与ATR移动止盈线同时走弱。", metrics }));
  }

  if (position?.entryDate) {
    const entryIndex = bars.findIndex((bar) => bar.date >= position.entryDate);
    if (entryIndex >= 0 && bars.length - entryIndex >= 6) {
      const sinceEntry = bars.slice(entryIndex);
      const returnSinceEntry = latestClose / Math.max(adjusted(sinceEntry[0], "close"), 0.01) - 1;
      const previousPeak = Math.max(...sinceEntry.slice(0, -1).map((bar) => adjusted(bar, "high")));
      if (latestClose < previousPeak && returnSinceEntry < 0.01 && latestClose < ma10) {
        signals.push(makeSignal({ bars, name, ruleKey: "time-stop", ruleName: "时间止损", direction: "reduce", group: "风险预警", score: 63,
          evidence: [`建仓后 ${bars.length - entryIndex} 个交易日未创新高`, `期间涨跌仅 ${round(returnSinceEntry * 100, 1)}%`, "收盘低于MA10"], action: "降低约1/4仓位，将资金留给更强标的",
          triggerPrice: latest.close, invalidPrice: toRaw(ma10), summary: "持有期没有达到短线效率目标，机会成本升高。", metrics }));
      }
    }
  }

  if (regime !== "defensive" && latestClose > priorHigh && volumeRatio >= 1.5 && ma20 > ma60 && rsi14 < 75) {
    signals.push(makeSignal({ bars, name, ruleKey: "breakout-20", ruleName: "20日放量突破", direction: "buy", group: "买入观察", score: 81,
      evidence: [`收盘突破20日高点 ${toRaw(priorHigh).toFixed(2)}`, `量比 ${round(volumeRatio, 2)} ≥ 1.50`, "MA20高于MA60", `RSI14 ${round(rsi14, 1)} 未过热`], action: "列入买入观察，次日不追高，等待承接确认",
      triggerPrice: latest.close, invalidPrice: toRaw(priorHigh), summary: "趋势、价格突破与成交量得到同步确认。", metrics }));
  }

  const touchedMa = adjusted(previous, "low") <= ma20 * 1.02 && adjusted(previous, "low") >= ma20 * 0.96;
  if (regime !== "defensive" && ma20 > ma60 && touchedMa && previous.volume < sma(bars.slice(0, -1), 20, 0, "volume") * 0.85 && latestClose > adjusted(previous, "high") && latest.volume > previous.volume * 1.3) {
    signals.push(makeSignal({ bars, name, ruleKey: "pullback", ruleName: "缩量回踩转强", direction: "buy", group: "买入观察", score: 77,
      evidence: ["上升趋势中回踩MA20", "回调日成交量低于20日均量", "收盘重新站上前一日高点"], action: "小仓试错，以MA20下方1倍ATR为失效条件",
      triggerPrice: latest.close, invalidPrice: toRaw(ma20 - atr), summary: "回调阶段抛压收缩，随后出现量价转强。", metrics }));
  }

  if (regime !== "defensive" && bars.length >= 120) {
    const widths = bollingerWidths(bars.slice(-139));
    const currentWidth = widths.at(-1);
    const widthPercentile = widths.slice(-120).filter((value) => value <= currentWidth).length / Math.min(widths.length, 120);
    const closes20 = bars.slice(-20).map((bar) => adjusted(bar, "close"));
    const middle = mean(closes20);
    const upper = middle + 2 * std(closes20);
    if (widthPercentile <= 0.2 && latestClose > upper && volumeRatio >= 1.3) {
      signals.push(makeSignal({ bars, name, ruleKey: "squeeze", ruleName: "波动收缩突破", direction: "buy", group: "买入观察", score: 79,
        evidence: [`布林带宽度位于120日的前 ${round(widthPercentile * 100, 0)}%`, "收盘突破布林上轨", `量比 ${round(volumeRatio, 2)} ≥ 1.30`], action: "列入突破观察，回落布林中轨则失效",
        triggerPrice: latest.close, invalidPrice: toRaw(middle), summary: "长时间波动收窄后出现放量方向选择。", metrics: { ...metrics, "带宽分位": `${round(widthPercentile * 100, 0)}%` } }));
    }
  }

  return [...new Map(signals.map((signal) => [signal.ruleKey, signal])).values()].sort((a, b) => b.score - a.score);
}

export function buildPositionPlan(barsInput, position, regime = "neutral", name = "") {
  const bars = [...barsInput].sort((a, b) => a.date.localeCompare(b.date));
  if (!position || bars.length < 60) return null;
  const active = scanSignals(bars, position, regime, name).filter((signal) => signal.direction === "reduce" || signal.direction === "exit").sort((a, b) => b.score - a.score)[0];
  if (active) return { ...active, status: "triggered", reducePrice: active.triggerPrice, exitPrice: active.invalidPrice };
  const latest = bars.at(-1);
  const latestClose = adjusted(latest, "close");
  const ma20 = sma(bars, 20);
  const atr = calculateAtr(bars);
  const highest10Close = Math.max(...bars.slice(-10).map((bar) => adjusted(bar, "close")));
  const chandelier = highest10Close - 2.5 * atr;
  const prior20Low = Math.min(...bars.slice(-21, -1).map((bar) => adjusted(bar, "low")));
  const rawScale = latest.close / Math.max(latestClose, 0.01);
  const technicalReduce = Math.min(ma20, chandelier) * rawScale;
  const reducePrice = position.stopPrice ? Math.max(position.stopPrice, technicalReduce) : technicalReduce;
  const exitPrice = position.stopPrice ?? prior20Low * rawScale;
  return {
    id: `${position.symbol}-daily-plan-${latest.date}`, symbol: position.symbol, name: name || position.name,
    direction: "hold", group: "卖出纪律", score: 45, riskLevel: "观察", ruleKey: "daily-plan", ruleName: "每日持仓计划",
    summary: "当前未触发卖出纪律，继续持有并预先设定条件观察线。",
    evidence: [`收盘价 ${latest.close.toFixed(2)} 尚未同时跌破MA20与ATR移动线`, `20日支撑位 ${round(prior20Low * rawScale).toFixed(2)} 尚未放量失守`],
    action: `收盘跌破 ${round(reducePrice).toFixed(2)} 且趋势同步走弱时减仓；放量跌破 ${round(exitPrice).toFixed(2)} 时退出策略仓`,
    triggerPrice: latest.close, invalidPrice: round(exitPrice), reducePrice: round(reducePrice), exitPrice: round(exitPrice),
    detectedAt: `${latest.date} 15:05`, dataAsOf: latest.date, ruleVersion: RULE_VERSION,
    metrics: { MA20: round(ma20 * rawScale), ATR移动线: round(chandelier * rawScale), "20日支撑": round(prior20Low * rawScale) }, status: "watching",
  };
}

export function calculatePositionSize({ capital, riskPerTradePct, maxSinglePct, entryPrice, stopPrice }) {
  if ([capital, riskPerTradePct, maxSinglePct, entryPrice, stopPrice].some((value) => !Number.isFinite(value) || value <= 0) || entryPrice <= stopPrice) return { shares: 0, amount: 0, weightPct: 0, riskBudget: 0 };
  const riskBudget = capital * riskPerTradePct / 100;
  const riskShares = Math.floor(riskBudget / (entryPrice - stopPrice) / 100) * 100;
  const capShares = Math.floor((capital * maxSinglePct / 100) / entryPrice / 100) * 100;
  const shares = Math.max(0, Math.min(riskShares, capShares));
  const amount = shares * entryPrice;
  return { shares, amount: round(amount), weightPct: round(amount / capital * 100, 1), riskBudget: round(riskBudget) };
}

function parseCsvLine(line) {
  const cells = []; let current = ""; let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"' && line[index + 1] === '"') { current += '"'; index += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { cells.push(current.trim()); current = ""; }
    else current += char;
  }
  cells.push(current.trim()); return cells;
}

export function parseMarketCsv(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return { datasets: new Map(), errors: ["CSV文件为空"], warnings: [] };
  const headers = parseCsvLine(lines[0]).map((header) => header.toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((column) => !headers.includes(column));
  if (missing.length) return { datasets: new Map(), errors: [`缺少字段: ${missing.join(", ")}`], warnings: [] };
  const columnIndex = Object.fromEntries(headers.map((header, index) => [header, index]));
  const datasets = new Map(); const errors = []; const warnings = []; const seen = new Set();
  for (let lineIndex = 1; lineIndex < lines.length; lineIndex += 1) {
    const cells = parseCsvLine(lines[lineIndex]);
    const symbol = cells[columnIndex.ts_code]?.trim();
    const rawDate = cells[columnIndex.trade_date]?.trim();
    const date = /^\d{8}$/.test(rawDate) ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}` : rawDate;
    const key = `${symbol}-${date}`;
    if (!symbol || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { errors.push(`第${lineIndex + 1}行代码或日期无效`); continue; }
    if (seen.has(key)) { errors.push(`重复数据: ${key}`); continue; }
    seen.add(key);
    const number = (column) => Number(cells[columnIndex[column]]);
    const bar = { symbol, date, open: number("open"), high: number("high"), low: number("low"), close: number("close"), volume: number("vol"), amount: number("amount"), turnoverRate: number("turnover_rate"), adjFactor: number("adj_factor") };
    if ([bar.open, bar.high, bar.low, bar.close, bar.volume, bar.adjFactor].some((value) => !Number.isFinite(value) || value <= 0) || bar.high < bar.low) { errors.push(`第${lineIndex + 1}行价格、成交量或复权因子无效`); continue; }
    if (!datasets.has(symbol)) datasets.set(symbol, []);
    datasets.get(symbol).push(bar);
  }
  for (const [symbol, bars] of datasets) {
    bars.sort((a, b) => a.date.localeCompare(b.date));
    if (bars.length < 60) warnings.push(`${symbol}仅${bars.length}个交易日，不足以生成信号`);
    const factors = bars.map((bar) => bar.adjFactor);
    if (Math.max(...factors) / Math.min(...factors) > 5) warnings.push(`${symbol}复权因子变化异常，请核对数据`);
    for (let index = 1; index < bars.length; index += 1) {
      if ((Date.parse(bars[index].date) - Date.parse(bars[index - 1].date)) / 86400000 > 10) { warnings.push(`${symbol}存在长停牌或数据缺口`); break; }
    }
  }
  return { datasets, errors, warnings };
}

function tradingDate(index) {
  const date = new Date(Date.UTC(2026, 2, 2)); let days = index;
  while (days > 0) { date.setUTCDate(date.getUTCDate() + 1); if (![0, 6].includes(date.getUTCDay())) days -= 1; }
  return date.toISOString().slice(0, 10);
}

function baseSeries(symbol, name, count = 130, start = 20, drift = 0.0015) {
  const bars = []; let close = start;
  for (let index = 0; index < count; index += 1) {
    const wave = Math.sin(index / 5) * 0.003; const open = close * (1 - wave / 2); close *= 1 + drift + wave;
    bars.push({ symbol, name, date: tradingDate(index), open: round(open, 3), high: round(Math.max(open, close) * 1.012, 3), low: round(Math.min(open, close) * 0.988, 3), close: round(close, 3), volume: 1000000 + index % 7 * 45000, amount: close * 1000000, turnoverRate: 1.2, adjFactor: 1 });
  }
  return bars;
}

export function buildDemoDataset() {
  const indexBars = baseSeries("000300.SH", "沪深300", 130, 3900, 0.0008);
  const exhaustion = baseSeries("688585.SH", "上纬新材", 130, 42, 0.0018);
  for (let index = exhaustion.length - 5; index < exhaustion.length; index += 1) {
    exhaustion[index].open = round(exhaustion[index - 1].close * 1.01, 2); exhaustion[index].close = round(exhaustion[index - 1].close * 1.06, 2);
    exhaustion[index].high = round(exhaustion[index].close * 1.02, 2); exhaustion[index].low = round(exhaustion[index].open * 0.99, 2);
  }
  const lastExhaustion = exhaustion.at(-1); lastExhaustion.open = round(exhaustion.at(-2).close * 1.025, 2); lastExhaustion.close = round(exhaustion.at(-2).close * 1.005, 2); lastExhaustion.high = round(lastExhaustion.open * 1.08, 2); lastExhaustion.low = round(lastExhaustion.close * 0.985, 2); lastExhaustion.volume = 2300000;
  const breakdown = baseSeries("688138.SH", "清溢光电", 130, 29, 0.0012); const support = Math.min(...breakdown.slice(-21, -1).map((bar) => bar.low));
  Object.assign(breakdown.at(-1), { open: round(support * 1.005, 2), close: round(support * 0.965, 2), low: round(support * 0.95, 2), high: round(support * 1.01, 2), volume: 1900000 });
  const breakout = baseSeries("603083.SH", "剑桥科技", 130, 38, 0.0015);
  for (let index = breakout.length - 14; index < breakout.length - 1; index += 1) {
    const close = round(breakout[index - 1].close * 0.997, 2);
    Object.assign(breakout[index], { open: round(breakout[index - 1].close, 2), close, high: round(breakout[index - 1].close * 1.004, 2), low: round(close * 0.995, 2), volume: 820000 + index % 4 * 30000 });
  }
  const high = Math.max(...breakout.slice(-21, -1).map((bar) => bar.high));
  Object.assign(breakout.at(-1), { open: round(high * 0.99, 2), close: round(high * 1.025, 2), high: round(high * 1.035, 2), low: round(high * 0.98, 2), volume: 2100000 });
  const hardStop = baseSeries("300260.SZ", "新莱应材", 130, 24, 0.0009); Object.assign(hardStop.at(-1), { open: 26.4, close: 24.6, low: 24.3, high: 26.5, volume: 1750000 });
  return { indexBars, stocks: new Map([["688585.SH", exhaustion], ["688138.SH", breakdown], ["603083.SH", breakout], ["300260.SZ", hardStop]]),
    positions: [{ id: "p1", symbol: "688585.SH", name: "上纬新材", cost: 43.8, quantity: 1200, entryDate: exhaustion.at(-18).date, stopPrice: 42.5 }, { id: "p2", symbol: "688138.SH", name: "清溢光电", cost: 30.2, quantity: 1800, entryDate: breakdown.at(-22).date, stopPrice: 27.4 }, { id: "p3", symbol: "300260.SZ", name: "新莱应材", cost: 27.1, quantity: 1000, entryDate: hardStop.at(-12).date, stopPrice: 25.2 }],
    watchlist: [{ id: "w1", symbol: "603083.SH", name: "剑桥科技" }] };
}

export class DemoDataProvider {
  constructor() { this.data = buildDemoDataset(); }
  async getStockList() { return [...this.data.stocks.values()].map((bars) => ({ symbol: bars[0].symbol, name: bars[0].name })); }
  async getIndexBars() { return this.data.indexBars; }
  async getBars(symbol) { return this.data.stocks.get(symbol) || []; }
}
