import { TradingSession, CorrelationData, CorrelationState, EconomicEvent } from './types/market';

// ============================================================================
// SESSION INTELLIGENCE ENGINE
// ============================================================================

export interface SessionMetrics {
  volatilityProfile: 'LOW' | 'MEDIUM' | 'HIGH';
  averageRange: number;
  breakoutFrequency: number;
  reversalFrequency: number;
  liquidityScore: number;
  recommendedStrategy: string;
}

export interface SessionConfig {
  name: TradingSession;
  startHour: number;
  endHour: number;
  volatilityMultiplier: number;
  liquidityLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  bestPairs: string[];
}

class SessionIntelligence {
  private sessions: SessionConfig[] = [
    {
      name: 'ASIAN',
      startHour: 22,
      endHour: 7,
      volatilityMultiplier: 0.6,
      liquidityLevel: 'LOW',
      bestPairs: ['XAUUSD', 'AUDUSD', 'USDJPY']
    },
    {
      name: 'LONDON',
      startHour: 7,
      endHour: 12,
      volatilityMultiplier: 1.3,
      liquidityLevel: 'HIGH',
      bestPairs: ['XAUUSD', 'GBPUSD', 'EURUSD']
    },
    {
      name: 'NY',
      startHour: 12,
      endHour: 20,
      volatilityMultiplier: 1.2,
      liquidityLevel: 'HIGH',
      bestPairs: ['XAUUSD', 'USDCAD', 'USDJPY']
    },
    {
      name: 'OVERLAP',
      startHour: 12,
      endHour: 16,
      volatilityMultiplier: 1.5,
      liquidityLevel: 'VERY_HIGH',
      bestPairs: ['XAUUSD', 'GBPUSD', 'EURUSD']
    }
  ];

  private sessionHistory: Map<TradingSession, number[]> = new Map();

  constructor() {
    this.initializeSessionHistory();
  }

  private initializeSessionHistory(): void {
    const sessions: TradingSession[] = ['ASIAN', 'LONDON', 'NY', 'OVERLAP'];
    sessions.forEach(s => this.sessionHistory.set(s, []));
  }

  public getCurrentSession(): TradingSession {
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

  public getSessionMetrics(session: TradingSession, priceHistory: number[]): SessionMetrics {
    if (priceHistory.length < 50) {
      return {
        volatilityProfile: 'MEDIUM',
        averageRange: 0,
        breakoutFrequency: 0,
        reversalFrequency: 0,
        liquidityScore: 50,
        recommendedStrategy: 'Wait for clear setup'
      };
    }

    const sessionConfig = this.sessions.find(s => s.name === session);
    const volatilityMultiplier = sessionConfig?.volatilityMultiplier || 1;

    // Calculate ranges
    const ranges: number[] = [];
    for (let i = 1; i < priceHistory.length; i++) {
      ranges.push(Math.abs(priceHistory[i] - priceHistory[i - 1]));
    }

    const avgRange = ranges.reduce((a, b) => a + b, 0) / ranges.length;
    const adjustedRange = avgRange * volatilityMultiplier;

    // Determine volatility profile
    let volatilityProfile: 'LOW' | 'MEDIUM' | 'HIGH' = 'MEDIUM';
    if (adjustedRange < 3) volatilityProfile = 'LOW';
    if (adjustedRange > 8) volatilityProfile = 'HIGH';

    // Count breakouts (large single moves)
    const breakoutThreshold = avgRange * 2;
    const breakoutCount = ranges.filter(r => r > breakoutThreshold).length;
    const breakoutFrequency = breakoutCount / ranges.length;

    // Count reversals (direction changes after sustained moves)
    let reversalCount = 0;
    for (let i = 2; i < ranges.length; i++) {
      const dir1 = priceHistory[i - 1] - priceHistory[i - 2];
      const dir2 = priceHistory[i] - priceHistory[i - 1];
      if ((dir1 > 0 && dir2 < 0) || (dir1 < 0 && dir2 > 0)) {
        if (Math.abs(dir1) > avgRange && Math.abs(dir2) > avgRange) {
          reversalCount++;
        }
      }
    }
    const reversalFrequency = reversalCount / ranges.length;

    // Liquidity score based on session and volatility
    let liquidityScore = 50;
    if (session === 'OVERLAP') liquidityScore = 90;
    else if (session === 'LONDON' || session === 'NY') liquidityScore = 75;
    else if (session === 'ASIAN') liquidityScore = 40;

    // Recommended strategy based on session characteristics
    let recommendedStrategy = 'Scalping in range';
    if (session === 'OVERLAP') {
      recommendedStrategy = 'Trend following with tight stops';
    } else if (session === 'LONDON') {
      recommendedStrategy = 'Breakout trading on London open';
    } else if (session === 'NY') {
      recommendedStrategy = 'Momentum trading on US data';
    } else if (session === 'ASIAN') {
      recommendedStrategy = 'Range trading with wider stops';
    }

    return {
      volatilityProfile,
      averageRange: Math.round(adjustedRange * 100) / 100,
      breakoutFrequency: Math.round(breakoutFrequency * 100),
      reversalFrequency: Math.round(reversalFrequency * 100),
      liquidityScore,
      recommendedStrategy
    };
  }

  public getSessionTimeRemaining(): { hours: number; minutes: number; nextSession: TradingSession } {
    const now = new Date();
    const utcHour = now.getUTCHours();
    const utcMinute = now.getUTCMinutes();
    const utcDay = now.getUTCDay();

    if (utcDay === 0 || utcDay === 6) {
      return { hours: 0, minutes: 0, nextSession: 'ASIAN' };
    }

    const currentMinutes = utcHour * 60 + utcMinute;
    const currentSession = this.getCurrentSession();

    let endHour: number;
    let nextSession: TradingSession;

    switch (currentSession) {
      case 'ASIAN':
        endHour = 7 * 60;
        nextSession = 'LONDON';
        break;
      case 'LONDON':
        endHour = 12 * 60;
        nextSession = 'OVERLAP';
        break;
      case 'OVERLAP':
      case 'NY':
        if (currentSession === 'OVERLAP') {
          endHour = 16 * 60;
        } else {
          endHour = 20 * 60;
        }
        nextSession = 'ASIAN';
        break;
      default:
        endHour = 7 * 60;
        nextSession = 'LONDON';
    }

    let remaining = endHour - currentMinutes;
    if (remaining < 0) {
      remaining += 24 * 60;
    }

    return {
      hours: Math.floor(remaining / 60),
      minutes: remaining % 60,
      nextSession
    };
  }

  public recordSessionData(session: TradingSession, data: number): void {
    const history = this.sessionHistory.get(session) || [];
    history.push(data);
    if (history.length > 1000) history.shift();
    this.sessionHistory.set(session, history);
  }

  public getSessionHistory(session: TradingSession): number[] {
    return this.sessionHistory.get(session) || [];
  }
}

// ============================================================================
// CORRELATION ENGINE
// ============================================================================

class CorrelationEngine {
  private correlationHistory: Map<string, number[]> = new Map();
  private lastCorrelationUpdate: Map<string, number> = new Map();

  constructor() {
    this.initializeCorrelations();
  }

  private initializeCorrelations(): void {
    const symbols = ['DXY', 'US10Y', 'CRUDE', 'SPX'];
    symbols.forEach(s => {
      this.correlationHistory.set(s, []);
      this.lastCorrelationUpdate.set(s, 0);
    });
  }

  public updateCorrelation(symbol: string, value: number): void {
    const history = this.correlationHistory.get(symbol) || [];
    history.push(value);
    if (history.length > 100) history.shift();
    this.correlationHistory.set(symbol, history);
    this.lastCorrelationUpdate.set(symbol, Date.now());
  }

  public getCorrelation(symbol: string): CorrelationData | null {
    const history = this.correlationHistory.get(symbol);
    if (!history || history.length < 20) return null;

    // Calculate correlation coefficient with XAUUSD
    // For demo, we'll simulate some correlation patterns
    const baseCorrelation = this.getBaseCorrelation(symbol);
    const volatility = this.calculateVolatility(history);

    let direction: 'DIRECT' | 'INVERSE' = 'DIRECT';
    let strength: 'WEAK' | 'MODERATE' | 'STRONG' = 'MODERATE';

    if (symbol === 'DXY' || symbol === 'US10Y') {
      direction = 'INVERSE';
    }

    if (Math.abs(baseCorrelation) > 0.7) {
      strength = 'STRONG';
    } else if (Math.abs(baseCorrelation) > 0.4) {
      strength = 'MODERATE';
    } else {
      strength = 'WEAK';
    }

    const recentMove = history.length > 1
      ? ((history[history.length - 1] - history[0]) / history[0]) * 100
      : 0;

    // Calculate signal impact
    let signalImpact: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' = 'NEUTRAL';
    if (symbol === 'DXY') {
      if (recentMove > 0.5) signalImpact = 'NEGATIVE';
      else if (recentMove < -0.5) signalImpact = 'POSITIVE';
    } else if (symbol === 'US10Y') {
      if (recentMove > 0.3) signalImpact = 'NEGATIVE';
      else if (recentMove < -0.3) signalImpact = 'POSITIVE';
    }

    return {
      symbol,
      correlation: baseCorrelation,
      direction,
      strength,
      recentMove,
      signalImpact
    };
  }

  private getBaseCorrelation(symbol: string): number {
    const correlations: Record<string, number> = {
      'DXY': -0.65,     // Strong inverse correlation with gold
      'US10Y': -0.55,   // Moderate inverse correlation
      'CRUDE': 0.45,    // Moderate direct correlation
      'SPX': 0.35      // Weak direct correlation
    };
    return correlations[symbol] || 0;
  }

  private calculateVolatility(data: number[]): number {
    if (data.length < 2) return 0;
    const returns: number[] = [];
    for (let i = 1; i < data.length; i++) {
      returns.push((data[i] - data[i - 1]) / data[i - 1]);
    }
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;
    return Math.sqrt(variance);
  }

  public getCorrelationState(): CorrelationState {
    const dxy = this.getCorrelation('DXY') || this.createDefaultCorrelation('DXY');
    const us10y = this.getCorrelation('US10Y') || this.createDefaultCorrelation('US10Y');
    const crude = this.getCorrelation('CRUDE') || this.createDefaultCorrelation('CRUDE');
    const spx = this.getCorrelation('SPX') || this.createDefaultCorrelation('SPX');

    // Calculate aggregate signal
    let aggregateSignal = 0;
    let signalCount = 0;

    // DXY impact (inverse)
    if (dxy.signalImpact === 'POSITIVE') aggregateSignal += 20;
    if (dxy.signalImpact === 'NEGATIVE') aggregateSignal -= 20;

    // US10Y impact (inverse)
    if (us10y.signalImpact === 'POSITIVE') aggregateSignal += 15;
    if (us10y.signalImpact === 'NEGATIVE') aggregateSignal -= 15;

    // CRUDE impact (direct)
    if (crude.signalImpact === 'POSITIVE') aggregateSignal += 10;
    if (crude.signalImpact === 'NEGATIVE') aggregateSignal -= 10;

    // SPX impact (direct)
    if (spx.signalImpact === 'POSITIVE') aggregateSignal += 5;
    if (spx.signalImpact === 'NEGATIVE') aggregateSignal -= 5;

    return {
      dxy,
      us10y,
      crude,
      spx,
      aggregateSignal: Math.max(-100, Math.min(100, aggregateSignal))
    };
  }

  private createDefaultCorrelation(symbol: string): CorrelationData {
    return {
      symbol,
      correlation: this.getBaseCorrelation(symbol),
      direction: symbol === 'DXY' || symbol === 'US10Y' ? 'INVERSE' : 'DIRECT',
      strength: 'MODERATE',
      recentMove: 0,
      signalImpact: 'NEUTRAL'
    };
  }

  // Simulate correlation updates based on XAUUSD price
  public simulateCorrelations(xauusdPrice: number): void {
    // These would normally come from real market data
    // Simulating realistic movements based on XAUUSD

    // DXY (inverse) - when gold rises, dollar often falls
    const dxyBase = 104.5;
    const dxyMove = -(xauusdPrice - 3274) / 100 * 0.65;
    this.updateCorrelation('DXY', dxyBase + dxyMove);

    // US10Y (inverse) - when gold rises, yields often fall
    const us10yBase = 4.35;
    const us10yMove = -(xauusdPrice - 3274) / 1000 * 0.55;
    this.updateCorrelation('US10Y', us10yBase + us10yMove);

    // Crude (direct) - gold and oil often move together
    const crudeBase = 78.5;
    const crudeMove = (xauusdPrice - 3274) / 100 * 0.45;
    this.updateCorrelation('CRUDE', crudeBase + crudeMove);

    // SPX (weak direct)
    const spxBase = 5280;
    const spxMove = (xauusdPrice - 3274) / 500 * 0.35;
    this.updateCorrelation('SPX', spxBase + spxMove);
  }

  public getExplanation(): string[] {
    const state = this.getCorrelationState();
    const explanations: string[] = [];

    if (state.dxy.signalImpact === 'POSITIVE') {
      explanations.push('DXY weakening - positive for gold');
    } else if (state.dxy.signalImpact === 'NEGATIVE') {
      explanations.push('DXY strengthening - negative for gold');
    }

    if (state.us10y.signalImpact === 'POSITIVE') {
      explanations.push('Treasury yields falling - positive for gold');
    } else if (state.us10y.signalImpact === 'NEGATIVE') {
      explanations.push('Treasury yields rising - negative for gold');
    }

    if (state.aggregateSignal > 30) {
      explanations.push('Multiple correlations aligned bullish');
    } else if (state.aggregateSignal < -30) {
      explanations.push('Multiple correlations aligned bearish');
    }

    return explanations;
  }
}

// ============================================================================
// ECONOMIC EVENT INTELLIGENCE
// ============================================================================

class EconomicEventIntelligence {
  private upcomingEvents: EconomicEvent[] = [];
  private eventHistory: EconomicEvent[] = [];

  constructor() {
    this.initializeUpcomingEvents();
  }

  private initializeUpcomingEvents(): void {
    // Simulate upcoming high-impact events
    const now = Date.now();

    this.upcomingEvents = [
      {
        id: 'FOMC-001',
        name: 'FOMC Rate Decision',
        country: 'US',
        impact: 'CRITICAL',
        datetime: now + 86400000 * 2, // 2 days from now
        forecast: '5.25%',
        previous: '5.50%',
        actual: null,
        volatilityImpact: 85,
        directionalBias: 'NEUTRAL'
      },
      {
        id: 'NFP-001',
        name: 'Non-Farm Payrolls',
        country: 'US',
        impact: 'HIGH',
        datetime: now + 86400000 * 5, // 5 days from now
        forecast: '185K',
        previous: '175K',
        actual: null,
        volatilityImpact: 75,
        directionalBias: 'NEUTRAL'
      },
      {
        id: 'CPI-001',
        name: 'Consumer Price Index',
        country: 'US',
        impact: 'HIGH',
        datetime: now + 86400000 * 7, // 1 week from now
        forecast: '3.1%',
        previous: '3.4%',
        actual: null,
        volatilityImpact: 70,
        directionalBias: 'BEARISH'
      },
      {
        id: 'GDP-001',
        name: 'GDP Growth Rate',
        country: 'US',
        impact: 'HIGH',
        datetime: now + 86400000 * 10,
        forecast: '2.1%',
        previous: '2.0%',
        actual: null,
        volatilityImpact: 65,
        directionalBias: 'NEUTRAL'
      }
    ];
  }

  public getUpcomingEvents(): EconomicEvent[] {
    const now = Date.now();
    return this.upcomingEvents
      .filter(e => e.datetime > now)
      .sort((a, b) => a.datetime - b.datetime);
  }

  public getEventsInNext24Hours(): EconomicEvent[] {
    const now = Date.now();
    const tomorrow = now + 86400000;

    return this.upcomingEvents.filter(e =>
      e.datetime >= now && e.datetime <= tomorrow
    );
  }

  public shouldSuppressSignals(): { suppress: boolean; reason: string } {
    const now = Date.now();
    const next24h = this.getEventsInNext24Hours();

    if (next24h.length > 0) {
      const critical = next24h.find(e => e.impact === 'CRITICAL');
      if (critical) {
        return {
          suppress: true,
          reason: `Critical event in 24h: ${critical.name}`
        };
      }

      const highImpact = next24h.filter(e => e.impact === 'HIGH');
      if (highImpact.length >= 2) {
        return {
          suppress: true,
          reason: 'Multiple high-impact events in next 24h'
        };
      }
    }

    return { suppress: false, reason: '' };
  }

  public getVolatilityMode(): 'NORMAL' | 'ELEVATED' | 'HIGH_VOLATILITY' {
    const next24h = this.getEventsInNext24Hours();
    const avgImpact = next24h.reduce((sum, e) => {
      const impactValues: Record<string, number> = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
      return sum + (impactValues[e.impact] || 0);
    }, 0) / Math.max(next24h.length, 1);

    if (avgImpact >= 3.5) return 'HIGH_VOLATILITY';
    if (avgImpact >= 2) return 'ELEVATED';
    return 'NORMAL';
  }

  public adjustRiskParameters(baseRisk: number): { riskMultiplier: number; stopWidening: number } {
    const mode = this.getVolatilityMode();

    switch (mode) {
      case 'HIGH_VOLATILITY':
        return { riskMultiplier: 0.5, stopWidening: 1.5 };
      case 'ELEVATED':
        return { riskMultiplier: 0.75, stopWidening: 1.2 };
      default:
        return { riskMultiplier: 1.0, stopWidening: 1.0 };
    }
  }
}

// Export singleton instances
export const sessionIntelligence = new SessionIntelligence();
export const correlationEngine = new CorrelationEngine();
export const eventIntelligence = new EconomicEventIntelligence();

export default {
  sessionIntelligence,
  correlationEngine,
  eventIntelligence
};
