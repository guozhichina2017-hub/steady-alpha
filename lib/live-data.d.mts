import type { MarketBar, MarketCandidate } from "./types";

export function parseLiveSnapshot(payload: unknown, options?: { now?: number }): {
  valid: boolean;
  errors: string[];
  warnings: string[];
  indexBars: MarketBar[];
  datasets: Map<string, MarketBar[]>;
  candidates: MarketCandidate[];
  dataAsOf: string;
  generatedAt: string;
  providers: string[];
};
