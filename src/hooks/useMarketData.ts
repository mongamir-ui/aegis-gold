'use client';

import { useEffect, useRef, useCallback } from 'react';
import { useAppStore } from '@/lib/store';
import { wsService } from '@/lib/websocket';
import { Timeframe } from '@/lib/types/market';

export function useMarketData() {
  const {
    setConnected,
    setSimulating,
    setMarketState,
    setCandles,
    addCandle,
    setActiveSignals,
    setCurrentSignal,
    setAIConfidence,
    setCorrelationState,
    setRiskState,
    setSystemHealth,
    setLastUpdate,
    marketState
  } = useAppStore();

  const isInitialized = useRef(false);
  const unsubscribesRef = useRef<(() => void)[]>([]);

  // Connect to backend WebSocket
  useEffect(() => {
    if (isInitialized.current) return;
    isInitialized.current = true;

    // Set simulating mode (backend will indicate real connection status)
    setSimulating(true);

    const connect = async () => {
      try {
        await wsService.connect();
        setConnected(true);

        // Subscribe to market data room
        wsService.subscribe('market');

        // Register message handlers
        const handlers: Array<{ type: string; handler: (data: any) => void }> = [
          {
            type: 'tick',
            handler: (data) => {
              // Backend sends: { symbol, bid, ask, spread, time }
              setMarketState({
                symbol: data.symbol || 'XAUUSD',
                price: {
                  symbol: 'XAUUSD',
                  bid: data.bid,
                  ask: data.ask,
                  spread: data.spread,
                  change: 0,
                  changePercent: 0,
                  timestamp: data.time
                },
                regime: data.regime || 'RANGE_CONSOLIDATION',
                session: data.session || 'ASIAN',
                volatility: data.volatility || { atr: 0, atrPercent: 0, bollingerWidth: 0, squeeze: false, expansion: 'NORMAL', score: 50 },
                htfBias: data.htfBias || { direction: 'NEUTRAL', strength: 0, alignedTimeframes: [], keyLevels: [] },
                momentum: data.momentum || { direction: 'neutral', strength: 0 }
              });
              setLastUpdate(Date.now());
            }
          },
          {
            type: 'market_state',
            handler: (data) => {
              // Backend sends price object directly, not nested
              setMarketState({
                symbol: data.price?.symbol || 'XAUUSD',
                price: data.price || {
                  symbol: 'XAUUSD',
                  bid: data.bid || 0,
                  ask: data.ask || 0,
                  spread: data.spread || 0.3,
                  change: data.change || 0,
                  changePercent: data.changePercent || 0,
                  timestamp: data.timestamp || Date.now()
                },
                regime: data.regime || data.volatility_score ? 'RANGE_CONSOLIDATION' : 'RANGE_CONSOLIDATION',
                session: data.session || 'ASIAN',
                volatility: {
                  atr: data.atr || 0,
                  atrPercent: data.atr_percent || 0,
                  bollingerWidth: 0,
                  squeeze: false,
                  expansion: 'NORMAL',
                  score: data.volatility_score || 50
                },
                htfBias: {
                  direction: (data.htf_bias as any) || 'NEUTRAL',
                  strength: 0,
                  alignedTimeframes: [],
                  keyLevels: []
                },
                momentum: data.momentum || { direction: 'neutral', strength: 0 }
              });
              setLastUpdate(Date.now());
            }
          },
          {
            type: 'candle',
            handler: (data) => {
              if (data.timeframe && data.candle) {
                addCandle(data.timeframe as Timeframe, data.candle);
                setLastUpdate(Date.now());
              }
            }
          },
          {
            type: 'candles_snapshot',
            handler: (data) => {
              if (data.timeframe && data.candles) {
                setCandles(data.timeframe as Timeframe, data.candles);
                setLastUpdate(Date.now());
              }
            }
          },
          {
            type: 'signal',
            handler: (data) => {
              // Backend sends signal data directly (not wrapped)
              const signal = data.signal || data;
              if (signal && signal.id) {
                setActiveSignals([signal]);
                setCurrentSignal(signal);
              } else if (Array.isArray(data.signals)) {
                setActiveSignals(data.signals);
              }
              setLastUpdate(Date.now());
            }
          },
          {
            type: 'ai_confidence',
            handler: (data) => {
              if (data.confidence) {
                setAIConfidence(data.confidence);
              }
              setLastUpdate(Date.now());
            }
          },
          {
            type: 'correlation_state',
            handler: (data) => {
              if (data.correlations) {
                setCorrelationState(data.correlations);
              }
              setLastUpdate(Date.now());
            }
          },
          {
            type: 'risk_state',
            handler: (data) => {
              if (data.risk) {
                setRiskState(data.risk);
              }
              setLastUpdate(Date.now());
            }
          },
          {
            type: 'system_health',
            handler: (data) => {
              setSystemHealth({
                connected: data.connected ?? true,
                derivConnected: data.derivConnected ?? false,
                connections: data.connections ?? 1,
                candlesGenerated: data.candlesGenerated ?? 0,
                signalsGenerated: data.signalsGenerated ?? 0
              });
            }
          },
          {
            type: 'heartbeat',
            handler: (data) => {
              setLastUpdate(Date.now());
            }
          }
        ];

        // Register all handlers and store unsubscribe functions
        handlers.forEach(({ type, handler }) => {
          const unsub = wsService.on(type, handler);
          unsubscribesRef.current.push(unsub);
        });

        // Connection handlers
        const unsubConnect = wsService.onConnect(() => {
          setConnected(true);
          setSimulating(false);
        });
        unsubscribesRef.current.push(unsubConnect);

        const unsubDisconnect = wsService.onDisconnect(() => {
          setConnected(false);
          setSimulating(true);
        });
        unsubscribesRef.current.push(unsubDisconnect);

      } catch (error) {
        console.error('Failed to connect to backend:', error);
        setConnected(false);
        setSimulating(true);
      }
    };

    connect();

    // Cleanup on unmount
    return () => {
      unsubscribesRef.current.forEach(unsub => unsub());
      unsubscribesRef.current = [];
      wsService.disconnect();
    };
  }, [
    setConnected,
    setSimulating,
    setMarketState,
    setCandles,
    addCandle,
    setActiveSignals,
    setCurrentSignal,
    setAIConfidence,
    setCorrelationState,
    setRiskState,
    setSystemHealth,
    setLastUpdate
  ]);

  return {
    marketState,
    // Methods to request data from backend
    requestCandles: useCallback((timeframe: Timeframe) => {
      wsService.send({ type: 'request_candles', timeframe });
    }, []),
    requestIndicators: useCallback((timeframe: Timeframe) => {
      wsService.send({ type: 'request_indicators', timeframe });
    }, []),
    requestSignals: useCallback(() => {
      wsService.send({ type: 'request_signals' });
    }, []),
    isConnected: wsService.isConnected
  };
}

export function useIndicatorData(timeframe: Timeframe) {
  const { candles } = useAppStore();

  // Request indicators when timeframe changes
  useEffect(() => {
    wsService.send({ type: 'request_indicators', timeframe });
  }, [timeframe]);

  const getEMAValues = useCallback(() => {
    wsService.send({ type: 'request_indicators', timeframe });
    return [];
  }, [timeframe]);

  const getStochastic = useCallback(() => {
    wsService.send({ type: 'request_indicators', timeframe });
    return null;
  }, [timeframe]);

  const getBollingerBands = useCallback(() => {
    wsService.send({ type: 'request_indicators', timeframe });
    return null;
  }, [timeframe]);

  const getFibonacciLevels = useCallback(() => {
    wsService.send({ type: 'request_indicators', timeframe });
    return null;
  }, [timeframe]);

  return {
    candles: candles.get(timeframe) || [],
    getEMAValues,
    getStochastic,
    getBollingerBands,
    getFibonacciLevels
  };
}

export function useSignalGeneration() {
  const { addSignal, setCurrentSignal } = useAppStore();

  const generateNewSignal = useCallback(() => {
    wsService.send({ type: 'request_signal' });
  }, [addSignal, setCurrentSignal]);

  const analyzeCurrentSetup = useCallback(() => {
    wsService.send({ type: 'request_analysis' });
  }, []);

  const scoreSetup = useCallback(() => {
    wsService.send({ type: 'request_scoring' });
  }, []);

  return {
    generateNewSignal,
    analyzeCurrentSetup,
    scoreSetup
  };
}

export function useBacktest() {
  const { addBacktestResult, setPerformanceMetrics } = useAppStore();

  const runQuickBacktest = useCallback((startDate: number, endDate: number) => {
    wsService.send({
      type: 'request_backtest',
      startDate,
      endDate,
      initialCapital: 10000,
      riskPerTrade: 1,
      spreadCost: 0.3,
      slippageCost: 0.1,
      commission: 0
    });
  }, [addBacktestResult, setPerformanceMetrics]);

  return {
    runQuickBacktest
  };
}

export function useRiskManagement() {
  const { riskState } = useAppStore();

  const canTrade = useCallback(() => {
    return riskState?.canTrade ?? false;
  }, [riskState]);

  const checkInvalidation = useCallback((signalId: string) => {
    wsService.send({ type: 'check_invalidation', signalId });
  }, []);

  const updateRiskState = useCallback((pnl: number) => {
    wsService.send({ type: 'update_risk', pnl });
  }, []);

  return {
    riskState,
    canTrade,
    checkInvalidation,
    updateRiskState
  };
}

export function useSessionData() {
  const { correlationState } = useAppStore();

  return {
    currentSession: correlationState?.currentSession || 'ASIAN',
    correlationState
  };
}
