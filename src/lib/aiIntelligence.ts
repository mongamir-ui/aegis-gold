import { OHLCV, AIConfidence, MarketRegime } from './types/market';
import { calculateEMA, calculateStochastic, calculateBollingerBands, calculateATR } from './indicators';

// ============================================================================
// AI INTELLIGENCE LAYER
// ============================================================================

export interface PatternFeatures {
  breakoutStructure: boolean;
  fakeBreakout: boolean;
  reversalFormation: boolean;
  continuationPattern: boolean;
  consolidationBreak: boolean;
  doubleTopBottom: boolean;
  headAndShoulders: boolean;
}

export interface PredictionResult {
  bullishProb: number;
  bearishProb: number;
  expectedMove: number;
  expectedDuration: number;
  confidence: number;
  pattern: string;
  reasoning: string[];
}

class AIIntelligenceLayer {
  private modelVersion = 'v1.0';
  private featureHistory: PatternFeatures[] = [];

  // Extract features for ML model
  public extractFeatures(candles: OHLCV[]): PatternFeatures {
    if (candles.length < 50) {
      return {
        breakoutStructure: false,
        fakeBreakout: false,
        reversalFormation: false,
        continuationPattern: false,
        consolidationBreak: false,
        doubleTopBottom: false,
        headAndShoulders: false
      };
    }

    const closes = candles.map(c => c.close);
    const highs = candles.map(c => c.high);
    const lows = candles.map(c => c.low);

    // Detect breakout structure
    const breakoutStructure = this.detectBreakoutStructure(candles);

    // Detect fake breakout
    const fakeBreakout = this.detectFakeBreakout(candles);

    // Detect reversal formation
    const reversalFormation = this.detectReversalFormation(candles);

    // Detect continuation pattern
    const continuationPattern = this.detectContinuationPattern(candles);

    // Detect consolidation break
    const consolidationBreak = this.detectConsolidationBreak(candles);

    // Double top/bottom
    const doubleTopBottom = this.detectDoubleTopBottom(candles);

    // Head and shoulders (simplified)
    const headAndShoulders = this.detectHeadAndShoulders(candles);

    const features: PatternFeatures = {
      breakoutStructure,
      fakeBreakout,
      reversalFormation,
      continuationPattern,
      consolidationBreak,
      doubleTopBottom,
      headAndShoulders
    };

    this.featureHistory.push(features);
    if (this.featureHistory.length > 100) this.featureHistory.shift();

    return features;
  }

  private detectBreakoutStructure(candles: OHLCV[]): boolean {
    if (candles.length < 30) return false;

    const recent = candles.slice(-30);
    const avgVolume = recent.reduce((sum, c) => sum + c.volume, 0) / recent.length;
    const lastVolume = recent[recent.length - 1].volume;

    // Check for volume expansion
    const volumeExpansion = lastVolume > avgVolume * 1.5;

    // Check for price compression before breakout
    const recentHighs = recent.slice(-10).map(c => c.high);
    const recentLows = recent.slice(-10).map(c => c.low);
    const rangeCompression = (Math.max(...recentHighs) - Math.min(...recentLows)) / recent[0].close < 0.01;

    // Check for strong close
    const lastCandle = recent[recent.length - 1];
    const strongClose = Math.abs(lastCandle.close - lastCandle.open) / lastCandle.close > 0.002;

    return volumeExpansion && rangeCompression && strongClose;
  }

  private detectFakeBreakout(candles: OHLCV[]): boolean {
    if (candles.length < 20) return false;

    const recent = candles.slice(-20);

    // Find recent highs and lows
    const highs = recent.map(c => c.high);
    const lows = recent.map(c => c.low);

    const highest = Math.max(...highs.slice(-5, -1));
    const lowest = Math.min(...lows.slice(-5, -1));

    const lastCandle = recent[recent.length - 1];
    const prevCandle = recent[recent.length - 2];

    // Check for breakout followed by reversal
    const breakoutUp = lastCandle.high > highest && lastCandle.close < lastCandle.open;
    const breakoutDown = lastCandle.low < lowest && lastCandle.close > lastCandle.open;

    // Check if previous candle was also bullish/bearish
    const prevWasOpposite = (breakoutUp && prevCandle.close < prevCandle.open) ||
                           (breakoutDown && prevCandle.close > prevCandle.open);

    return (breakoutUp || breakoutDown) && prevWasOpposite;
  }

  private detectReversalFormation(candles: OHLCV[]): boolean {
    if (candles.length < 30) return false;

    const recent = candles.slice(-30);
    const stochastic = calculateStochastic(recent);
    const ema9 = calculateEMA(recent.map(c => c.close), 9);
    const ema21 = calculateEMA(recent.map(c => c.close), 21);

    if (ema9.length < 2 || ema21.length < 2) return false;

    // Check for divergence
    const priceSlope = recent[recent.length - 1].close - recent[0].close;
    const emaSlope = ema9[ema9.length - 1] - ema9[0];

    // Stochastic extremes with divergence
    const stochDivergence = (stochastic.k < 20 && priceSlope > 0) ||
                           (stochastic.k > 80 && priceSlope < 0);

    // EMA crossover
    const emaCrossover = (ema9[ema9.length - 2] < ema21[ema21.length - 2] &&
                         ema9[ema9.length - 1] > ema21[ema21.length - 1]) ||
                        (ema9[ema9.length - 2] > ema21[ema21.length - 2] &&
                         ema9[ema9.length - 1] < ema21[ema21.length - 1]);

    return stochDivergence || emaCrossover;
  }

  private detectContinuationPattern(candles: OHLCV[]): boolean {
    if (candles.length < 20) return false;

    const recent = candles.slice(-20);
    const ema50 = calculateEMA(recent.map(c => c.close), 50);

    if (ema50.length < 5) return false;

    // Check if price respects EMA
    const closes = recent.map(c => c.close);
    const emaValue = ema50[ema50.length - 1];
    const emaDistances = closes.map(c => Math.abs(c - emaValue) / c);

    const avgDistance = emaDistances.reduce((a, b) => a + b, 0) / emaDistances.length;
    const respectingEma = avgDistance < 0.005; // Within 0.5% of EMA

    // Check for lower highs in uptrend or higher lows in downtrend
    const last10 = recent.slice(-10);
    let lowerHighs = true;
    let higherLows = true;

    for (let i = 1; i < last10.length; i++) {
      if (last10[i].high >= last10[i - 1].high) lowerHighs = false;
      if (last10[i].low <= last10[i - 1].low) higherLows = false;
    }

    return respectingEma && (lowerHighs || higherLows);
  }

  private detectConsolidationBreak(candles: OHLCV[]): boolean {
    if (candles.length < 30) return false;

    const recent = candles.slice(-30);
    const bb = calculateBollingerBands(recent.map(c => c.close), 20, 2);
    const atr = calculateATR(recent, 14);

    if (atr.length === 0) return false;

    // Check for squeeze
    const squeeze = bb.width < 0.3;

    // Check for recent ATR expansion
    const atrExpansion = atr[atr.length - 1] > atr[atr.length - 10] * 1.2;

    // Check for candle expansion
    const lastCandle = recent[recent.length - 1];
    const candleExpansion = (lastCandle.high - lastCandle.low) > atr[atr.length - 1] * 1.5;

    return squeeze && (atrExpansion || candleExpansion);
  }

  private detectDoubleTopBottom(candles: OHLCV[]): boolean {
    if (candles.length < 40) return false;

    const recent = candles.slice(-40);
    const highs = recent.map(c => c.high);
    const lows = recent.map(c => c.low);

    // Find swing highs
    const swingHighs: number[] = [];
    for (let i = 2; i < highs.length - 2; i++) {
      if (highs[i] > highs[i - 1] && highs[i] > highs[i - 2] &&
          highs[i] > highs[i + 1] && highs[i] > highs[i + 2]) {
        swingHighs.push(highs[i]);
      }
    }

    // Find swing lows
    const swingLows: number[] = [];
    for (let i = 2; i < lows.length - 2; i++) {
      if (lows[i] < lows[i - 1] && lows[i] < lows[i - 2] &&
          lows[i] < lows[i + 1] && lows[i] < lows[i + 2]) {
        swingLows.push(lows[i]);
      }
    }

    // Check for double top
    if (swingHighs.length >= 2) {
      const lastTwo = swingHighs.slice(-2);
      const diff = Math.abs(lastTwo[1] - lastTwo[0]) / lastTwo[0];
      if (diff < 0.005) return true; // Within 0.5%
    }

    // Check for double bottom
    if (swingLows.length >= 2) {
      const lastTwo = swingLows.slice(-2);
      const diff = Math.abs(lastTwo[1] - lastTwo[0]) / lastTwo[0];
      if (diff < 0.005) return true;
    }

    return false;
  }

  private detectHeadAndShoulders(candles: OHLCV[]): boolean {
    if (candles.length < 50) return false;

    const recent = candles.slice(-50);
    const highs = recent.map(c => c.high);
    const lows = recent.map(c => c.low);

    // Simplified head and shoulders detection
    // Find 5 potential swing points
    const swingHighs: { idx: number; value: number }[] = [];
    for (let i = 3; i < highs.length - 3; i++) {
      if (highs[i] > highs[i - 1] && highs[i] > highs[i - 2] && highs[i] > highs[i - 3] &&
          highs[i] > highs[i + 1] && highs[i] > highs[i + 2] && highs[i] > highs[i + 3]) {
        swingHighs.push({ idx: i, value: highs[i] });
      }
    }

    if (swingHighs.length < 3) return false;

    // Check for head and shoulders pattern
    const lastThree = swingHighs.slice(-3);
    const [left, head, right] = lastThree;

    // Head should be highest
    const headHighest = head.value > left.value && head.value > right.value;

    // Left and right shoulders should be similar
    const shouldersSimilar = Math.abs(left.value - right.value) / left.value < 0.03;

    // Neckline check
    const neckline = Math.min(lows[left.idx], lows[right.idx]);
    const currentPrice = highs[highs.length - 1];

    const necklineBreak = currentPrice < neckline;

    return headHighest && shouldersSimilar && necklineBreak;
  }

  // Predict market direction with confidence
  public predict(candles: OHLCV[], regime: MarketRegime): PredictionResult {
    const features = this.extractFeatures(candles);
    const closes = candles.map(c => c.close);
    const stochastic = calculateStochastic(candles.slice(-14));
    const bb = calculateBollingerBands(closes, 20, 2);
    const atr = calculateATR(candles, 14);

    if (atr.length === 0) {
      return {
        bullishProb: 50,
        bearishProb: 50,
        expectedMove: 0,
        expectedDuration: 30,
        confidence: 0,
        pattern: 'UNKNOWN',
        reasoning: ['Insufficient data for prediction']
      };
    }

    const currentPrice = closes[closes.length - 1];
    const ema9 = calculateEMA(closes, 9);
    const ema21 = calculateEMA(closes, 21);

    // Calculate base probabilities
    let bullishScore = 50;
    let bearishScore = 50;
    const reasoning: string[] = [];

    // Trend analysis
    if (ema9.length > 0 && ema21.length > 0) {
      if (ema9[ema9.length - 1] > ema21[ema21.length - 1]) {
        bullishScore += 15;
        reasoning.push('Short-term EMA above medium-term EMA (bullish)');
      } else {
        bearishScore += 15;
        reasoning.push('Short-term EMA below medium-term EMA (bearish)');
      }
    }

    // Momentum analysis
    if (stochastic.signal === 'OVERSOLD' || stochastic.divergence === 'BULLISH') {
      bullishScore += 15;
      reasoning.push('Stochastic indicating oversold conditions');
    } else if (stochastic.signal === 'OVERBOUGHT' || stochastic.divergence === 'BEARISH') {
      bearishScore += 15;
      reasoning.push('Stochastic indicating overbought conditions');
    }

    // Volatility analysis
    if (bb.width < 0.5) {
      reasoning.push('Low volatility (squeeze) - potential breakout incoming');
      if (stochastic.k < 30) {
        bullishScore += 10;
        reasoning.push('Squeeze with bullish bias');
      } else if (stochastic.k > 70) {
        bearishScore += 10;
        reasoning.push('Squeeze with bearish bias');
      }
    }

    // ATR analysis
    const atrValue = atr[atr.length - 1];
    const atrPercent = (atrValue / currentPrice) * 100;
    if (atrPercent > 0.15) {
      reasoning.push('High volatility environment');
      bullishScore += 5;
      bearishScore += 5;
    }

    // Pattern analysis
    if (features.breakoutStructure) {
      reasoning.push('Breakout structure detected');
      bullishScore += 10;
    }
    if (features.fakeBreakout) {
      reasoning.push('Warning: Fake breakout pattern detected');
      bearishScore += 10;
      bullishScore -= 5;
    }
    if (features.reversalFormation) {
      reasoning.push('Reversal formation detected');
      bullishScore += 10;
      bearishScore += 10;
    }
    if (features.consolidationBreak) {
      reasoning.push('Consolidation break detected');
      bullishScore += 15;
      reasoning.push('High probability continuation expected');
    }

    // Regime adjustment
    if (regime === 'TREND_CONTINUATION') {
      bullishScore += 5;
      reasoning.push('Trend continuation regime active');
    } else if (regime === 'RANGE_CONSOLIDATION') {
      reasoning.push('Range-bound market - avoid directional bias');
      bullishScore -= 5;
      bearishScore -= 5;
    } else if (regime === 'EXHAUSTION_PHASE') {
      reasoning.push('WARNING: Exhaustion phase - reversal risk elevated');
      bullishScore -= 10;
      bearishScore -= 10;
    }

    // Normalize probabilities
    const total = bullishScore + bearishScore;
    const bullishProb = Math.round((bullishScore / total) * 100);
    const bearishProb = 100 - bullishProb;

    // Expected move calculation
    const expectedMove = atrValue * 1.5;
    const expectedDuration = regime === 'EXPANSION_PHASE' ? 15 : 30;

    // Confidence based on agreement between indicators
    const confidence = Math.min(100, Math.round(
      (Math.abs(bullishScore - bearishScore) / 50) * 50 +
      (features.breakoutStructure || features.consolidationBreak ? 20 : 0) +
      (stochastic.signal !== 'NEUTRAL' ? 15 : 0) +
      (atrPercent > 0.1 ? 15 : 0)
    ));

    // Determine dominant pattern
    let pattern = 'MIXED';
    if (features.breakoutStructure) pattern = 'BREAKOUT';
    if (features.fakeBreakout) pattern = 'FAKE_BREAKOUT';
    if (features.reversalFormation) pattern = 'REVERSAL';
    if (features.consolidationBreak) pattern = 'CONSOLIDATION_BREAK';
    if (features.doubleTopBottom) pattern = 'DOUBLE_TOP_BOTTOM';
    if (regime === 'COMPRESSION_PHASE') pattern = 'SQUEEZE';

    return {
      bullishProb,
      bearishProb,
      expectedMove: Math.round(expectedMove * 100) / 100,
      expectedDuration,
      confidence,
      pattern,
      reasoning
    };
  }

  // Calculate signal-to-noise ratio
  public calculateSignalQuality(candles: OHLCV[]): {
    ratio: number;
    quality: 'LOW' | 'MEDIUM' | 'HIGH';
    details: string[];
  } {
    if (candles.length < 30) {
      return { ratio: 1, quality: 'LOW', details: ['Insufficient data'] };
    }

    const details: string[] = [];
    const closes = candles.map(c => c.close);
    const atr = calculateATR(candles, 14);

    if (atr.length === 0) {
      return { ratio: 1, quality: 'LOW', details: ['ATR not available'] };
    }

    const atrValue = atr[atr.length - 1];
    const currentPrice = closes[closes.length - 1];

    // Calculate noise as ATR percentage
    const noiseRatio = atrValue / currentPrice;

    // Calculate trend strength
    const ema9 = calculateEMA(closes, 9);
    const ema21 = calculateEMA(closes, 21);

    let trendStrength = 0;
    if (ema9.length > 0 && ema21.length > 0) {
      const emaDiff = Math.abs(ema9[ema9.length - 1] - ema21[ema21.length - 1]) / currentPrice;
      trendStrength = emaDiff * 1000;
    }

    // Signal-to-noise ratio
    const snRatio = trendStrength / (noiseRatio * 100);

    let quality: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
    if (snRatio > 2) quality = 'HIGH';
    else if (snRatio > 1) quality = 'MEDIUM';

    details.push(`Trend strength: ${trendStrength.toFixed(3)}`);
    details.push(`Noise ratio: ${(noiseRatio * 100).toFixed(3)}%`);
    details.push(`S/N ratio: ${snRatio.toFixed(2)}`);

    return {
      ratio: Math.round(snRatio * 100) / 100,
      quality,
      details
    };
  }

  // Suppress low-quality signals
  public shouldSuppressSignal(candles: OHLCV[], regime: MarketRegime): {
    suppress: boolean;
    reason: string;
  } {
    const quality = this.calculateSignalQuality(candles);

    // Low signal-to-noise ratio
    if (quality.ratio < 0.5) {
      return { suppress: true, reason: 'Very low signal-to-noise ratio' };
    }

    // Range-bound market
    if (regime === 'RANGE_CONSOLIDATION' && quality.ratio < 1.2) {
      return { suppress: true, reason: 'Range-bound market with weak trend' };
    }

    // High spread environment (would be checked externally)
    // For now, flag if volatility is extremely low
    if (quality.quality === 'LOW') {
      return { suppress: true, reason: 'Low quality market conditions' };
    }

    return { suppress: false, reason: '' };
  }
}

export const aiIntelligence = new AIIntelligenceLayer();
export default aiIntelligence;
