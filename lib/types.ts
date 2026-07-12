export type SignalDirection = "buy" | "hold" | "reduce" | "exit";
export type SignalGroup = "卖出纪律" | "买入观察" | "风险预警";
export type MarketRegime = "attack" | "neutral" | "defensive";

export interface MarketBar {
  symbol: string;
  name?: string;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  amount?: number;
  turnoverRate?: number;
  adjFactor?: number;
}

export interface Position {
  id: string;
  symbol: string;
  name: string;
  cost: number;
  quantity: number;
  entryDate: string;
  stopPrice?: number;
}

export interface Signal {
  id: string;
  symbol: string;
  name: string;
  direction: SignalDirection;
  group: SignalGroup;
  score: number;
  riskLevel: "观察" | "预警" | "确认" | "退出";
  ruleKey: string;
  ruleName: string;
  summary: string;
  evidence: string[];
  action: string;
  triggerPrice: number;
  invalidPrice: number;
  detectedAt: string;
  dataAsOf: string;
  ruleVersion: string;
  metrics: Record<string, string | number>;
}

export interface PositionPlan extends Signal {
  status: "triggered" | "watching";
  reducePrice: number;
  exitPrice: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface StockDescriptor {
  symbol: string;
  name: string;
}

export interface MarketCandidate {
  symbol: string;
  name: string;
  score: number;
  ruleKey: string;
  ruleName: string;
  evidence: string[];
  action: string;
  triggerPrice: number;
  invalidPrice: number;
  dataAsOf: string;
}

export interface DataProvider {
  getStockList(): Promise<StockDescriptor[]>;
  getIndexBars(): Promise<MarketBar[]>;
  getBars(symbol: string): Promise<MarketBar[]>;
}
