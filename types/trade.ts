export type TradeSide = "LONG" | "SHORT";

export type ExecutionAction =
  | "BUY"
  | "SELL";

export type TradeStatus =
  | "WIN"
  | "LOSS"
  | "BREAKEVEN"
  | "OPEN";

export type TradingSession =
  | "LONDON"
  | "NEW_YORK_AM"
  | "NEW_YORK_PM"
  | "ASIA";

export type TradeEmotion =
  | "CONFIDENT"
  | "CALM"
  | "FEARFUL"
  | "GREEDY"
  | "FOMO"
  | "REVENGE"
  | "HESITANT"
  | "DISCIPLINED";

export type TradeMistake =
  | "OVERTRADING"
  | "FOMO_ENTRY"
  | "EARLY_EXIT"
  | "LATE_EXIT"
  | "OVERSIZED_POSITION"
  | "NO_STOP_LOSS"
  | "PLAN_DEVIATION"
  | "REVENGE_TRADING";

// =================================================
// RAW NORMALIZED EXECUTION
// =================================================

export interface NormalizedExecution {

  id: string;

  date: string;

  executionTimestamp: string;

  // IBKR individual execution identifier (ExecID).
  brokerExecutionId?: string;

  // IBKR order identifier (OrderID).
  // Multiple executions can belong to the same order.
  brokerOrderId?: string;

  ticker: string;

  contract: string;
  contractKey?: string;

  exchange?: string;

  action: ExecutionAction;
  quantity: number;

  executionPrice: number;

  executionValue: number;

  fees: number;

  currency: "USD" | "CAD" | "EUR" | string;

feeCurrency?:
  "USD" |
  "CAD" |
  "EUR" |
  string;

  account: string;

  assetType: string;

  multiplier: number;
}

// =================================================
// CANONICAL TRADE OBJECT
// =================================================

export interface Trade {
  id: string;

  // =================================================
  // BASIC INFO
  // =================================================

  ticker: string;

  contract?: string;
  
  // =================================================
// POSITION LIFECYCLE
// =================================================

contractKey?: string;

lifecycleId?: string;

parentTradeId?: string;

remainingQuantity?: number;

holdingDays?: number;

executions?: NormalizedExecution[];

  side: TradeSide;

  status: TradeStatus;

  date: string;

  strategy?: string;

  setup?: string;

  session?: TradingSession;

  assetType?: string;

  account?: string;

  // =================================================
  // EXECUTION
  // =================================================

  entryPrice: number;

  exitPrice?: number | null;

  quantity: number;

  riskRewardRatio?: number;

  stopLoss?: number;

  takeProfit?: number;

  // =================================================
  // PERFORMANCE
  // =================================================

pnl: number;

pnlPercent?: number;

/**
 * Commission allocated to this trade's entry execution(s).
 */
entryFees?: number;

/**
 * Commission allocated to this trade's exit execution(s).
 * Zero for open positions.
 */
exitFees?: number;

/**
 * Total allocated commission: entryFees + exitFees.
 */
fees: number;

currency:
  "USD" |
  "CAD" |
  "EUR" |
  string;

feeCurrency?:
  "USD" |
  "CAD" |
  "EUR" |
  string;

  // =================================================
  // OPEN POSITION SUPPORT
  // =================================================

  isOpen: boolean;

  openedAt?: string;

  closedAt?: string | null;

  // =================================================
  // JOURNALING
  // =================================================

  notes?: string;

  emotions?: TradeEmotion[];

  mistakes?: TradeMistake[];

  tags?: string[];

  // =================================================
  // MEDIA
  // =================================================

  screenshots?: string[];

  // =================================================
  // METADATA
  // =================================================

  createdAt: string;

  updatedAt: string;
}