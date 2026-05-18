import {
  Signal,
  SignalDirection,
  SignalReasoning,
  SignalScoring,
  MarketRegime,
  OHLCV,
  Timeframe,
  AIConfidence,
  RiskParameters,
  RiskState
} from './types/market';
import { marketEngine } from './marketEngine';
import { calculateEMA, calculateRSI, calculateStochastic, calculateBollingerBands, calculateATR, calculateFibonacciLevels } from './indicators';

// ============================================================================
// SIGNAL GENERATION ENGINE
// ============================================================================

export interface SignalGenerationContext {
  htfBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  regime: MarketRegime;
  emaAlignment: 'BULL_STACK' | 'BEAR_STACK' | 'MIXED';
  stochasticSignal: 'OVERBOUGHT' | 'OVERSOLD' | 'NEUTRAL';
  stochasticK: number;
  stochasticDivergence: 'BULLISH' | 'BEARISH' | 'NONE';
  bollingerSqueeze: boolean;
  atrExpansion: 'CONTRACTION' | 'NORMAL' | 'EXPANSION';
  session: string;
  volatility: number;
  fibConfluence: number;
  momentumScore: number;
  volumeConfirm: boolean;
}

class SignalEngine {
  private activeSignals: Map<string, Signal> = new Map();
  private signalHistory: Signal[] = [];
  private riskState: RiskState = {
    currentDrawdown: 0,
    dailyPnL: 0,
    activePositions: 0,
    canOpenPosition: true,
    cooldownActive: false,
    cooldownEndTime: null
  };

  private riskParams: RiskParameters = {
    riskPerTrade: 1,
    dailyLossCap: 3,
    maxPositions: 3,
    spreadThreshold: 0.5,
    minRR: 1.5
  };

  // Analyze market context for signal generation
  public analyzeContext(): SignalGenerationContext {
    const m15Candles = marketEngine.getCandles('M15');
    const h1Candles = marketEngine.getCandles('H1');
    const m5Candles = marketEngine.getCandles('M5');
    const marketState = marketEngine.getMarketState();

    const closes = m15Candles.map(c => c.close);
    const rsi = calculateRSI(closes, 14);
    const stochastic = calculateStochastic(m15Candles.slice(-14));
    const bb = calculateBollingerBands(closes, 20, 2);
    const atr = calculateATR(m15Candles, 14);
    const fibLevels = calculateFibonacciLevels(m15Candles);
    const emaStack = { alignment: marketState.htfBias.direction === 'BULLISH' ? 'BULL_STACK' : marketState.htfBias.direction === 'BEARISH' ? 'BEAR_STACK' : 'MIXED' };

    // Calculate momentum score
    const momentumScore = this.calculateMomentumScore(m15Candles, h1Candles);

    // Calculate Fibonacci confluence
    const fibConfluence = this.calculateFibConfluence(closes, fibLevels);

    // Volume confirmation
    const avgVolume = m15Candles.slice(-20).reduce((sum, c) => sum + c.volume, 0) / 20;
    const currentVolume = m15Candles[m15Candles.length - 1]?.volume || 0;
    const volumeConfirm = currentVolume > avgVolume * 1.2;

    return {
      htfBias: marketState.htfBias.direction,
      regime: marketState.regime,
      emaAlignment: emaStack.alignment,
      stochasticSignal: stochastic.signal,
      stochasticK: stochastic.k,
      stochasticDivergence: stochastic.divergence,
      bollingerSqueeze: bb.width < 0.5,
      atrExpansion: marketState.volatility.expansion,
      session: marketState.session,
      volatility: marketState.volatility.score,
      fibConfluence,
      momentumScore,
      volumeConfirm
    };
  }

  private calculateMomentumScore(m15: OHLCV[], h1: OHLCV[]): number {
    if (m15.length < 20 || h1.length < 20) return 50;

    // M15 momentum
    const m15Change = ((m15[m15.length - 1].close - m15[m15.length - 5].close) / m15[m15.length - 5].close) * 100;
    // H1 momentum
    const h1Change = ((h1[h1.length - 1].close - h1[h1.length - 5].close) / h1[h1.length - 5].close) * 100;

    // RSI
    const rsi = calculateRSI(m15.map(c => c.close), 14);
    const rsiValue = rsi[rsi.length - 1] || 50;

    // Combine into momentum score (0-100)
    const momentum = ((m15Change * 2 + h1Change) / 3) * 10 + (rsiValue > 50 ? rsiValue : 100 - rsiValue);

    return Math.min(100, Math.max(0, momentum));
  }

  private calculateFibConfluence(closes: number[], fibLevels: { level: number; price: number }[]): number {
    if (fibLevels.length === 0) return 0;

    const currentPrice = closes[closes.length - 1];
    let confluence = 0;
    const tolerance = currentPrice * 0.002; // 0.2% tolerance

    for (const fib of fibLevels) {
      if (Math.abs(currentPrice - fib.price) < tolerance) {
        confluence += 10;
      }
    }

    return Math.min(100, confluence);
  }

  // Generate scoring components
  public calculateSignalScoring(context: SignalGenerationContext): SignalScoring {
    // HTF Trend Alignment (25%)
    let htfTrendAlignment = 0;
    if (context.htfBias === 'BULLISH') htfTrendAlignment = 100;
    else if (context.htfBias === 'BEARISH') htfTrendAlignment = 0;
    else htfTrendAlignment = 50;

    // EMA Structure (15%)
    let emaStructure = 50;
    if (context.emaAlignment === 'BULL_STACK') emaStructure = 100;
    else if (context.emaAlignment === 'BEAR_STACK') emaStructure = 0;
    // Partial credit for mixed alignment based on momentum
    else emaStructure = context.momentumScore;

    // Fibonacci Confluence (15%)
    const fibonacciConfluence = context.fibConfluence;

    // Momentum Confirmation (15%)
    let momentumConfirmation = context.momentumScore;
    if (context.stochasticDivergence === 'BULLISH') momentumConfirmation += 20;
    if (context.stochasticDivergence === 'BEARISH') momentumConfirmation -= 20;
    momentumConfirmation = Math.min(100, Math.max(0, momentumConfirmation));

    // Volatility Quality (10%)
    let volatilityQuality = 50;
    if (context.atrExpansion === 'EXPANSION') volatilityQuality = 80;
    else if (context.atrExpansion === 'CONTRACTION') volatilityQuality = 30;
    if (context.bollingerSqueeze) volatilityQuality += 15; // Squeeze often precedes expansion

    // Session Quality (10%)
    let sessionQuality = 50;
    if (context.session === 'OVERLAP') sessionQuality = 90;
    else if (context.session === 'LONDON' || context.session === 'NY') sessionQuality = 80;
    else if (context.session === 'ASIAN') sessionQuality = 40;

    // Risk-to-Reward (10%)
    let riskReward = 70;
    if (context.regime === 'COMPRESSION_PHASE') riskReward += 20; // Better R:R after squeeze

    // Calculate total
    const total =
      htfTrendAlignment * 0.25 +
      emaStructure * 0.15 +
      fibonacciConfluence * 0.15 +
      momentumConfirmation * 0.15 +
      volatilityQuality * 0.10 +
      sessionQuality * 0.10 +
      riskReward * 0.10;

    return {
      htfTrendAlignment,
      emaStructure,
      fibonacciConfluence,
      momentumConfirmation,
      volatilityQuality,
      sessionQuality,
      riskReward,
      total: Math.round(total)
    };
  }

  // Determine signal direction
  public determineSignalDirection(context: SignalGenerationContext): SignalDirection | null {
    const { htfBias, regime, emaAlignment, stochasticSignal, stochasticDivergence, momentumScore } = context;

    // Long signal conditions
    const longConditions =
      htfBias === 'BULLISH' &&
      (emaAlignment === 'BULL_STACK' || momentumScore > 60) &&
      (stochasticSignal === 'OVERSOLD' || stochasticDivergence === 'BULLISH') &&
      !['EXHAUSTION_PHASE', 'RANGE_CONSOLIDATION'].includes(regime);

    // Short signal conditions
    const shortConditions =
      htfBias === 'BEARISH' &&
      (emaAlignment === 'BEAR_STACK' || momentumScore < 40) &&
      (stochasticSignal === 'OVERBOUGHT' || stochasticDivergence === 'BEARISH') &&
      !['EXHAUSTION_PHASE', 'RANGE_CONSOLIDATION'].includes(regime);

    // Watchlist conditions (potential but not confirmed)
    const watchlistConditions =
      (regime === 'COMPRESSION_PHASE' || context.bollingerSqueeze) &&
      momentumScore > 30 &&
      momentumScore < 70;

    if (longConditions) return 'LONG';
    if (shortConditions) return 'SHORT';
    if (watchlistConditions) return 'WATCHLIST';

    return null;
  }

  // Calculate entry, stop loss, and take profit levels
  public calculateTradeLevels(
    direction: SignalDirection,
    context: SignalGenerationContext,
    scoring: SignalScoring
  ): { entry: number; stopLoss: number; takeProfits: { level: number; percent: number }[] } | null {
    const marketState = marketEngine.getMarketState();
    const currentPrice = marketState.price.bid;
    const atr = marketEngine.getVolatility()?.atr || 3;

    // Dynamic ATR multiplier based on regime
    let atrMultiplier = 1.5;
    if (context.regime === 'EXPANSION_PHASE') atrMultiplier = 2.0;
    if (context.regime === 'COMPRESSION_PHASE') atrMultiplier = 1.2;

    const slDistance = atr * atrMultiplier;
    const tp1Distance = slDistance * 1.5; // R:R 1.5
    const tp2Distance = slDistance * 2.5; // R:R 2.5
    const tp3Distance = slDistance * 4.0; // R:R 4.0

    if (direction === 'LONG') {
      return {
        entry: currentPrice,
        stopLoss: currentPrice - slDistance,
        takeProfits: [
          { level: currentPrice + tp1Distance, percent: 1.5 },
          { level: currentPrice + tp2Distance, percent: 2.5 },
          { level: currentPrice + tp3Distance, percent: 4.0 }
        ]
      };
    } else if (direction === 'SHORT') {
      return {
        entry: currentPrice,
        stopLoss: currentPrice + slDistance,
        takeProfits: [
          { level: currentPrice - tp1Distance, percent: 1.5 },
          { level: currentPrice - tp2Distance, percent: 2.5 },
          { level: currentPrice - tp3Distance, percent: 4.0 }
        ]
      };
    }

    return null;
  }

  // Generate signal reasoning
  public generateSignalReasoning(
    direction: SignalDirection,
    context: SignalGenerationContext,
    scoring: SignalScoring
  ): SignalReasoning {
    const indicators = [];
    let primary = '';
    const supporting: string[] = [];
    const riskFactors: string[] = [];

    // HTF Bias
    indicators.push({
      name: 'HTF Trend',
      contribution: 25,
      state: `H4/D1 showing ${context.htfBias} bias`,
      direction: context.htfBias as 'BULLISH' | 'BEARISH' | 'NEUTRAL'
    });
    if (context.htfBias === 'BULLISH') {
      primary = 'Higher timeframe confirming bullish momentum';
      supporting.push('D1/H4 trend aligned with entry direction');
    } else {
      primary = 'Higher timeframe confirming bearish momentum';
      supporting.push('D1/H4 trend aligned with entry direction');
    }

    // EMA Stack
    indicators.push({
      name: 'EMA Stack',
      contribution: 15,
      state: `${context.emaAlignment.replace('_', ' ')} alignment`,
      direction: context.emaAlignment === 'BULL_STACK' ? 'BULLISH' :
                context.emaAlignment === 'BEAR_STACK' ? 'BEARISH' : 'NEUTRAL'
    });
    supporting.push(`${context.emaAlignment.replace('_', ' ')} EMAs providing dynamic support/resistance`);

    // Stochastic
    indicators.push({
      name: 'Stochastic',
      contribution: 15,
      state: `${context.stochasticSignal} (${context.stochasticK.toFixed(1)})`,
      direction: context.stochasticSignal === 'OVERSOLD' ? 'BULLISH' :
                context.stochasticSignal === 'OVERBOUGHT' ? 'BEARISH' : 'NEUTRAL'
    });
    if (context.stochasticSignal === 'OVERSOLD' || context.stochasticDivergence === 'BULLISH') {
      supporting.push('Stochastic indicating oversold conditions with potential bounce');
    }

    // Bollinger Bands
    indicators.push({
      name: 'Bollinger Bands',
      contribution: 10,
      state: context.bollingerSqueeze ? 'SQUEEZE detected' : 'Normal width',
      direction: context.bollingerSqueeze ? 'NEUTRAL' : 'NEUTRAL'
    });
    if (context.bollingerSqueeze) {
      supporting.push('Bollinger squeeze detected - potential volatility expansion incoming');
      riskFactors.push('False breakout possible during squeeze release');
    }

    // ATR/Volatility
    indicators.push({
      name: 'ATR/Volatility',
      contribution: 10,
      state: `${context.atrExpansion} volatility regime`,
      direction: context.atrExpansion === 'EXPANSION' ? 'BULLISH' :
                context.atrExpansion === 'CONTRACTION' ? 'BEARISH' : 'NEUTRAL'
    });
    if (context.atrExpansion === 'CONTRACTION') {
      riskFactors.push('Low volatility may lead to false breakouts');
    }

    // Session
    indicators.push({
      name: 'Session',
      contribution: 10,
      state: `${context.session} session active`,
      direction: context.session === 'OVERLAP' || context.session === 'LONDON' || context.session === 'NY' ? 'BULLISH' : 'NEUTRAL'
    });
    supporting.push(`${context.session} session providing ${context.session === 'OVERLAP' ? 'high' : context.session === 'ASIAN' ? 'lower' : 'good'} liquidity`);

    // Risk factors
    if (context.regime === 'EXHAUSTION_PHASE') {
      riskFactors.push('Regime showing exhaustion - reversal risk elevated');
    }
    if (context.momentumScore > 80 || context.momentumScore < 20) {
      riskFactors.push('Extreme momentum readings - correction possible');
    }

    // Calculate confluence
    const confluence = Math.round(scoring.total / 10);

    return {
      primary,
      supporting,
      indicators,
      riskFactors,
      confluence
    };
  }

  // Generate complete signal
  public generateSignal(): Signal | null {
    const context = this.analyzeContext();
    const direction = this.determineSignalDirection(context);

    if (!direction || direction === 'WATCHLIST') {
      return null;
    }

    // Check risk management constraints
    if (!this.canOpenPosition()) {
      return null;
    }

    const scoring = this.calculateSignalScoring(context);
    const levels = this.calculateTradeLevels(direction, context, scoring);

    if (!levels) return null;

    // Generate AI confidence
    const aiConfidence = this.calculateAIConfidence(context, scoring);

    // Generate reasoning
    const reasoning = this.generateSignalReasoning(direction, context, scoring);

    // Calculate R:R
    const riskDistance = Math.abs(levels.entry - levels.stopLoss);
    const rewardDistance = Math.abs(levels.takeProfits[0].level - levels.entry);
    const riskReward = rewardDistance / riskDistance;

    if (riskReward < this.riskParams.minRR) {
      return null;
    }

    const signal: Signal = {
      id: `SIG-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      direction,
      symbol: 'XAUUSD',
      entryZone: { min: levels.entry - 0.5, max: levels.entry + 0.5 },
      stopLoss: levels.stopLoss,
      takeProfits: levels.takeProfits,
      riskReward: Math.round(riskReward * 10) / 10,
      probabilityScore: scoring.total,
      aiConfidence: aiConfidence.score,
      timeframeAlignment: ['D1', 'H4', 'H1', 'M15', 'M5'],
      regime: context.regime,
      volatilityCondition: context.atrExpansion,
      invalidationLevel: direction === 'LONG'
        ? levels.entry - riskDistance * 0.5 // Invalidate if price drops below entry - half risk
        : levels.entry + riskDistance * 0.5,
      reasoning,
      timestamp: Date.now(),
      expiresAt: Date.now() + (direction === 'LONG' ? 3600000 : 3600000), // 1 hour
      status: 'ACTIVE'
    };

    // Add to active signals
    this.activeSignals.set(signal.id, signal);

    // Auto-expire after 1 hour
    setTimeout(() => {
      if (this.activeSignals.has(signal.id)) {
        const s = this.activeSignals.get(signal.id)!;
        if (s.status === 'ACTIVE') {
          s.status = 'EXPIRED';
        }
      }
    }, 3600000);

    return signal;
  }

  // Calculate AI confidence score
  public calculateAIConfidence(context: SignalGenerationContext, scoring: SignalScoring): AIConfidence {
    const features = {
      emaAlignment: context.emaAlignment === 'BULL_STACK' || context.emaAlignment === 'BEAR_STACK',
      bollingerExpansion: !context.bollingerSqueeze && context.atrExpansion !== 'CONTRACTION',
      atrExpansion: context.atrExpansion === 'EXPANSION',
      stochasticConfirm: context.stochasticSignal !== 'NEUTRAL' || context.stochasticDivergence !== 'NONE',
      volumeConfirm: context.volumeConfirm,
      sessionConfirm: ['LONDON', 'NY', 'OVERLAP'].includes(context.session),
      correlationConfirm: true // Would integrate with correlation engine
    };

    const confirmations = Object.values(features).filter(Boolean).length;
    const featureScore = (confirmations / 7) * 50;

    // Combine scoring with feature analysis
    const baseScore = scoring.total;
    const finalScore = Math.round(baseScore * 0.6 + featureScore);

    let level: 'LOW' | 'MEDIUM' | 'HIGH' | 'VERY_HIGH' = 'LOW';
    if (finalScore >= 85) level = 'VERY_HIGH';
    else if (finalScore >= 70) level = 'HIGH';
    else if (finalScore >= 50) level = 'MEDIUM';

    // Calculate probabilities
    const bullishProb = context.htfBias === 'BULLISH' ? 60 + context.momentumScore * 0.4 :
                        context.htfBias === 'BEARISH' ? 40 - (100 - context.momentumScore) * 0.3 : 50;
    const bearishProb = 100 - bullishProb;

    return {
      score: Math.min(100, Math.max(0, finalScore)),
      level,
      bullishProb: Math.round(bullishProb),
      bearishProb: Math.round(bearishProb),
      expectedMove: Math.round(context.volatility * 0.3 * 100) / 100,
      expectedDuration: context.session === 'OVERLAP' ? 15 : 30, // minutes
      modelState: level,
      features
    };
  }

  // Risk management
  public canOpenPosition(): boolean {
    if (!this.riskState.canOpenPosition) return false;
    if (this.riskState.cooldownActive) return false;
    if (this.riskState.activePositions >= this.riskParams.maxPositions) return false;
    if (this.riskState.currentDrawdown >= this.riskParams.dailyLossCap) return false;

    const marketState = marketEngine.getMarketState();
    if (marketState.price.spread > this.riskParams.spreadThreshold) return false;

    return true;
  }

  public checkSignalInvalidation(signal: Signal): boolean {
    const marketState = marketEngine.getMarketState();
    const currentPrice = marketState.price.bid;

    if (signal.direction === 'LONG') {
      if (currentPrice <= signal.invalidationLevel) return true;
    } else if (signal.direction === 'SHORT') {
      if (currentPrice >= signal.invalidationLevel) return true;
    }

    return false;
  }

  // Get active signals
  public getActiveSignals(): Signal[] {
    return Array.from(this.activeSignals.values()).filter(s => s.status === 'ACTIVE');
  }

  // Get signal history
  public getSignalHistory(): Signal[] {
    return this.signalHistory;
  }

  // Get risk state
  public getRiskState(): RiskState {
    return { ...this.riskState };
  }

  // Update risk state after trade
  public updateRiskState(pnl: number): void {
    this.riskState.dailyPnL += pnl;
    this.riskState.currentDrawdown = pnl < 0 ? Math.abs(pnl) : 0;

    if (pnl < 0 && this.riskState.consecutiveLosses >= 3) {
      // Activate cooldown
      this.riskState.cooldownActive = true;
      this.riskState.cooldownEndTime = Date.now() + 300000; // 5 min cooldown
      setTimeout(() => {
        this.riskState.cooldownActive = false;
        this.riskState.cooldownEndTime = null;
      }, 300000);
    }
  }
}

export const signalEngine = new SignalEngine();
export default signalEngine;
