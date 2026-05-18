"""
Signal Generation Engine

Generates trading signals based on indicator confluence and regime analysis.
"""

import uuid
from typing import List, Optional, Dict
from dataclasses import dataclass
from datetime import datetime

from app.models.schemas import (
    Signal, SignalDirection, SignalReasoning, TakeProfitLevel,
    MarketRegime, TradingSession, Timeframe
)
from app.indicators.technical import IndicatorResult
from app.indicators.regime import RegimeAnalysis
from app.utils.logger import logger


@dataclass
class SignalScoring:
    """Signal scoring components."""
    htf_trend_alignment: float  # 25%
    ema_structure: float  # 15%
    fibonacci_confluence: float  # 15%
    momentum_confirmation: float  # 15%
    volatility_quality: float  # 10%
    session_quality: float  # 10%
    risk_reward: float  # 10%
    total: float


class SignalEngine:
    """
    Trading signal generation engine.

    Evaluates market conditions and generates:
    - LONG signals
    - SHORT signals
    - WATCHLIST entries
    """

    def __init__(self):
        self.active_signals: List[Signal] = []
        self.signal_history: List[Signal] = []
        self.min_confidence = 60  # Minimum AI confidence to publish
        self.min_rr = 1.5  # Minimum risk:reward ratio

    async def evaluate(
        self,
        current_price: float,
        indicators: IndicatorResult,
        regime: RegimeAnalysis,
        session: TradingSession,
        atr: float
    ) -> Optional[Signal]:
        """
        Evaluate market conditions and generate signal if criteria met.

        Args:
            current_price: Current XAUUSD price
            indicators: Technical indicator results
            regime: Market regime analysis
            session: Current trading session
            atr: Current ATR value

        Returns:
            Signal if criteria met, None otherwise
        """
        # Determine direction bias
        direction = self._determine_direction(indicators, regime)
        if direction is None:
            return None

        # Calculate scoring
        scoring = self._calculate_scoring(indicators, regime, session)

        # Check minimum thresholds
        if scoring.total < self.min_confidence:
            return None

        # Calculate trade levels
        levels = self._calculate_levels(direction, current_price, atr, regime.regime)

        # Check R:R ratio
        risk = abs(current_price - levels["stop_loss"])
        reward = abs(levels["take_profits"][0]["level"] - current_price)
        rr_ratio = reward / risk if risk > 0 else 0

        if rr_ratio < self.min_rr:
            return None

        # Generate signal
        signal = Signal(
            id=f"SIG-{uuid.uuid4().hex[:12]}",
            direction=direction,
            symbol="XAUUSD",
            entry_zone_min=current_price - 0.5,
            entry_zone_max=current_price + 0.5,
            stop_loss=levels["stop_loss"],
            take_profits=[
                TakeProfitLevel(level=tp["level"], percent=tp["percent"])
                for tp in levels["take_profits"]
            ],
            risk_reward=round(rr_ratio, 1),
            probability_score=int(scoring.total),
            ai_confidence=int(scoring.total),
            timeframe_alignment=["D1", "H4", "H1", "M15", "M5"],
            regime=regime.regime,
            volatility_condition=regime.regime.value,
            invalidation_level=levels["invalidation"],
            reasoning=self._generate_reasoning(direction, indicators, regime, scoring),
            timestamp=int(datetime.now().timestamp() * 1000),
            expires_at=int(datetime.now().timestamp() * 1000) + 3600000,  # 1 hour
            status="active"
        )

        # Add to active signals
        self.active_signals.append(signal)
        logger.info(f"Generated {direction.value} signal: {signal.id}, confidence: {scoring.total}")

        return signal

    def _determine_direction(
        self,
        indicators: IndicatorResult,
        regime: RegimeAnalysis
    ) -> Optional[SignalDirection]:
        """Determine signal direction based on indicators and regime."""
        # Skip certain regimes
        if regime.regime in [MarketRegime.EXHAUSTION, MarketRegime.RANGING]:
            return None

        ema_alignment = indicators.ema_stack.alignment
        stoch = indicators.stochastic
        current_price = indicators.bollinger.middle

        long_conditions = (
            ema_alignment == "bull_stack" and
            (stoch.signal == "oversold" or stoch.k < 30)
        )

        short_conditions = (
            ema_alignment == "bear_stack" and
            (stoch.signal == "overbought" or stoch.k > 70)
        )

        if long_conditions:
            return SignalDirection.LONG
        elif short_conditions:
            return SignalDirection.SHORT

        # Watchlist conditions
        if regime.regime == MarketRegime.COMPRESSION:
            return SignalDirection.WATCHLIST

        return None

    def _calculate_scoring(
        self,
        indicators: IndicatorResult,
        regime: RegimeAnalysis,
        session: TradingSession
    ) -> SignalScoring:
        """Calculate multi-factor signal scoring."""
        # HTF Trend Alignment (25%)
        htf_alignment = 50
        if indicators.ema_stack.alignment == "bull_stack":
            htf_alignment = 100
        elif indicators.ema_stack.alignment == "bear_stack":
            htf_alignment = 0

        # EMA Structure (15%)
        ema_structure = 50
        if indicators.ema_stack.alignment == "bull_stack":
            ema_structure = 100
        elif indicators.ema_stack.alignment == "bear_stack":
            ema_structure = 0

        # Fibonacci Confluence (15%) - simplified
        fib_confluence = 50

        # Momentum Confirmation (15%)
        momentum = 50
        if indicators.stochastic.signal == "oversold":
            momentum += 30
        elif indicators.stochastic.signal == "overbought":
            momentum -= 30
        momentum = max(0, min(100, momentum))

        # Volatility Quality (10%)
        volatility = 50
        if regime.regime == MarketRegime.COMPRESSION:
            volatility += 30
        elif regime.regime == MarketRegime.EXPANSION:
            volatility += 20

        # Session Quality (10%)
        session_quality = {
            TradingSession.OVERLAP: 90,
            TradingSession.LONDON: 80,
            TradingSession.NY: 80,
            TradingSession.ASIAN: 40,
            TradingSession.CLOSED: 0
        }.get(session, 50)

        # Risk Reward (10%) - estimated
        risk_reward = 70

        # Calculate total
        total = (
            htf_alignment * 0.25 +
            ema_structure * 0.15 +
            fib_confluence * 0.15 +
            momentum * 0.15 +
            volatility * 0.10 +
            session_quality * 0.10 +
            risk_reward * 0.10
        )

        return SignalScoring(
            htf_trend_alignment=htf_alignment,
            ema_structure=ema_structure,
            fibonacci_confluence=fib_confluence,
            momentum_confirmation=momentum,
            volatility_quality=volatility,
            session_quality=session_quality,
            risk_reward=risk_reward,
            total=round(total, 1)
        )

    def _calculate_levels(
        self,
        direction: SignalDirection,
        current_price: float,
        atr: float,
        regime: MarketRegime
    ) -> Dict:
        """Calculate entry, stop loss, and take profit levels."""
        # ATR multiplier based on regime
        atr_multiplier = {
            MarketRegime.TRENDING: 1.5,
            MarketRegime.COMPRESSION: 1.2,
            MarketRegime.EXPANSION: 2.0,
            MarketRegime.EXHAUSTION: 2.0
        }.get(regime, 1.5)

        sl_distance = atr * atr_multiplier

        if direction == SignalDirection.LONG:
            stop_loss = current_price - sl_distance
            invalidation = current_price - (sl_distance * 0.5)
            take_profits = [
                {"level": current_price + sl_distance * 1.5, "percent": 1.5},
                {"level": current_price + sl_distance * 2.5, "percent": 2.5},
                {"level": current_price + sl_distance * 4.0, "percent": 4.0}
            ]
        else:
            stop_loss = current_price + sl_distance
            invalidation = current_price + (sl_distance * 0.5)
            take_profits = [
                {"level": current_price - sl_distance * 1.5, "percent": 1.5},
                {"level": current_price - sl_distance * 2.5, "percent": 2.5},
                {"level": current_price - sl_distance * 4.0, "percent": 4.0}
            ]

        return {
            "stop_loss": round(stop_loss, 2),
            "invalidation": round(invalidation, 2),
            "take_profits": [
                {"level": round(tp["level"], 2), "percent": tp["percent"]}
                for tp in take_profits
            ]
        }

    def _generate_reasoning(
        self,
        direction: SignalDirection,
        indicators: IndicatorResult,
        regime: RegimeAnalysis,
        scoring: SignalScoring
    ) -> SignalReasoning:
        """Generate detailed signal reasoning."""
        supporting = []
        risk_factors = []
        indicator_list = []

        # Primary reasoning
        if direction == SignalDirection.LONG:
            primary = "Bullish momentum aligned with higher timeframe trend"
        else:
            primary = "Bearish momentum aligned with higher timeframe trend"

        # Supporting factors
        if indicators.ema_stack.alignment != "mixed":
            alignment = indicators.ema_stack.alignment.replace("_", " ").title()
            supporting.append(f"{alignment} EMA alignment confirmed")
            indicator_list.append({
                "name": "EMA Stack",
                "contribution": 15,
                "state": alignment,
                "direction": direction.value
            })

        if indicators.stochastic.signal != "neutral":
            supporting.append(f"Stochastic {indicators.stochastic.signal}")
            indicator_list.append({
                "name": "Stochastic",
                "contribution": 15,
                "state": f"{indicators.stochastic.signal} ({indicators.stochastic.k:.1f})",
                "direction": direction.value
            })

        if regime.regime == MarketRegime.COMPRESSION:
            supporting.append("Bollinger squeeze detected - volatility expansion incoming")
            risk_factors.append("False breakout possible during squeeze release")

        if regime.regime == MarketRegime.EXHAUSTION:
            risk_factors.append("Regime showing exhaustion - reversal risk elevated")

        return SignalReasoning(
            primary=primary,
            supporting=supporting,
            indicators=indicator_list,
            risk_factors=risk_factors
        )

    def get_active_signals(self) -> List[Signal]:
        """Get all active signals."""
        return [s for s in self.active_signals if s.status == "active"]

    def expire_signals(self):
        """Expire signals that have passed their expiration time."""
        now = int(datetime.now().timestamp() * 1000)
        for signal in self.active_signals:
            if signal.expires_at < now and signal.status == "active":
                signal.status = "expired"
                logger.info(f"Signal expired: {signal.id}")

    def remove_signal(self, signal_id: str):
        """Remove a signal from active list."""
        self.active_signals = [
            s for s in self.active_signals if s.id != signal_id
        ]

    def reset(self):
        """Reset signal engine."""
        self.signal_history.extend(self.active_signals)
        self.active_signals = []


# Singleton instance
signal_engine = SignalEngine()
