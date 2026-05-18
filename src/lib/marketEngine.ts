import { OHLCV, Tick, PriceData, MarketState, TradingSession, VolatilityState, MarketRegime, HTFBias, TrendDirection, Timeframe, TimeframeData } from '@/lib/types/market';
import { calculateEMA, calculateRSI, calculateStochastic, calculateBollingerBands, calculateATR, detectSwingHighsLows, calculateFibonacciLevels } from './indicators';

// Base XAUUSD price (approximate current market price)
const BASE_PRICE = 3274.14;
const SPREAD_BASE = 0.30;

// Market state management
class MarketDataEngine {
  private currentPrice: number = BASE_PRICE;
  private candles: Map<Timeframe, OHLCV[]> = new Map();
  private lastTick: Tick | null = null;
  private volatilityHistory: number[] = [];
  private trendHistory: TrendDirection[] = [];
  private updateInterval: NodeJS.Timeout | null = null;
  private listeners: Set<(state: MarketState) => void> = new Set();
  private historicalData: Map<Timeframe, OHLCV[]> = new Map();

  constructor() {
    this.initializeCandles();
    this.generateHistoricalData();
  }

  // Initialize candles for each timeframe
  private initializeCandles(): void {
    const timeframes: Timeframe[] = ['M1', 'M5', 'M15', 'H1', 'H4', 'D1'];
    timeframes.forEach(tf => {
      this.candles.set(tf, []);
      this.historicalData.set(tf, []);
    });
  }

  // Generate realistic historical data
  private generateHistoricalData(): void {
    const timeframes: Timeframe[] = ['M1', 'M5', 'M15', 'H1', 'H4', 'D1'];
    const periods: Record<Timeframe, number> = {
      'M1': 1440,   // 24 hours
      'M5': 288,    // 24 hours
      'M15': 96,    // 24 hours
      'H1': 168,    // 1 week
      'H4': 180,    // 1 month
      'D1': 365     // 1 year
    };

    const now = Date.now();
    let basePrice = BASE_PRICE - 50; // Start lower

    timeframes.forEach(tf => {
      const candles: OHLCV[] = [];
      const interval = this.getTimeframeMs(tf);
      const count = periods[tf];

      for (let i = count; i >= 0; i--) {
        const time = now - (i * interval);
        const volatility = 0.0003 + Math.random() * 0.0007; // 0.03% - 0.1% per candle
        const trend = Math.sin(i / 50) * 0.0002; // Add some trend
        const noise = (Math.random() - 0.5) * volatility;

        const open = basePrice;
        const change = (trend + noise) * basePrice;
        const close = open + change;
        const high = Math.max(open, close) + Math.abs(noise) * basePrice * Math.random();
        const low = Math.min(open, close) - Math.abs(noise) * basePrice * Math.random();
        const volume = 100 + Math.random() * 400;

        candles.push({ time, open, high, low, close, volume });
        basePrice = close;
      }

      this.historicalData.set(tf, candles);
      this.candles.set(tf, candles.slice(-100)); // Keep last 100 for live state
    });

    this.currentPrice = basePrice;
  }

  private getTimeframeMs(tf: Timeframe): number {
    const map: Record<Timeframe, number> = {
      'M1': 60000,
      'M5': 300000,
      'M15': 900000,
      'H1': 3600000,
      'H4': 14400000,
      'D1': 86400000
    };
    return map[tf];
  }

  // Get current trading session based on UTC time
  private getTradingSession(): TradingSession {
    const now = new Date();
    const utcHour = now.getUTCHours();
    const utcDay = now.getUTCDay();

    // Weekend
    if (utcDay === 0 || utcDay === 6) return 'CLOSED';

    // Asian Session: 22:00 - 07:00 UTC
    if (utcHour >= 22 || utcHour < 7) return 'ASIAN';

    // London Session: 07:00 - 12:00 UTC
    if (utcHour >= 7 && utcHour < 12) return 'LONDON';

    // NY Session: 12:00 - 20:00 UTC
    if (utcHour >= 12 && utcHour < 20) return 'NY';

    // Overlap: 12:00 - 16:00 UTC
    return 'OVERLAP';
  }

  // Detect market regime based on volatility and price action
  private detectRegime(candles: OHLCV[], atr: number): MarketRegime {
    if (candles.length < 20) return 'RANGE_CONSOLIDATION';

    const closes = candles.map(c => c.close);
    const highs = candles.map(c => c.high);
    const lows = candles.map(c => c.low);

    // Calculate Bollinger Bands
    const sma = closes.reduce((a, b) => a + b, 0) / closes.length;
    const stdDev = Math.sqrt(closes.reduce((sum, val) => sum + Math.pow(val - sma, 2), 0) / closes.length);
    const bbWidth = (stdDev * 2) / sma;

    // Calculate ADX-like trend strength
    const trendSum = closes.slice(-14).reduce((sum, _, i) => {
      if (i === 0) return 0;
      return sum + Math.abs(closes[i] - closes[i - 1]);
    }, 0);
    const trendStrength = trendSum / 14;

    // Check for compression (squeeze)
    const bbSqueeze = bbWidth < 0.005;

    // Calculate range width
    const recentHigh = Math.max(...highs.slice(-20));
    const recentLow = Math.min(...lows.slice(-20));
    const rangeWidth = (recentHigh - recentLow) / sma;

    // Stochastic for momentum
    const stoch = calculateStochastic(candles.slice(-14));
    const stochK = stoch.k;

    // Regime detection logic
    if (bbSqueeze && atr < this.getATRMean() * 0.7) {
      return 'COMPRESSION_PHASE';
    }

    if (trendStrength > 0.001 && rangeWidth > 0.01) {
      if (stochK > 80 || stochK < 20) {
        return 'EXHAUSTION_PHASE';
      }
      return 'TREND_CONTINUATION';
    }

    if (atr > this.getATRMean() * 1.3 && rangeWidth > 0.015) {
      return 'EXPANSION_PHASE';
    }

    return 'RANGE_CONSOLIDATION';
  }

  private getATRMean(): number {
    if (this.volatilityHistory.length === 0) return 5;
    return this.volatilityHistory.reduce((a, b) => a + b, 0) / this.volatilityHistory.length;
  }

  // Calculate HTF bias from higher timeframes
  private calculateHTFBias(): HTFBias {
    const d1Candles = this.candles.get('D1') || [];
    const h4Candles = this.candles.get('H4') || [];
    const h1Candles = this.candles.get('H1') || [];

    const direction: TrendDirection = this.calculateTrendDirection(d1Candles);
    const strength = this.calculateTrendStrength(h4Candles);
    const alignedTimeframes: Timeframe[] = [];

    if (this.calculateTrendDirection(d1Candles) === direction) alignedTimeframes.push('D1');
    if (this.calculateTrendDirection(h4Candles) === direction) alignedTimeframes.push('H4');
    if (this.calculateTrendDirection(h1Candles) === direction) alignedTimeframes.push('H1');

    // Calculate key levels
    const keyLevels = this.calculateKeyLevels();

    return { direction, strength, alignedTimeframes, keyLevels };
  }

  private calculateTrendDirection(candles: OHLCV[]): TrendDirection {
    if (candles.length < 20) return 'NEUTRAL';
    const recent = candles.slice(-20);
    const ema = calculateEMA(recent.map(c => c.close), 20);
    const current = recent[recent.length - 1].close;
    const emaValue = ema[ema.length - 1];

    const diff = (current - emaValue) / current;
    if (diff > 0.001) return 'BULLISH';
    if (diff < -0.001) return 'BEARISH';
    return 'NEUTRAL';
  }

  private calculateTrendStrength(candles: OHLCV[]): number {
    if (candles.length < 20) return 50;
    const recent = candles.slice(-20);
    const emaFast = calculateEMA(recent.map(c => c.close), 9);
    const emaSlow = calculateEMA(recent.map(c => c.close), 21);

    const emaFastVal = emaFast[emaFast.length - 1];
    const emaSlowVal = emaSlow[emaSlow.length - 1];

    const diff = Math.abs(emaFastVal - emaSlowVal) / emaSlowVal;
    return Math.min(100, Math.max(0, diff * 10000));
  }

  private calculateKeyLevels(): { price: number; type: 'SUPPORT' | 'RESISTANCE'; timeframe: Timeframe; strength: number }[] {
    const levels: { price: number; type: 'SUPPORT' | 'RESISTANCE'; timeframe: Timeframe; strength: number }[] = [];
    const h4Candles = this.candles.get('H4') || [];

    if (h4Candles.length >= 50) {
      // Find recent highs and lows
      const highs = h4Candles.map(c => c.high);
      const lows = h4Candles.map(c => c.low);

      // Major resistance
      const resistance = Math.max(...highs.slice(-20));
      levels.push({ price: resistance, type: 'RESISTANCE', timeframe: 'H4', strength: 85 });

      // Major support
      const support = Math.min(...lows.slice(-20));
      levels.push({ price: support, type: 'SUPPORT', timeframe: 'H4', strength: 80 });

      // Pivot levels
      const pivot = (resistance + support + h4Candles[h4Candles.length - 1].close) / 3;
      levels.push({ price: pivot, type: 'SUPPORT', timeframe: 'H4', strength: 65 });
    }

    return levels;
  }

  // Calculate volatility state
  private calculateVolatility(candles: OHLCV[]): VolatilityState {
    const atr = calculateATR(candles, 14);
    const atrValue = atr[atr.length - 1];
    const atrPercent = (atrValue / this.currentPrice) * 100;

    const closes = candles.map(c => c.close);
    const sma = closes.reduce((a, b) => a + b, 0) / closes.length;
    const stdDev = Math.sqrt(closes.reduce((sum, val) => sum + Math.pow(val - sma, 2), 0) / closes.length);
    const bbWidth = (stdDev * 2) / sma;

    const bbData = calculateBollingerBands(closes, 20, 2);
    const squeeze = bbWidth < 0.008;

    // Determine expansion state
    const atrMean = this.getATRMean();
    let expansion: 'CONTRACTION' | 'NORMAL' | 'EXPANSION' = 'NORMAL';
    if (atrValue < atrMean * 0.7) expansion = 'CONTRACTION';
    if (atrValue > atrMean * 1.3) expansion = 'EXPANSION';

    // Calculate volatility score (0-100)
    const score = Math.min(100, Math.max(0, atrPercent * 50));

    return {
      atr: atrValue,
      atrPercent,
      bollingerWidth: bbWidth * 100,
      squeeze,
      expansion,
      score: Math.round(score)
    };
  }

  // Generate realistic tick
  private generateTick(): Tick {
    const session = this.getTradingSession();
    const volatilityMultiplier = session === 'OVERLAP' ? 1.5 :
                                  session === 'LONDON' || session === 'NY' ? 1.2 : 0.8;

    const baseChange = (Math.random() - 0.5) * 0.0003 * this.currentPrice * volatilityMultiplier;
    this.currentPrice += baseChange;

    // Simulate spread based on session
    const spreadMultiplier = session === 'ASIAN' ? 1.2 :
                              session === 'OVERLAP' ? 0.8 : 1.0;
    const spread = SPREAD_BASE * spreadMultiplier + Math.random() * 0.1;

    const tick: Tick = {
      time: Date.now(),
      bid: this.currentPrice,
      ask: this.currentPrice + spread,
      spread
    };

    this.lastTick = tick;
    return tick;
  }

  // Update candles based on tick
  private updateCandles(tick: Tick): void {
    const timeframes: Timeframe[] = ['M1', 'M5', 'M15', 'H1', 'H4', 'D1'];

    timeframes.forEach(tf => {
      const candles = this.candles.get(tf) || [];
      const interval = this.getTimeframeMs(tf);
      const candleTime = Math.floor(tick.time / interval) * interval;

      if (candles.length === 0) {
        candles.push({
          time: candleTime,
          open: tick.bid,
          high: tick.bid,
          low: tick.ask,
          close: (tick.bid + tick.ask) / 2,
          volume: 1
        });
      } else {
        const lastCandle = candles[candles.length - 1];
        if (lastCandle.time === candleTime) {
          // Update current candle
          lastCandle.high = Math.max(lastCandle.high, tick.bid);
          lastCandle.low = Math.min(lastCandle.low, tick.ask);
          lastCandle.close = (tick.bid + tick.ask) / 2;
          lastCandle.volume += 1;
        } else {
          // New candle
          candles.push({
            time: candleTime,
            open: tick.bid,
            high: tick.bid,
            low: tick.ask,
            close: (tick.bid + tick.ask) / 2,
            volume: 1
          });
          // Keep only last 200 candles
          if (candles.length > 200) candles.shift();
        }
      }

      this.candles.set(tf, candles);
    });

    // Update volatility history
    const atr = calculateATR(this.candles.get('M15') || [], 14);
    this.volatilityHistory.push(atr[atr.length - 1]);
    if (this.volatilityHistory.length > 100) this.volatilityHistory.shift();
  }

  // Get complete market state
  public getMarketState(): MarketState {
    const tick = this.lastTick || this.generateTick();
    const m15Candles = this.candles.get('M15') || [];
    const volatility = this.calculateVolatility(m15Candles);
    const regime = this.detectRegime(m15Candles, volatility.atr);
    const htfBias = this.calculateHTFBias();

    const priceData: PriceData = {
      symbol: 'XAUUSD',
      bid: tick.bid,
      ask: tick.ask,
      spread: tick.spread,
      change: tick.bid - BASE_PRICE,
      changePercent: ((tick.bid - BASE_PRICE) / BASE_PRICE) * 100,
      timestamp: tick.time
    };

    return {
      price: priceData,
      session: this.getTradingSession(),
      volatility,
      regime,
      htfBias
    };
  }

  // Get candles for a specific timeframe
  public getCandles(timeframe: Timeframe, limit?: number): OHLCV[] {
    const candles = this.candles.get(timeframe) || [];
    return limit ? candles.slice(-limit) : candles;
  }

  // Get historical candles
  public getHistoricalCandles(timeframe: Timeframe): OHLCV[] {
    return this.historicalData.get(timeframe) || [];
  }

  // Start real-time updates
  public startUpdates(callback: (state: MarketState) => void): void {
    this.listeners.add(callback);

    if (!this.updateInterval) {
      // Generate initial tick
      const tick = this.generateTick();
      this.updateCandles(tick);

      // Update at appropriate intervals based on M1
      this.updateInterval = setInterval(() => {
        const tick = this.generateTick();
        this.updateCandles(tick);

        const state = this.getMarketState();
        this.listeners.forEach(listener => listener(state));
      }, 1000); // Update every second for M1
    }
  }

  // Stop updates
  public stopUpdates(): void {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }
  }

  // Get EMA values for a timeframe
  public getEMAValues(timeframe: Timeframe): { period: number; value: number; slope: number }[] {
    const candles = this.candles.get(timeframe) || [];
    const closes = candles.map(c => c.close);

    if (closes.length < 200) return [];

    const periods = [9, 21, 50, 100, 200];
    return periods.map(period => {
      const ema = calculateEMA(closes, period);
      const value = ema[ema.length - 1];
      const prevValue = ema[ema.length - 2];
      const slope = (value - prevValue) / prevValue * 100;

      return { period, value, slope };
    });
  }

  // Get stochastic values
  public getStochastic(timeframe: Timeframe): { k: number; d: number; signal: string } {
    const candles = this.candles.get(timeframe) || [];
    const stoch = calculateStochastic(candles.slice(-14));

    let signal: string = 'NEUTRAL';
    if (stoch.k > 80) signal = 'OVERBOUGHT';
    else if (stoch.k < 20) signal = 'OVERSOLD';

    return { k: stoch.k, d: stoch.d, signal };
  }

  // Get volatility state
  public getVolatility(): { atr: number } {
    const m15Candles = this.candles.get('M15') || [];
    const atr = calculateATR(m15Candles, 14);
    return { atr: atr[atr.length - 1] || 3 };
  }

  // Get Bollinger Band values
  public getBollingerBands(timeframe: Timeframe): { upper: number; middle: number; lower: number; width: number; position: number } {
    const candles = this.candles.get(timeframe) || [];
    const closes = candles.map(c => c.close);
    return calculateBollingerBands(closes, 20, 2);
  }

  // Get Fibonacci levels
  public getFibonacciLevels(timeframe: Timeframe): { level: number; price: number; type: string }[] {
    const candles = this.candles.get(timeframe) || [];
    return calculateFibonacciLevels(candles);
  }
}

// Singleton instance
export const marketEngine = new MarketDataEngine();
export default marketEngine;
