import { OHLCV, EMAValue, EMAStack, StochasticValue, BollingerBands, FibonacciLevels } from './types/market';

// ============================================================================
// EXPONENTIAL MOVING AVERAGE (EMA)
// ============================================================================

export function calculateEMA(prices: number[], period: number): number[] {
  if (prices.length < period) return [];

  const k = 2 / (period + 1);
  const ema: number[] = [];

  // Start with SMA for first value
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += prices[i];
  }
  ema.push(sum / period);

  // Calculate EMA for remaining values
  for (let i = period; i < prices.length; i++) {
    const value = prices[i] * k + ema[ema.length - 1] * (1 - k);
    ema.push(value);
  }

  return ema;
}

export function calculateEMASlope(ema: number[], lookback: number = 5): number {
  if (ema.length < lookback) return 0;
  const recent = ema.slice(-lookback);
  const change = recent[recent.length - 1] - recent[0];
  return (change / recent[0]) * 100;
}

export function calculateEMAAcceleration(ema: number[]): number {
  if (ema.length < 10) return 0;

  const slopes: number[] = [];
  for (let i = 5; i < ema.length; i++) {
    slopes.push((ema[i] - ema[i - 5]) / ema[i - 5] * 100);
  }

  if (slopes.length < 2) return 0;
  return slopes[slopes.length - 1] - slopes[slopes.length - 2];
}

export function getEMAStack(candles: OHLCV[]): EMAStack | null {
  if (candles.length < 200) return null;

  const closes = candles.map(c => c.close);

  const ema9 = calculateEMA(closes, 9);
  const ema21 = calculateEMA(closes, 21);
  const ema50 = calculateEMA(closes, 50);
  const ema100 = calculateEMA(closes, 100);
  const ema200 = calculateEMA(closes, 200);

  if (ema200.length === 0) return null;

  const currentPrice = closes[closes.length - 1];

  const getValue = (arr: number[]): EMAValue => {
    const value = arr[arr.length - 1];
    const prevValue = arr[arr.length - 2];
    const slope = (value - prevValue) / prevValue * 100;
    const acceleration = calculateEMAAcceleration(arr);
    return { period: arr.length > 0 ? 9 : 0, value, slope, acceleration };
  };

  // Determine alignment
  let bullCount = 0;
  let bearCount = 0;

  if (ema9.length > 0 && currentPrice > ema9[ema9.length - 1]) bullCount++;
  if (ema21.length > 0 && currentPrice > ema21[ema21.length - 1]) bullCount++;
  if (ema50.length > 0 && currentPrice > ema50[ema50.length - 1]) bullCount++;
  if (ema100.length > 0 && currentPrice > ema100[ema100.length - 1]) bullCount++;
  if (ema200.length > 0 && currentPrice > ema200[ema200.length - 1]) bullCount++;

  if (currentPrice < ema9[ema9.length - 1]) bearCount++;
  if (currentPrice < ema21[ema21.length - 1]) bearCount++;
  if (currentPrice < ema50[ema50.length - 1]) bearCount++;
  if (currentPrice < ema100[ema100.length - 1]) bearCount++;
  if (currentPrice < ema200[ema200.length - 1]) bearCount++;

  // Also check EMA alignment
  if (ema9.length > 0 && ema21.length > 0 && ema9[ema9.length - 1] > ema21[ema21.length - 1]) bullCount += 2;
  if (ema21.length > 0 && ema50.length > 0 && ema21[ema21.length - 1] > ema50[ema50.length - 1]) bullCount += 2;
  if (ema50.length > 0 && ema100.length > 0 && ema50[ema50.length - 1] > ema100[ema100.length - 1]) bullCount += 2;
  if (ema100.length > 0 && ema200.length > 0 && ema100[ema100.length - 1] > ema200[ema200.length - 1]) bullCount += 2;

  let alignment: 'BULL_STACK' | 'BEAR_STACK' | 'MIXED' = 'MIXED';
  if (bullCount >= 8) alignment = 'BULL_STACK';
  if (bearCount >= 8) alignment = 'BEAR_STACK';

  return {
    ema9: { period: 9, value: ema9[ema9.length - 1], slope: calculateEMASlope(ema9), acceleration: calculateEMAAcceleration(ema9) },
    ema21: { period: 21, value: ema21[ema21.length - 1], slope: calculateEMASlope(ema21), acceleration: calculateEMAAcceleration(ema21) },
    ema50: { period: 50, value: ema50[ema50.length - 1], slope: calculateEMASlope(ema50), acceleration: calculateEMAAcceleration(ema50) },
    ema100: { period: 100, value: ema100[ema100.length - 1], slope: calculateEMASlope(ema100), acceleration: calculateEMAAcceleration(ema100) },
    ema200: { period: 200, value: ema200[ema200.length - 1], slope: calculateEMASlope(ema200), acceleration: calculateEMAAcceleration(ema200) },
    alignment
  };
}

// ============================================================================
// RELATIVE STRENGTH INDEX (RSI)
// ============================================================================

export function calculateRSI(prices: number[], period: number = 14): number[] {
  if (prices.length < period + 1) return [];

  const rsi: number[] = [];
  const gains: number[] = [];
  const losses: number[] = [];

  // Calculate price changes
  for (let i = 1; i < prices.length; i++) {
    const change = prices[i] - prices[i - 1];
    gains.push(change > 0 ? change : 0);
    losses.push(change < 0 ? Math.abs(change) : 0);
  }

  // Calculate initial averages
  let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
  let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;

  // Calculate RSI
  for (let i = period; i < gains.length; i++) {
    avgGain = (avgGain * (period - 1) + gains[i]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period;

    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    const rsiValue = 100 - (100 / (1 + rs));
    rsi.push(rsiValue);
  }

  return rsi;
}

export function detectRSIDivergence(
  prices: OHLCV[],
  rsi: number[],
  lookback: number = 20
): 'BULLISH' | 'BEARISH' | 'NONE' {
  if (prices.length < lookback * 2 || rsi.length < lookback * 2) return 'NONE';

  const recentPrices = prices.slice(-lookback);
  const recentRSI = rsi.slice(-lookback);

  // Find swing highs and lows
  let priceHighIdx = 0;
  let priceLowIdx = 0;
  let rsiHighIdx = 0;
  let rsiLowIdx = 0;

  for (let i = 1; i < recentPrices.length; i++) {
    if (recentPrices[i].high > recentPrices[priceHighIdx].high) priceHighIdx = i;
    if (recentPrices[i].low < recentPrices[priceLowIdx].low) priceLowIdx = i;
    if (recentRSI[i] > recentRSI[rsiHighIdx]) rsiHighIdx = i;
    if (recentRSI[i] < recentRSI[rsiLowIdx]) rsiLowIdx = i;
  }

  // Check for divergence
  const priceHigherHigh = recentPrices[priceHighIdx].high > recentPrices[priceHighIdx - 1]?.high;
  const rsiLowerHigh = recentRSI[rsiHighIdx] < recentRSI[rsiHighIdx - 1];
  const priceLowerLow = recentPrices[priceLowIdx].low < recentPrices[priceLowIdx - 1]?.low;
  const rsiHigherLow = recentRSI[rsiLowIdx] > recentRSI[rsiLowIdx - 1];

  if (priceHigherHigh && rsiLowerHigh) return 'BEARISH';
  if (priceLowerLow && rsiHigherLow) return 'BULLISH';

  return 'NONE';
}

// ============================================================================
// STOCHASTIC OSCILLATOR
// ============================================================================

export function calculateStochastic(candles: OHLCV[], kPeriod: number = 14, dPeriod: number = 3, slowing: number = 3): StochasticValue {
  if (candles.length < kPeriod + slowing) {
    return { k: 50, d: 50, signal: 'NEUTRAL', divergence: 'NONE' };
  }

  const kValues: number[] = [];

  // Calculate %K with slowing
  for (let i = kPeriod - 1; i < candles.length; i++) {
    const lookback = candles.slice(i - kPeriod + 1, i + 1);
    const highestHigh = Math.max(...lookback.map(c => c.high));
    const lowestLow = Math.min(...lookback.map(c => c.low));
    const currentClose = candles[i].close;

    const k = highestHigh === lowestLow
      ? 50
      : ((currentClose - lowestLow) / (highestHigh - lowestLow)) * 100;

    kValues.push(k);
  }

  // Apply slowing (SMA of %K)
  const slowedK: number[] = [];
  for (let i = slowing - 1; i < kValues.length; i++) {
    const slice = kValues.slice(i - slowing + 1, i + 1);
    const avg = slice.reduce((a, b) => a + b, 0) / slowing;
    slowedK.push(avg);
  }

  // Calculate %D (SMA of %K)
  const dValues: number[] = [];
  for (let i = dPeriod - 1; i < slowedK.length; i++) {
    const slice = slowedK.slice(i - dPeriod + 1, i + 1);
    const avg = slice.reduce((a, b) => a + b, 0) / dPeriod;
    dValues.push(avg);
  }

  const k = slowedK[slowedK.length - 1] || 50;
  const d = dValues[dValues.length - 1] || 50;

  let signal: 'OVERBOUGHT' | 'OVERSOLD' | 'NEUTRAL' = 'NEUTRAL';
  if (k > 80 && d > 80) signal = 'OVERBOUGHT';
  else if (k < 20 && d < 20) signal = 'OVERSOLD';

  // Simple divergence detection
  let divergence: 'BULLISH' | 'BEARISH' | 'NONE' = 'NONE';
  if (slowedK.length >= 20 && dValues.length >= 20) {
    const recentK = slowedK.slice(-10);
    const recentD = dValues.slice(-10);

    const kSlope = recentK[recentK.length - 1] - recentK[0];
    const dSlope = recentD[recentD.length - 1] - recentD[0];
    const prices = candles.slice(-10).map(c => c.close);
    const priceSlope = prices[prices.length - 1] - prices[0];

    if (priceSlope > 0 && kSlope < -10) divergence = 'BULLISH';
    if (priceSlope < 0 && kSlope > 10) divergence = 'BEARISH';
  }

  return { k, d, signal, divergence };
}

// ============================================================================
// BOLLINGER BANDS
// ============================================================================

export function calculateBollingerBands(
  prices: number[],
  period: number = 20,
  stdDev: number = 2
): BollingerBands {
  if (prices.length < period) {
    return { upper: 0, middle: 0, lower: 0, width: 0, position: 0 };
  }

  const recentPrices = prices.slice(-period);
  const sma = recentPrices.reduce((a, b) => a + b, 0) / period;

  // Calculate standard deviation
  const squaredDiffs = recentPrices.map(p => Math.pow(p - sma, 2));
  const variance = squaredDiffs.reduce((a, b) => a + b, 0) / period;
  const std = Math.sqrt(variance);

  const upper = sma + (std * stdDev);
  const lower = sma - (std * stdDev);
  const width = (upper - lower) / sma;

  // %B (position within bands)
  const currentPrice = prices[prices.length - 1];
  const position = currentPrice < lower ? 0 :
                   currentPrice > upper ? 1 :
                   (currentPrice - lower) / (upper - lower);

  return {
    upper,
    middle: sma,
    lower,
    width: width * 100,
    position
  };
}

export function detectBollingerSqueeze(
  currentWidth: number,
  historicalWidths: number[],
  threshold: number = 0.7
): boolean {
  if (historicalWidths.length < 20) return false;

  const avgWidth = historicalWidths.reduce((a, b) => a + b, 0) / historicalWidths.length;
  const minWidth = Math.min(...historicalWidths);
  const maxWidth = Math.max(...historicalWidths);
  const range = maxWidth - minWidth;

  if (range === 0) return currentWidth < avgWidth * threshold;

  const percentile = (currentWidth - minWidth) / range;
  return percentile < threshold;
}

// ============================================================================
// AVERAGE TRUE RANGE (ATR)
// ============================================================================

export function calculateATR(candles: OHLCV[], period: number = 14): number[] {
  if (candles.length < period + 1) return [];

  const trueRanges: number[] = [];

  for (let i = 0; i < candles.length; i++) {
    if (i === 0) {
      trueRanges.push(candles[i].high - candles[i].low);
    } else {
      const tr = Math.max(
        candles[i].high - candles[i].low,
        Math.abs(candles[i].high - candles[i - 1].close),
        Math.abs(candles[i].low - candles[i - 1].close)
      );
      trueRanges.push(tr);
    }
  }

  // Calculate ATR using smoothed moving average
  const atr: number[] = [];
  let currentATR = trueRanges.slice(0, period).reduce((a, b) => a + b, 0) / period;
  atr.push(currentATR);

  for (let i = period; i < trueRanges.length; i++) {
    currentATR = (currentATR * (period - 1) + trueRanges[i]) / period;
    atr.push(currentATR);
  }

  return atr;
}

export function calculateATRPercent(atr: number, price: number): number {
  return (atr / price) * 100;
}

export function detectATRExpansion(
  currentATR: number,
  historicalATR: number[],
  threshold: number = 1.2
): 'CONTRACTION' | 'NORMAL' | 'EXPANSION' {
  if (historicalATR.length < 20) return 'NORMAL';

  const avgATR = historicalATR.reduce((a, b) => a + b, 0) / historicalATR.length;
  const ratio = currentATR / avgATR;

  if (ratio < 0.7) return 'CONTRACTION';
  if (ratio > threshold) return 'EXPANSION';
  return 'NORMAL';
}

// ============================================================================
// FIBONACCI LEVELS
// ============================================================================

export function detectSwingHighsLows(candles: OHLCV[], lookback: number = 50): { highs: number[]; lows: number[] } {
  if (candles.length < lookback) return { highs: [], lows: [] };

  const recentCandles = candles.slice(-lookback);
  const highs: number[] = [];
  const lows: number[] = [];

  for (let i = 2; i < recentCandles.length - 2; i++) {
    // Swing high
    if (
      recentCandles[i].high > recentCandles[i - 1].high &&
      recentCandles[i].high > recentCandles[i - 2].high &&
      recentCandles[i].high > recentCandles[i + 1].high &&
      recentCandles[i].high > recentCandles[i + 2].high
    ) {
      highs.push(recentCandles[i].high);
    }

    // Swing low
    if (
      recentCandles[i].low < recentCandles[i - 1].low &&
      recentCandles[i].low < recentCandles[i - 2].low &&
      recentCandles[i].low < recentCandles[i + 1].low &&
      recentCandles[i].low < recentCandles[i + 2].low
    ) {
      lows.push(recentCandles[i].low);
    }
  }

  return { highs, lows };
}

export function calculateFibonacciLevels(candles: OHLCV[]): { level: number; price: number; type: string }[] {
  if (candles.length < 50) return [];

  const { highs, lows } = detectSwingHighsLows(candles, 50);

  if (highs.length < 1 || lows.length < 1) return [];

  // Get the most recent significant swing high and low
  const swingHigh = Math.max(...highs.slice(-5));
  const swingLow = Math.min(...lows.slice(-5));
  const range = swingHigh - swingLow;

  const currentPrice = candles[candles.length - 1].close;

  // Fibonacci retracement levels
  const retracements = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  // Fibonacci extension levels
  const extensions = [1.272, 1.618, 2.618];

  const levels: { level: number; price: number; type: string }[] = [];

  // Add retracement levels
  retracements.forEach(ratio => {
    const price = swingLow + (range * ratio);
    levels.push({
      level: ratio * 100,
      price,
      type: ratio === 0 ? 'SWING_LOW' : ratio === 1 ? 'SWING_HIGH' : 'RET'
    });
  });

  // Add extension levels
  extensions.forEach(ratio => {
    const price = swingHigh + (range * (ratio - 1));
    levels.push({
      level: ratio * 100,
      price,
      type: 'EXT'
    });
  });

  // Find current retracement level
  const currentRetracement = ((currentPrice - swingLow) / range) * 100;

  return levels.sort((a, b) => a.price - b.price);
}

export function findNearestFibLevel(currentPrice: number, levels: { level: number; price: number }[]): {
  level: number;
  price: number;
  distance: number;
  type: string;
} | null {
  if (levels.length === 0) return null;

  let nearest = levels[0];
  let minDistance = Math.abs(currentPrice - levels[0].price);

  for (const lvl of levels) {
    const distance = Math.abs(currentPrice - lvl.price);
    if (distance < minDistance) {
      minDistance = distance;
      nearest = lvl;
    }
  }

  return {
    level: nearest.level,
    price: nearest.price,
    distance: minDistance,
    type: nearest.type
  };
}

// ============================================================================
// MOVING AVERAGE CONVERGENCE DIVERGENCE (MACD)
// ============================================================================

export function calculateMACD(
  prices: number[],
  fastPeriod: number = 12,
  slowPeriod: number = 26,
  signalPeriod: number = 9
): { macd: number; signal: number; histogram: number } {
  if (prices.length < slowPeriod) {
    return { macd: 0, signal: 0, histogram: 0 };
  }

  const fastEMA = calculateEMA(prices, fastPeriod);
  const slowEMA = calculateEMA(prices, slowPeriod);

  const macdLine: number[] = [];
  for (let i = 0; i < slowEMA.length; i++) {
    const fastIdx = fastEMA.length - slowEMA.length + i;
    if (fastIdx >= 0 && fastEMA[fastIdx]) {
      macdLine.push(fastEMA[fastIdx] - slowEMA[i]);
    }
  }

  const signalLine = calculateEMA(macdLine, signalPeriod);

  const macd = macdLine[macdLine.length - 1] || 0;
  const signal = signalLine[signalLine.length - 1] || 0;

  return {
    macd,
    signal,
    histogram: macd - signal
  };
}

// ============================================================================
// ZIG ZAG INDICATOR
// ============================================================================

export function calculateZigZag(
  candles: OHLCV[],
  depth: number = 5,
  deviation: number = 5
): { time: number; price: number; type: 'HIGH' | 'LOW' }[] {
  if (candles.length < depth * 2) return [];

  const pivots: { time: number; price: number; type: 'HIGH' | 'LOW' }[] = [];
  let lastPivot: { time: number; price: number; type: 'HIGH' | 'LOW' } | null = null;

  for (let i = depth; i < candles.length - depth; i++) {
    const current = candles[i];

    // Check for swing high
    let isSwingHigh = true;
    for (let j = i - depth; j <= i + depth && j !== i; j++) {
      if (candles[j].high >= current.high) {
        isSwingHigh = false;
        break;
      }
    }

    // Check for swing low
    let isSwingLow = true;
    for (let j = i - depth; j <= i + depth && j !== i; j++) {
      if (candles[j].low <= current.low) {
        isSwingLow = false;
        break;
      }
    }

    if (isSwingHigh) {
      pivots.push({ time: current.time, price: current.high, type: 'HIGH' });
      lastPivot = pivots[pivots.length - 1];
    } else if (isSwingLow) {
      pivots.push({ time: current.time, price: current.low, type: 'LOW' });
      lastPivot = pivots[pivots.length - 1];
    }
  }

  return pivots;
}

// ============================================================================
// VOLUME WEIGHTED AVERAGE PRICE (VWAP)
// ============================================================================

export function calculateVWAP(candles: OHLCV[]): number {
  if (candles.length === 0) return 0;

  let cumulativeTPV = 0;
  let cumulativeVolume = 0;

  for (const candle of candles) {
    const typicalPrice = (candle.high + candle.low + candle.close) / 3;
    cumulativeTPV += typicalPrice * candle.volume;
    cumulativeVolume += candle.volume;
  }

  return cumulativeVolume === 0 ? 0 : cumulativeTPV / cumulativeVolume;
}

// ============================================================================
// ON BALANCE VOLUME (OBV)
// ============================================================================

export function calculateOBV(candles: OHLCV[]): number[] {
  if (candles.length < 2) return [];

  const obv: number[] = [0];

  for (let i = 1; i < candles.length; i++) {
    if (candles[i].close > candles[i - 1].close) {
      obv.push(obv[obv.length - 1] + candles[i].volume);
    } else if (candles[i].close < candles[i - 1].close) {
      obv.push(obv[obv.length - 1] - candles[i].volume);
    } else {
      obv.push(obv[obv.length - 1]);
    }
  }

  return obv;
}

// ============================================================================
// AVERAGE DIRECTIONAL INDEX (ADX)
// ============================================================================

export function calculateADX(candles: OHLCV[], period: number = 14): {
  adx: number;
  plusDI: number;
  minusDI: number;
  trendStrength: 'WEAK' | 'MODERATE' | 'STRONG' | 'VERY_STRONG';
} {
  if (candles.length < period * 2) {
    return { adx: 25, plusDI: 25, minusDI: 25, trendStrength: 'WEAK' };
  }

  const high = candles.map(c => c.high);
  const low = candles.map(c => c.low);
  const close = candles.map(c => c.close);

  // Calculate True Range and Directional Movement
  const tr: number[] = [];
  const plusDM: number[] = [];
  const minusDM: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const hl = high[i] - low[i];
    const hc = Math.abs(high[i] - close[i - 1]);
    const lc = Math.abs(low[i] - close[i - 1]);
    tr.push(Math.max(hl, hc, lc));

    const upMove = high[i] - high[i - 1];
    const downMove = low[i - 1] - low[i];

    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }

  // Calculate smoothed values
  const atr = calculateATR(candles, period);
  const atrVal = atr[atr.length - 1] || 1;

  let plusDI = 100 * (plusDM.slice(-period).reduce((a, b) => a + b, 0) / period) / atrVal;
  let minusDI = 100 * (minusDM.slice(-period).reduce((a, b) => a + b, 0) / period) / atrVal;

  // Calculate ADX
  const diSum = plusDI + minusDI;
  const dx = diSum === 0 ? 0 : 100 * Math.abs(plusDI - minusDI) / diSum;

  let adx = dx;
  for (let i = 1; i < period && i < candles.length; i++) {
    adx = (adx * (period - 1) + dx) / period;
  }

  let trendStrength: 'WEAK' | 'MODERATE' | 'STRONG' | 'VERY_STRONG' = 'WEAK';
  if (adx > 50) trendStrength = 'VERY_STRONG';
  else if (adx > 35) trendStrength = 'STRONG';
  else if (adx > 20) trendStrength = 'MODERATE';

  return { adx, plusDI, minusDI, trendStrength };
}
