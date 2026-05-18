import { OHLCV, BacktestConfig, BacktestResult, BacktestTrade, PerformanceMetrics, RegimePerformance, DrawdownAnalysis, MarketRegime, TradingSession } from './types/market';
import { calculateEMA, calculateRSI, calculateStochastic, calculateBollingerBands, calculateATR } from './indicators';

// ============================================================================
// BACKTESTING FRAMEWORK
// ============================================================================

export interface BacktestSignal {
  entryTime: number;
  entryPrice: number;
  direction: 'LONG' | 'SHORT';
  stopLoss: number;
  takeProfit: number;
  regime: MarketRegime;
  session: TradingSession;
}

class BacktestEngine {
  private equityCurve: { time: number; equity: number }[] = [];
  private trades: BacktestTrade[] = [];
  private drawdownPeriods: { start: number; end: number; depth: number }[] = [];
  private peakEquity = 0;

  // Run complete backtest
  public runBacktest(candles: OHLCV[], config: BacktestConfig): BacktestResult {
    console.log(`Starting backtest: ${new Date(config.startDate).toISOString()} - ${new Date(config.endDate).toISOString()}`);

    this.reset();
    this.equityCurve = [{ time: config.startDate, equity: config.initialCapital }];
    this.peakEquity = config.initialCapital;

    const filteredCandles = candles.filter(c => c.time >= config.startDate && c.time <= config.endDate);
    console.log(`Processing ${filteredCandles.length} candles`);

    const signals = this.generateSignalsForBacktest(filteredCandles, config);

    for (const signal of signals) {
      const trade = this.executeTrade(signal, filteredCandles, config);
      if (trade) {
        this.trades.push(trade);
        this.updateEquity(trade);
      }
    }

    const metrics = this.calculateMetrics(config);
    const regimeAnalysis = this.analyzeRegimePerformance();
    const drawdownAnalysis = this.analyzeDrawdown(config);

    return {
      config,
      equityCurve: this.equityCurve,
      metrics,
      trades: this.trades,
      regimeAnalysis,
      drawdownAnalysis
    };
  }

  private reset(): void {
    this.equityCurve = [];
    this.trades = [];
    this.drawdownPeriods = [];
    this.peakEquity = 0;
  }

  // Generate signals based on strategy
  private generateSignalsForBacktest(
    candles: OHLCV[],
    config: BacktestConfig
  ): BacktestSignal[] {
    const signals: BacktestSignal[] = [];
    const sessionMap = this.getSessionMapper();

    for (let i = 50; i < candles.length - 1; i++) {
      const candleSlice = candles.slice(0, i + 1);
      const currentCandle = candles[i];
      const nextCandle = candles[i + 1];

      const regime = this.detectRegimeForBacktest(candleSlice);
      const signal = this.evaluateSignalConditions(candleSlice, regime);

      if (signal) {
        const atr = calculateATR(candleSlice.slice(-20), 14);
        const atrValue = atr[atr.length > 0 ? atr.length - 1 : 0] || 3;
        const riskDistance = atrValue * 1.5;

        const entryPrice = nextCandle.open; // Enter on next candle open
        const sl = signal.direction === 'LONG' ? entryPrice - riskDistance : entryPrice + riskDistance;
        const tp = signal.direction === 'LONG' ? entryPrice + riskDistance * 2 : entryPrice - riskDistance * 2;

        signals.push({
          entryTime: nextCandle.time,
          entryPrice,
          direction: signal.direction,
          stopLoss: sl,
          takeProfit: tp,
          regime,
          session: sessionMap(new Date(nextCandle.time))
        });
      }
    }

    return signals;
  }

  private detectRegimeForBacktest(candles: OHLCV[]): MarketRegime {
    if (candles.length < 30) return 'RANGE_CONSOLIDATION';

    const closes = candles.map(c => c.close);
    const bb = calculateBollingerBands(closes, 20, 2);
    const atr = calculateATR(candles, 14);

    if (atr.length === 0) return 'RANGE_CONSOLIDATION';

    const atrValue = atr[atr.length - 1];
    const currentPrice = closes[closes.length - 1];
    const avgPrice = closes.reduce((a, b) => a + b, 0) / closes.length;

    const atrPercent = atrValue / currentPrice;

    // Detect compression
    if (bb.width < 0.3 && atrPercent < 0.1) {
      return 'COMPRESSION_PHASE';
    }

    // Detect expansion
    const recentAtr = atr.slice(-10);
    if (recentAtr.length > 1 && atrValue > recentAtr[0] * 1.3) {
      return 'EXPANSION_PHASE';
    }

    // Detect trend
    const ema9 = calculateEMA(closes, 9);
    const ema21 = calculateEMA(closes, 21);
    if (ema9.length > 1 && ema21.length > 1) {
      const trend = ema9[ema9.length - 1] > ema21[ema21.length - 1] ? 1 : -1;
      const stoch = calculateStochastic(candles.slice(-14));

      if (Math.abs(ema9[ema9.length - 1] - ema21[ema21.length - 1]) / avgPrice > 0.001) {
        if (stoch.k > 80 || stoch.k < 20) {
          return 'EXHAUSTION_PHASE';
        }
        return 'TREND_CONTINUATION';
      }
    }

    return 'RANGE_CONSOLIDATION';
  }

  private evaluateSignalConditions(
    candles: OHLCV[],
    regime: MarketRegime
  ): { direction: 'LONG' | 'SHORT' } | null {
    if (regime === 'RANGE_CONSOLIDATION' || regime === 'EXHAUSTION_PHASE') {
      return null; // Skip signals in these regimes
    }

    const closes = candles.map(c => c.close);
    const ema9 = calculateEMA(closes, 9);
    const ema21 = calculateEMA(closes, 21);
    const stoch = calculateStochastic(candles.slice(-14));

    if (ema9.length < 2 || ema21.length < 2) return null;

    const emaBullish = ema9[ema9.length - 1] > ema21[ema21.length - 1];
    const stochOversold = stoch.k < 30;
    const stochOverbought = stoch.k > 70;

    // Long signal
    if (emaBullish && (stochOversold || stoch.divergence === 'BULLISH')) {
      return { direction: 'LONG' };
    }

    // Short signal
    if (!emaBullish && (stochOverbought || stoch.divergence === 'BEARISH')) {
      return { direction: 'SHORT' };
    }

    return null;
  }

  private executeTrade(
    signal: BacktestSignal,
    candles: OHLCV[],
    config: BacktestConfig
  ): BacktestTrade | null {
    // Find candles after signal
    const entryCandles = candles.filter(c => c.time >= signal.entryTime);
    if (entryCandles.length === 0) return null;

    let exitPrice = 0;
    let exitTime = 0;
    let pnl = 0;

    for (const candle of entryCandles) {
      // Check stop loss
      if (signal.direction === 'LONG') {
        if (candle.low <= signal.stopLoss) {
          exitPrice = signal.stopLoss - config.slippageCost;
          exitTime = candle.time;
          break;
        }
        // Check take profit
        if (candle.high >= signal.takeProfit) {
          exitPrice = signal.takeProfit - config.slippageCost;
          exitTime = candle.time;
          break;
        }
      } else {
        if (candle.high >= signal.stopLoss) {
          exitPrice = signal.stopLoss + config.slippageCost;
          exitTime = candle.time;
          break;
        }
        if (candle.low <= signal.takeProfit) {
          exitPrice = signal.takeProfit + config.slippageCost;
          exitTime = candle.time;
          break;
        }
      }
    }

    // If no exit found, use last candle
    if (exitPrice === 0 && entryCandles.length > 0) {
      const lastCandle = entryCandles[entryCandles.length - 1];
      exitPrice = lastCandle.close;
      exitTime = lastCandle.time;
    }

    // Calculate P&L
    const spreadCost = config.spreadCost;
    if (signal.direction === 'LONG') {
      pnl = exitPrice - signal.entryPrice - spreadCost;
    } else {
      pnl = signal.entryPrice - exitPrice - spreadCost;
    }

    const rMultiple = pnl / (signal.entryPrice - signal.stopLoss);

    return {
      id: `BT-${signal.entryTime}`,
      entryTime: signal.entryTime,
      exitTime,
      direction: signal.direction,
      entryPrice: signal.entryPrice + spreadCost / 2,
      exitPrice,
      pnl,
      rMultiple,
      regime: signal.regime,
      session: signal.session
    };
  }

  private updateEquity(trade: BacktestTrade): void {
    const lastEquity = this.equityCurve[this.equityCurve.length - 1].equity;
    const newEquity = lastEquity + trade.pnl;
    this.equityCurve.push({ time: trade.exitTime, equity: newEquity });

    if (newEquity > this.peakEquity) {
      this.peakEquity = newEquity;
    }

    // Track drawdown
    const drawdown = (this.peakEquity - newEquity) / this.peakEquity;
    if (drawdown > 0.01) { // Track if > 1% drawdown
      const lastPeriod = this.drawdownPeriods[this.drawdownPeriods.length - 1];
      if (!lastPeriod || lastPeriod.end > 0) {
        this.drawdownPeriods.push({ start: trade.exitTime, end: 0, depth: drawdown });
      }
    } else if (this.drawdownPeriods.length > 0) {
      const lastPeriod = this.drawdownPeriods[this.drawdownPeriods.length - 1];
      if (lastPeriod.end === 0) {
        lastPeriod.end = trade.exitTime;
        lastPeriod.depth = (this.peakEquity - newEquity) / this.peakEquity;
      }
    }
  }

  private calculateMetrics(config: BacktestConfig): PerformanceMetrics {
    const wins = this.trades.filter(t => t.pnl > 0);
    const losses = this.trades.filter(t => t.pnl <= 0);

    const totalTrades = this.trades.length;
    const winRate = totalTrades > 0 ? wins.length / totalTrades : 0;
    const lossRate = totalTrades > 0 ? losses.length / totalTrades : 0;

    const avgWin = wins.length > 0 ? wins.reduce((sum, t) => sum + t.pnl, 0) / wins.length : 0;
    const avgLoss = losses.length > 0 ? Math.abs(losses.reduce((sum, t) => sum + t.pnl, 0) / losses.length) : 1;
    const expectancy = winRate * avgWin - lossRate * avgLoss;

    const finalEquity = this.equityCurve[this.equityCurve.length - 1]?.equity || config.initialCapital;
    const maxDrawdown = Math.max(...this.drawdownPeriods.map(p => p.depth), 0);
    const profitFactor = avgLoss !== 0 ? (winRate * avgWin) / (lossRate * avgLoss) : 0;

    // Calculate Sharpe-like ratio (simplified)
    const returns = this.equityCurve.slice(1).map((e, i) =>
      (e.equity - this.equityCurve[i].equity) / this.equityCurve[i].equity
    );
    const avgReturn = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
    const stdReturn = returns.length > 1
      ? Math.sqrt(returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / (returns.length - 1))
      : 0;
    const sharpeRatio = stdReturn !== 0 ? (avgReturn / stdReturn) * Math.sqrt(252) : 0;

    // Average hold time
    const avgHoldTime = totalTrades > 0
      ? this.trades.reduce((sum, t) => sum + (t.exitTime - t.entryTime), 0) / totalTrades / 60000
      : 0; // in minutes

    // Average R multiple
    const avgRMultiple = totalTrades > 0
      ? this.trades.reduce((sum, t) => sum + t.rMultiple, 0) / totalTrades
      : 0;

    // Consecutive wins/losses
    let maxConsecutiveWins = 0;
    let maxConsecutiveLosses = 0;
    let currentWins = 0;
    let currentLosses = 0;

    for (const trade of this.trades) {
      if (trade.pnl > 0) {
        currentWins++;
        currentLosses = 0;
        maxConsecutiveWins = Math.max(maxConsecutiveWins, currentWins);
      } else {
        currentLosses++;
        currentWins = 0;
        maxConsecutiveLosses = Math.max(maxConsecutiveLosses, currentLosses);
      }
    }

    return {
      totalTrades,
      winRate,
      lossRate,
      expectancy,
      maxDrawdown,
      profitFactor,
      sharpeRatio,
      avgHoldTime,
      avgRMultiple,
      consecutiveWins: maxConsecutiveWins,
      consecutiveLosses: maxConsecutiveLosses
    };
  }

  private analyzeRegimePerformance(): RegimePerformance[] {
    const regimes: MarketRegime[] = [
      'TREND_CONTINUATION', 'RANGE_CONSOLIDATION', 'COMPRESSION_PHASE',
      'EXPANSION_PHASE', 'EXHAUSTION_PHASE'
    ];

    return regimes.map(regime => {
      const regimeTrades = this.trades.filter(t => t.regime === regime);
      const wins = regimeTrades.filter(t => t.pnl > 0);
      const losses = regimeTrades.filter(t => t.pnl <= 0);

      const avgRR = regimeTrades.length > 0
        ? regimeTrades.reduce((sum, t) => sum + t.rMultiple, 0) / regimeTrades.length
        : 0;

      return {
        regime,
        trades: regimeTrades.length,
        winRate: regimeTrades.length > 0 ? wins.length / regimeTrades.length : 0,
        expectancy: regimeTrades.length > 0
          ? regimeTrades.reduce((sum, t) => sum + t.pnl, 0) / regimeTrades.length
          : 0,
        avgRR
      };
    });
  }

  private analyzeDrawdown(config: BacktestConfig): DrawdownAnalysis {
    const maxDrawdown = Math.max(...this.drawdownPeriods.map(p => p.depth), 0);

    let maxDuration = 0;
    for (const period of this.drawdownPeriods) {
      const duration = (period.end - period.start) / 60000; // in minutes
      maxDuration = Math.max(maxDuration, duration);
    }

    // Recovery time (simplified - assume immediate recovery)
    const recoveryTime = 0;

    return {
      maxDrawdown,
      maxDrawdownDuration: maxDuration,
      recoveryTime,
      underwaterPeriods: this.drawdownPeriods
    };
  }

  private getSessionMapper(): (date: Date) => TradingSession {
    return (date: Date): TradingSession => {
      const hour = date.getUTCHours();
      const day = date.getUTCDay();

      if (day === 0 || day === 6) return 'CLOSED';
      if (hour >= 22 || hour < 7) return 'ASIAN';
      if (hour >= 7 && hour < 12) return 'LONDON';
      if (hour >= 12 && hour < 20) return 'NY';
      return 'OVERLAP';
    };
  }

  // Walk-forward analysis
  public runWalkForward(
    candles: OHLCV[],
    trainPeriod: number,
    testPeriod: number,
    config: BacktestConfig
  ): BacktestResult[] {
    const results: BacktestResult[] = [];
    const step = testPeriod;

    for (let i = 0; i < candles.length - trainPeriod - testPeriod; i += step) {
      const trainStart = candles[i].time;
      const trainEnd = candles[i + trainPeriod].time;
      const testStart = trainEnd;
      const testEnd = Math.min(candles[i + trainPeriod + testPeriod]?.time || testStart, candles[candles.length - 1].time);

      const trainCandles = candles.filter(c => c.time >= trainStart && c.time < trainEnd);
      const testCandles = candles.filter(c => c.time >= testStart && c.time < testEnd);

      if (trainCandles.length > 100 && testCandles.length > 50) {
        const result = this.runBacktest(testCandles, {
          ...config,
          startDate: testStart,
          endDate: testEnd
        });
        results.push(result);
      }
    }

    return results;
  }

  // Monte Carlo simulation
  public runMonteCarlo(
    trades: BacktestTrade[],
    iterations: number = 1000,
    initialCapital: number = 10000
  ): {
    best: number;
    worst: number;
    median: number;
    stdDev: number;
    percentiles: { p10: number; p25: number; p75: number; p90: number };
  } {
    const finalEquities: number[] = [];

    for (let i = 0; i < iterations; i++) {
      let equity = initialCapital;

      // Randomly shuffle trades
      const shuffled = [...trades].sort(() => Math.random() - 0.5);

      for (const trade of shuffled) {
        equity += trade.pnl * (initialCapital / 10000); // Scale to initial capital
      }

      finalEquities.push(equity);
    }

    finalEquities.sort((a, b) => a - b);

    const mean = finalEquities.reduce((a, b) => a + b, 0) / finalEquities.length;
    const variance = finalEquities.reduce((sum, e) => sum + Math.pow(e - mean, 2), 0) / finalEquities.length;

    return {
      best: finalEquities[finalEquities.length - 1],
      worst: finalEquities[0],
      median: finalEquities[Math.floor(finalEquities.length / 2)],
      stdDev: Math.sqrt(variance),
      percentiles: {
        p10: finalEquities[Math.floor(finalEquities.length * 0.1)],
        p25: finalEquities[Math.floor(finalEquities.length * 0.25)],
        p75: finalEquities[Math.floor(finalEquities.length * 0.75)],
        p90: finalEquities[Math.floor(finalEquities.length * 0.9)]
      }
    };
  }
}

export const backtestEngine = new BacktestEngine();
export default backtestEngine;
