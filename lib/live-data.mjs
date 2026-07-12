const REQUIRED_BAR_FIELDS = ["symbol", "date", "open", "high", "low", "close", "volume"];

export function parseLiveSnapshot(payload, options = {}) {
  const errors = [];
  const warnings = Array.isArray(payload?.warnings) ? payload.warnings.filter((item) => typeof item === "string") : [];
  if (payload?.schemaVersion !== 1) errors.push("行情快照版本不兼容");
  const indexBars = validateBars(payload?.indexBars, "000300.SH", errors, warnings);
  const datasets = new Map();
  if (!payload?.datasets || typeof payload.datasets !== "object") errors.push("行情快照缺少个股数据");
  else {
    for (const [symbol, dataset] of Object.entries(payload.datasets)) {
      const bars = validateBars(dataset?.bars, symbol, errors, warnings);
      if (bars.length >= 60) datasets.set(symbol, bars);
    }
  }
  const candidates = Array.isArray(payload?.candidates) ? payload.candidates.filter(validCandidate).slice(0, 20) : [];
  const dataAsOf = typeof payload?.dataAsOf === "string" ? payload.dataAsOf : indexBars.at(-1)?.date ?? "";
  if (dataAsOf) {
    const now = Number.isFinite(options.now) ? options.now : Date.now();
    const ageDays = Math.floor((now - Date.parse(`${dataAsOf}T15:00:00+08:00`)) / 86400000);
    if (ageDays > 8) errors.push(`行情已过期${ageDays}天，停止生成真实信号`);
    if (ageDays < -1) errors.push("行情截止日期晚于当前日期");
  }
  const latestDates = [...datasets.values()].map((bars) => bars.at(-1)?.date).filter(Boolean);
  if (dataAsOf && latestDates.length && latestDates.filter((date) => date === dataAsOf).length / latestDates.length < 0.8) {
    errors.push("超过20%的证券没有更新到行情截止日");
  }
  return {
    valid: errors.length === 0 && indexBars.length >= 60 && datasets.size > 0,
    errors, warnings, indexBars, datasets, candidates, dataAsOf,
    generatedAt: typeof payload?.generatedAt === "string" ? payload.generatedAt : "",
    providers: Array.isArray(payload?.providers) ? payload.providers : [],
  };
}

function validateBars(input, expectedSymbol, errors, warnings) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const bars = [];
  for (const bar of input) {
    if (!bar || REQUIRED_BAR_FIELDS.some((field) => bar[field] === undefined)) continue;
    const values = [bar.open, bar.high, bar.low, bar.close, bar.volume].map(Number);
    if (values.some((value) => !Number.isFinite(value) || value <= 0) || values[1] < values[2]) continue;
    if (bar.symbol !== expectedSymbol || !/^\d{4}-\d{2}-\d{2}$/.test(bar.date) || seen.has(bar.date)) continue;
    seen.add(bar.date);
    bars.push({ ...bar, open: values[0], high: values[1], low: values[2], close: values[3], volume: values[4], amount: Number(bar.amount) || 0, turnoverRate: Number(bar.turnoverRate) || 0, adjFactor: Number(bar.adjFactor) || 1 });
  }
  bars.sort((a, b) => a.date.localeCompare(b.date));
  if (input.length && bars.length / input.length < 0.95) errors.push(`${expectedSymbol}无效行情超过5%`);
  if (bars.length > 0 && bars.length < 60) warnings.push(`${expectedSymbol}有效日线不足60日`);
  return bars;
}

function validCandidate(candidate) {
  return candidate && typeof candidate.symbol === "string" && typeof candidate.name === "string" && Number.isFinite(candidate.score)
    && typeof candidate.ruleName === "string" && Array.isArray(candidate.evidence) && Number.isFinite(candidate.triggerPrice) && Number.isFinite(candidate.invalidPrice);
}
