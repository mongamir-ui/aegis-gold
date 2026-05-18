import { create } from 'zustand';
import {
  MarketState,
  Signal,
  PerformanceMetrics,
  RegimePerformance,
  BacktestResult,
  OHLCV,
  Timeframe,
  AIConfidence,
  RiskState,
  CorrelationState
} from '@/lib/types/market';

interface AppState {
  // Connection State
  isConnected: boolean;
  isSimulating: boolean;
  lastUpdate: number;

  // Market Data
  marketState: MarketState | null;
  candles: Map<Timeframe, OHLCV[]>;
  selectedTimeframe: Timeframe;

  // Signals
  activeSignals: Signal[];
  signalHistory: Signal[];
  currentSignal: Signal | null;

  // AI
  aiConfidence: AIConfidence | null;

  // Analytics
  performanceMetrics: PerformanceMetrics | null;
  regimePerformance: RegimePerformance[];
  backtestResults: BacktestResult[];

  // Risk
  riskState: RiskState | null;

  // Correlations
  correlationState: CorrelationState | null;

  // System
  systemHealth: {
    connected: boolean;
    derivConnected: boolean;
    connections: number;
    candlesGenerated: number;
    signalsGenerated: number;
  };

  // UI State
  activeTab: 'dashboard' | 'signals' | 'chart' | 'analytics';
  isLoading: boolean;
  error: string | null;

  // Actions
  setConnected: (connected: boolean) => void;
  setSimulating: (simulating: boolean) => void;
  setMarketState: (state: MarketState | null) => void;
  updatePrice: (price: { bid: number; ask: number; spread: number; change: number; changePercent: number; timestamp: number }) => void;
  setCandles: (timeframe: Timeframe, candles: OHLCV[]) => void;
  addCandle: (timeframe: Timeframe, candle: OHLCV) => void;
  setSelectedTimeframe: (timeframe: Timeframe) => void;
  setActiveSignals: (signals: Signal[]) => void;
  addSignal: (signal: Signal) => void;
  updateSignal: (signal: Signal) => void;
  removeSignal: (id: string) => void;
  setSignalHistory: (signals: Signal[]) => void;
  setCurrentSignal: (signal: Signal | null) => void;
  setAIConfidence: (confidence: AIConfidence | null) => void;
  setPerformanceMetrics: (metrics: PerformanceMetrics | null) => void;
  setRegimePerformance: (performance: RegimePerformance[]) => void;
  addBacktestResult: (result: BacktestResult) => void;
  setRiskState: (state: RiskState | null) => void;
  setCorrelationState: (state: CorrelationState | null) => void;
  setSystemHealth: (health: Partial<AppState['systemHealth']>) => void;
  setActiveTab: (tab: 'dashboard' | 'signals' | 'chart' | 'analytics') => void;
  setIsLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setLastUpdate: (timestamp: number) => void;
}

export const useAppStore = create<AppState>((set) => ({
  // Initial State
  isConnected: false,
  isSimulating: true,
  lastUpdate: 0,
  marketState: null,
  candles: new Map(),
  selectedTimeframe: 'M15',
  activeSignals: [],
  signalHistory: [],
  currentSignal: null,
  aiConfidence: null,
  performanceMetrics: null,
  regimePerformance: [],
  backtestResults: [],
  riskState: null,
  correlationState: null,
  systemHealth: {
    connected: false,
    derivConnected: false,
    connections: 0,
    candlesGenerated: 0,
    signalsGenerated: 0
  },
  activeTab: 'dashboard',
  isLoading: false,
  error: null,

  // Actions
  setConnected: (connected) => set({ isConnected: connected }),
  setSimulating: (simulating) => set({ isSimulating: simulating }),
  setMarketState: (state) => set({ marketState: state, lastUpdate: Date.now() }),

  updatePrice: (price) => set((s) => ({
    marketState: s.marketState ? {
      ...s.marketState,
      price: {
        ...s.marketState.price,
        bid: price.bid,
        ask: price.ask,
        spread: price.spread,
        change: price.change,
        changePercent: price.changePercent,
        timestamp: price.timestamp
      }
    } : null,
    lastUpdate: Date.now()
  })),

  setCandles: (timeframe, candles) => set((s) => {
    const newCandles = new Map(s.candles);
    newCandles.set(timeframe, candles);
    return { candles: newCandles };
  }),

  addCandle: (timeframe, candle) => set((s) => {
    const existing = s.candles.get(timeframe) || [];
    const newCandles = [...existing, candle];
    if (newCandles.length > 200) newCandles.shift();

    const newMap = new Map(s.candles);
    newMap.set(timeframe, newCandles);
    return { candles: newMap };
  }),

  setSelectedTimeframe: (timeframe) => set({ selectedTimeframe: timeframe }),

  setActiveSignals: (signals) => set({ activeSignals: signals }),

  addSignal: (signal) => set((s) => ({
    activeSignals: [...s.activeSignals, signal]
  })),

  updateSignal: (signal) => set((s) => ({
    activeSignals: s.activeSignals.map((sig) =>
      sig.id === signal.id ? signal : sig
    ),
    currentSignal: s.currentSignal?.id === signal.id ? signal : s.currentSignal
  })),

  removeSignal: (id) => set((s) => ({
    activeSignals: s.activeSignals.filter((sig) => sig.id !== id),
    currentSignal: s.currentSignal?.id === id ? null : s.currentSignal
  })),

  setSignalHistory: (signals) => set({ signalHistory: signals }),

  setCurrentSignal: (signal) => set({ currentSignal: signal }),

  setAIConfidence: (confidence) => set({ aiConfidence: confidence }),

  setPerformanceMetrics: (metrics) => set({ performanceMetrics: metrics }),

  setRegimePerformance: (performance) => set({ regimePerformance: performance }),

  addBacktestResult: (result) => set((s) => ({
    backtestResults: [...s.backtestResults, result]
  })),

  setRiskState: (state) => set({ riskState: state }),

  setCorrelationState: (state) => set({ correlationState: state }),

  setSystemHealth: (health) => set((s) => ({
    systemHealth: { ...s.systemHealth, ...health }
  })),

  setActiveTab: (tab) => set({ activeTab: tab }),

  setIsLoading: (loading) => set({ isLoading: loading }),

  setError: (error) => set({ error }),

  setLastUpdate: (timestamp) => set({ lastUpdate: timestamp })
}));
