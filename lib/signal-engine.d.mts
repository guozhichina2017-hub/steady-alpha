import type { MarketBar, MarketRegime, Position, PositionPlan, Signal, StockDescriptor } from "./types";

export const RULE_VERSION: string;
export function calculateAtr(bars: MarketBar[], period?: number): number;
export function calculateRsi(bars: MarketBar[], period?: number): number;
export function detectMarketRegime(indexBars: MarketBar[]): MarketRegime;
export function scanSignals(bars: MarketBar[], position?: Position | null, regime?: MarketRegime, name?: string): Signal[];
export function buildPositionPlan(bars: MarketBar[], position: Position, regime?: MarketRegime, name?: string): PositionPlan | null;
export function calculatePositionSize(input: { capital: number; riskPerTradePct: number; maxSinglePct: number; entryPrice: number; stopPrice: number }): { shares: number; amount: number; weightPct: number; riskBudget: number };
export function parseMarketCsv(text: string): { datasets: Map<string, MarketBar[]>; errors: string[]; warnings: string[] };
export function buildDemoDataset(): { indexBars: MarketBar[]; stocks: Map<string, MarketBar[]>; positions: Position[]; watchlist: Array<StockDescriptor & { id: string }> };
export class DemoDataProvider {
  data: ReturnType<typeof buildDemoDataset>;
  getStockList(): Promise<StockDescriptor[]>;
  getIndexBars(): Promise<MarketBar[]>;
  getBars(symbol: string): Promise<MarketBar[]>;
}
