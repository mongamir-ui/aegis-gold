"""
Market Regime Engine

Classifies market conditions for signal generation.
"""

from typing import Dict, List, Optional
from dataclasses import dataclass
from datetime import datetime

from app.models.schemas import MarketRegime, TradingSession, OHLCV
from app.indicators.technical import IndicatorEngine, IndicatorResult
from app.utils.logger import logger


@dataclass
class RegimeAnalysis:
    """Market regime analysis result."""
    regime: MarketRegime
    confidence: float
    characteristics: List[str]
    duration: int  # candles in this regime
    trend_strength: float  # 0-100


class RegimeEngine:
    """
    Market regime classification engine.

    Classifies market into:
    - trending: Strong directional movement
    - ranging: Sideways consolidation
    - compression: Low volatility squeeze
    - expansion: High volatility breakout
    - exhaustion: Trend reversal signals
    """

    def __init__(self):
        self.current_regime = MarketRegime.RANGING
        self.regime_duration = 0
        self.previous_regime = None
        self.transition_history: List[Dict] = []

    def analyze(
        self,
        candles: List[OHLCV],
        indicators: IndicatorResult,
        current_price: float
    ) -> RegimeAnalysis:
        """
        Analyze market and determine current regime.

        Args:
            candles: Recent price candles
            indicators: Calculated technical indicators
            current_price: Current XAUUSD price

        Returns:
            RegimeAnalysis with regime classification
        """
        if len(candles) < 20:
            return RegimeAnalysis(
                regime=MarketRegime.RANGING,
                confidence=0.5,
                characteristics=["Insufficient data"],
                duration=0,
                trend_strength=50
            )

        characteristics = []
        regime_scores = {
            MarketRegime.TRENDING: 0,
            MarketRegime.RANGING: 0,
            MarketRegime.COMPRESSION: 0,
            MarketRegime.EXPANSION: 0,
            MarketRegime.EXHAUSTION: 0
        }

        # 1. Check for compression (Bollinger squeeze)
        bb_width = indicators.bollinger.width
        if bb_width < 0.3:  # Squeeze threshold
            regime_scores[MarketRegime.COMPRESSION] += 30
            characteristics.append(f"Bollinger squeeze detected (width: {bb_width:.2f}%)")

        # 2. Check for expansion
        atr_percent = indicators.atr_percent
        if atr_percent > 0.15:
            regime_scores[MarketRegime.EXPANSION] += 25
            characteristics.append(f"High ATR volatility ({atr_percent:.2f}%)")

        # 3. Check for trending conditions
        ema_alignment = indicators.ema_stack.alignment
        if ema_alignment == "bull_stack":
            regime_scores[MarketRegime.TRENDING] += 35
            characteristics.append("Bullish EMA alignment")
        elif ema_alignment == "bear_stack":
            regime_scores[MarketRegime.TRENDING] += 35
            characteristics.append("Bearish EMA alignment")

        # 4. Check for exhaustion (stochastic extremes)
        stoch = indicators.stochastic
        if stoch.signal == "overbought" and ema_alignment == "bull_stack":
            regime_scores[MarketRegime.EXHAUSTION] += 25
            characteristics.append("Overbought with bullish trend")
        elif stoch.signal == "oversold" and ema_alignment == "bear_stack":
            regime_scores[MarketRegime.EXHAUSTION] += 25
            characteristics.append("Oversold with bearish trend")

        # 5. Check for ranging (low volatility, mixed signals)
        if bb_width < 0.5 and atr_percent < 0.1 and ema_alignment == "mixed":
            regime_scores[MarketRegime.RANGING] += 40
            characteristics.append("Range-bound consolidation")

        # Determine dominant regime
        new_regime = max(regime_scores, key=regime_scores.get)
        max_score = regime_scores[new_regime]

        # Calculate confidence
        total_score = sum(regime_scores.values())
        confidence = max_score / total_score if total_score > 0 else 0.5

        # Track regime duration and transitions
        if new_regime == self.current_regime:
            self.regime_duration += 1
        else:
            if self.current_regime != new_regime:
                self._record_transition(self.current_regime, new_regime)
            self.previous_regime = self.current_regime
            self.current_regime = new_regime
            self.regime_duration = 1

        # Calculate trend strength
        trend_strength = self._calculate_trend_strength(candles, indicators)

        return RegimeAnalysis(
            regime=new_regime,
            confidence=confidence,
            characteristics=characteristics,
            duration=self.regime_duration,
            trend_strength=trend_strength
        )

    def _calculate_trend_strength(self, candles: List[OHLCV], indicators: IndicatorResult) -> float:
        """Calculate trend strength score (0-100)."""
        if len(candles) < 20:
            return 50

        closes = [c.close for c in candles[-20:]]
        price_range = max(closes) - min(closes)
        avg_price = sum(closes) / len(closes)

        # Normalize by price
        range_percent = (price_range / avg_price) * 100 if avg_price != 0 else 0

        # Combine with ADX-like measure
        changes = [closes[i] - closes[i-1] for i in range(1, len(closes))]
        avg_change = sum(abs(c) for c in changes) / len(changes)

        # Score based on range and volatility
        strength = min(100, range_percent * 10 + indicators.adx * 0.5)

        return float(strength)

    def _record_transition(self, from_regime: MarketRegime, to_regime: MarketRegime):
        """Record regime transition for analysis."""
        self.transition_history.append({
            "from": from_regime.value,
            "to": to_regime.value,
            "timestamp": int(datetime.now().timestamp() * 1000),
            "duration": self.regime_duration
        })
        logger.info(f"Regime transition: {from_regime.value} -> {to_regime.value}")

    def get_current_regime(self) -> MarketRegime:
        """Get current market regime."""
        return self.current_regime

    def get_regime_transitions(self) -> List[Dict]:
        """Get regime transition history."""
        return self.transition_history[-20:]  # Last 20 transitions

    def reset(self):
        """Reset regime engine state."""
        self.current_regime = MarketRegime.RANGING
        self.regime_duration = 0
        self.previous_regime = None
        self.transition_history = []


# Singleton instance
regime_engine = RegimeEngine()
