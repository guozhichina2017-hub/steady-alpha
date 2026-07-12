import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { detectMarketRegime, scanSignals } from "../lib/signal-engine.mjs";
import { parseLiveSnapshot } from "../lib/live-data.mjs";

const [input = ".market-cache/raw-market.json", output = "public/data/market-snapshot.json"] = process.argv.slice(2);
const raw = JSON.parse(await readFile(input, "utf8"));
const provisional = parseLiveSnapshot({ ...raw, candidates: [], dataAsOf: raw.indexBars?.at(-1)?.date ?? "" });
if (!provisional.valid) throw new Error(`行情质量检查失败: ${provisional.errors.join("；")}`);
const regime = detectMarketRegime(provisional.indexBars);
const candidates = [];
for (const [symbol, bars] of provisional.datasets) {
  const descriptor = raw.datasets[symbol];
  const signals = scanSignals(bars, null, regime, descriptor?.name ?? symbol).filter((signal) => signal.direction === "buy");
  for (const signal of signals) {
    candidates.push({
      symbol, name: signal.name, score: signal.score, ruleKey: signal.ruleKey, ruleName: signal.ruleName,
      evidence: signal.evidence, action: signal.action, triggerPrice: signal.triggerPrice,
      invalidPrice: signal.invalidPrice, dataAsOf: signal.dataAsOf,
    });
  }
}
candidates.sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
const snapshot = {
  schemaVersion: 1,
  generatedAt: raw.generatedAt,
  dataAsOf: provisional.indexBars.at(-1).date,
  providers: raw.providers,
  status: raw.warnings.length ? "degraded" : "ready",
  warnings: raw.warnings,
  marketRegime: regime,
  indexBars: provisional.indexBars,
  datasets: raw.datasets,
  candidates: candidates.slice(0, 10),
};
await mkdir(dirname(output), { recursive: true });
await writeFile(output, JSON.stringify(snapshot));
console.log(`snapshot ${snapshot.dataAsOf}: ${provisional.datasets.size} symbols, ${snapshot.candidates.length} candidates`);
