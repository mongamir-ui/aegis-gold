// Core Market Data Types
export interface OHLCV {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Tick {
  time: number;
  bid: number;
  ask: number;
  spread: number;
}

export interface PriceData {
  symbol: string;
  bid: number;
  ask: number;
  spread: number;
  change: number;
  changePercent: number;
  timestamp: number;
}

export interface MarketState {
  price: PriceData;
  session: TradingSession;
  volatility: VolatilityState;
  regime: MarketRegime;
  htfBias: HTFBias;
}

// Trading Sessions
export type TradingSession = 'ASIAN' | 'LONDON' | 'NY' | 'OVERLAP' | 'CLOSED';

export interface SessionInfo {
  name: TradingSession;
  isActive: boolean;
  startHour: number;
  endHour: number;
  volatilityProfile: 'LOW' | 'MEDIUM' | 'HIGH';
  averageRange: number;
}

// Multi-Timeframe Types
export type Timeframe = 'M1' | 'M5' | 'M15' | 'H1' | 'H4' | 'D1';

export interface TimeframeData {
  timeframe: Timeframe;
  candles: OHLCV[];
  trend: TrendDirection;
  strength: number;
}

export type TrendDirection = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

// Market Regime Types
export type MarketRegime =
  | 'TREND_CONTINUATION'
  | 'RANGE_CONSOLIDATION'
  | 'COMPRESSION_PHASE'
  | 'EXPANSION_PHASE'
  | 'EXHAUSTION_PHASE';

export interface RegimeAnalysis {
  regime: MarketRegime;
  confidence: number;
  characteristics: string[];
  duration: number;
  transitions: RegimeTransition[];
}

// Higher Timeframe Bias
export interface HTFBias {
  direction: TrendDirection;
  strength: number;
  alignedTimeframes: Timeframe[];
  keyLevels: PriceLevel[];
}

export interface PriceLevel {
  price: number;
  type: 'SUPPORT' | 'RESISTANCE';
  timeframe: Timeframe;
  strength: number;
}

// Volatility State
export interface VolatilityState {
  atr: number;
  atrPercent: number;
  bollingerWidth: number;
  squeeze: boolean;
  expansion: 'CONTRACTION' | 'NORMAL' | 'EXPANSION';
  score: number; // 0-100
}

// EMA Types
export interface EMAValue {
  period: number;
  value: number;
  slope: number;
  acceleration: number;
}

export interface EMAStack {
  ema9: EMAValue;
  ema21: EMAValue;
  ema50: EMAValue;
  ema100: EMAValue;
  ema200: EMAValue;
  alignment: 'BULL_STACK' | 'BEAR_STACK' | 'MIXED';
}

// Fibonacci Types
export interface FibonacciLevels {
  retracements: {
    level: number;
    price: number;
    type: 'SUPPORT' | 'RESISTANCE';
  }[];
  extensions: {
    level: number;
    price: number;
    type: 'TARGET' | 'RESISTANCE';
  }[];
  swingHigh: number;
  swingLow: number;
  currentRetracement: number;
}

// Stochastic Types
export interface StochasticValue {
  k: number;
  d: number;
  signal: 'OVERBOUGHT' | 'OVERSOLD' | 'NEUTRAL';
  divergence: 'BULLISH' | 'BEARISH' | 'NONE';
}

// Bollinger Bands Types
export interface BollingerBands {
  upper: number;
  middle: number;
  lower: number;
  width: number;
  position: number; // %B
}

// Signal Types
export type SignalDirection = 'LONG' | 'SHORT' | 'WATCHLIST' | 'CLOSE';

export interface Signal {
  id: string;
  direction: SignalDirection;
  symbol: string;
  entryZone: { min: number; max: number };
  stopLoss: number;
  takeProfits: { level: number; percent: number }[];
  riskReward: number;
  probabilityScore: number;
  aiConfidence: number;
  timeframeAlignment: Timeframe[];
  regime: MarketRegime;
  volatilityCondition: string;
  invalidationLevel: number;
  reasoning: SignalReasoning;
  timestamp: number;
  expiresAt: number;
  status: 'ACTIVE' | 'TRIGGERED' | 'EXPIRED' | 'INVALIDATED';
}

export interface SignalReasoning {
  primary: string;
  supporting: string[];
  indicators: {
    name: string;
  contribution: number;
  state: string;
  direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  }[];
  riskFactors: string[];
  confluence: number;
}

// Scoring Components
export interface SignalScoring {
  htfTrendAlignment: number; // 25%
  emaStructure: number; // 15%
  fibonacciConfluence: number; // 15%
  momentumConfirmation: number; // 15%
  volatilityQuality: number; // 10%
  sessionQuality: number; // 10%
  riskReward: number; // 10%
  total: number;
}

// AI Confidence
export interface AIConfidence {
  score: number; // 0-100
  level: 'LOW' | 'MEDIUM' | 'HIGH' | 'VERY_HIGH';
  bullishProb: number;
  bearishProb: number;
  expectedMove: number;
  expectedDuration: number;
  modelState: string;
  features: {
    emaAlignment: boolean;
    bollingerExpansion: boolean;
    atrExpansion: boolean;
    stochasticConfirm: boolean;
    volumeConfirm: boolean;
    sessionConfirm: boolean;
    correlationConfirm: boolean;
  };
}

// Risk Management
export interface RiskParameters {
  riskPerTrade: number; // percentage
  dailyLossCap: number; // percentage
  maxPositions: number;
  spreadThreshold: number;
  minRR: number;
}

export interface RiskState {
  currentDrawdown: number;
  dailyPnL: number;
  activePositions: number;
  canOpenPosition: boolean;
  cooldownActive: boolean;
  cooldownEndTime: number | null;
}

// Analytics Types
export interface PerformanceMetrics {
  totalTrades: number;
  winRate: number;
  lossRate: number;
  expectancy: number;
  maxDrawdown: number;
  profitFactor: number;
  sharpeRatio: number;
  avgHoldTime: number;
  avgRMultiple: number;
  consecutiveWins: number;
  consecutiveLosses: number;
}

export interface RegimePerformance {
  regime: MarketRegime;
  trades: number;
  winRate: number;
  expectancy: number;
  avgRR: number;
}

export interface SessionPerformance {
  session: TradingSession;
  trades: number;
  winRate: number;
  avgRange: number;
  breakoutFreq: number;
  reversalFreq: number;
}

// Backtesting Types
export interface BacktestConfig {
  startDate: number;
  endDate: number;
  initialCapital: number;
  riskPerTrade: number;
  spreadCost: number;
  slippageCost: number;
  commission: number;
}

export interface BacktestResult {
  config: BacktestConfig;
  equityCurve: { time: number; equity: number }[];
  metrics: PerformanceMetrics;
  trades: BacktestTrade[];
  regimeAnalysis: RegimePerformance[];
  drawdownAnalysis: DrawdownAnalysis;
}

export interface BacktestTrade {
  id: string;
  entryTime: number;
  exitTime: number;
  direction: SignalDirection;
  entryPrice: number;
  exitPrice: number;
  pnl: number;
  rMultiple: number;
  regime: MarketRegime;
  session: TradingSession;
}

export interface DrawdownAnalysis {
  maxDrawdown: number;
  maxDrawdownDuration: number;
  recoveryTime: number;
  underwaterPeriods: { start: number; end: number; depth: number }[];
}

// Correlation Types
export interface CorrelationData {
  symbol: string;
  correlation: number;
  direction: 'DIRECT' | 'INVERSE';
  strength: 'WEAK' | 'MODERATE' | 'STRONG';
  recentMove: number;
  signalImpact: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
}

export interface CorrelationState {
  dxy: CorrelationData;
  us10y: CorrelationData;
  crude: CorrelationData;
  spx: CorrelationData;
  aggregateSignal: number; // -100 to +100
}

// Economic Events
export interface EconomicEvent {
  id: string;
  name: string;
  country: string;
  impact: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  datetime: number;
  forecast: string;
  previous: string;
  actual: string | null;
  volatilityImpact: number;
  directionalBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
}

// System State
export interface SystemState {
  connected: boolean;
  lastUpdate: number;
  latency: number;
  dataQuality: 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR';
  alerts: SystemAlert[];
}

export interface SystemAlert {
  id: string;
  type: 'WARNING' | 'ERROR' | 'INFO';
  message: string;
  timestamp: number;
  resolved: boolean;
}
