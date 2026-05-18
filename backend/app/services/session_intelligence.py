"""
Session Intelligence Service

Tracks trading sessions and provides session-aware analytics.
"""

from typing import Dict, List
from datetime import datetime
from dataclasses import dataclass
from enum import Enum

from app.models.schemas import TradingSession


class SessionType(Enum):
    ASIAN = "asian"
    LONDON = "london"
    NY = "ny"
    OVERLAP = "overlap"
    CLOSED = "closed"


@dataclass
class SessionMetrics:
    name: str
    volatility_profile: str  # low, medium, high
    average_range: float
    breakout_frequency: float
    reversal_frequency: float
    liquidity_score: int
    recommended_strategy: str


class SessionIntelligence:
    """
    Tracks trading sessions and provides session-aware analytics.
    """

    def __init__(self):
        self.sessions: Dict[TradingSession, SessionMetrics] = {
            TradingSession.ASIAN: SessionMetrics(
                name="Asian Session",
                volatility_profile="low",
                average_range=8.0,
                breakout_frequency=0.15,
                reversal_frequency=0.25,
                liquidity_score=40,
                recommended_strategy="Range trading with wider stops"
            ),
            TradingSession.LONDON: SessionMetrics(
                name="London Session",
                volatility_profile="high",
                average_range=15.0,
                breakout_frequency=0.35,
                reversal_frequency=0.20,
                liquidity_score=85,
                recommended_strategy="Breakout trading on London open"
            ),
            TradingSession.NY: SessionMetrics(
                name="New York Session",
                volatility_profile="high",
                average_range=14.0,
                breakout_frequency=0.30,
                reversal_frequency=0.22,
                liquidity_score=80,
                recommended_strategy="Momentum trading on US data"
            ),
            TradingSession.OVERLAP: SessionMetrics(
                name="London/NY Overlap",
                volatility_profile="very_high",
                average_range=20.0,
                breakout_frequency=0.45,
                reversal_frequency=0.15,
                liquidity_score=95,
                recommended_strategy="Trend following with tight stops"
            ),
            TradingSession.CLOSED: SessionMetrics(
                name="Market Closed",
                volatility_profile="none",
                average_range=0.0,
                breakout_frequency=0.0,
                reversal_frequency=0.0,
                liquidity_score=0,
                recommended_strategy="No trading during closed market"
            )
        }

    def get_session(self) -> TradingSession:
        """Get current trading session based on UTC time."""
        now = datetime.utcnow()
        utc_hour = now.hour
        utc_day = now.weekday()

        # Weekend
        if utc_day >= 5:
            return TradingSession.CLOSED

        # Asian Session: 22:00 - 07:00 UTC
        if utc_hour >= 22 or utc_hour < 7:
            return TradingSession.ASIAN

        # London Session: 07:00 - 12:00 UTC
        if utc_hour >= 7 and utc_hour < 12:
            return TradingSession.LONDON

        # Overlap: 12:00 - 16:00 UTC
        if utc_hour >= 12 and utc_hour < 16:
            return TradingSession.OVERLAP

        # NY Session: 12:00 - 20:00 UTC
        if utc_hour >= 12 and utc_hour < 20:
            return TradingSession.NY

        return TradingSession.CLOSED

    def get_session_metrics(self, session: TradingSession) -> SessionMetrics:
        """Get metrics for a session."""
        return self.sessions.get(session, self.sessions[TradingSession.CLOSED])

    def get_session_info(self) -> Dict:
        """Get comprehensive session information."""
        current = self.get_session()
        metrics = self.get_session_metrics(current)
        now = datetime.utcnow()
        utc_hour = now.hour

        # Calculate time remaining in session
        session_times = {
            TradingSession.ASIAN: {"end": 7, "next": TradingSession.LONDON},
            TradingSession.LONDON: {"end": 12, "next": TradingSession.OVERLAP},
            TradingSession.OVERLAP: {"end": 16, "next": TradingSession.NY},
            TradingSession.NY: {"end": 20, "next": TradingSession.ASIAN},
            TradingSession.CLOSED: {"end": 0, "next": TradingSession.ASIAN}
        }

        time_info = session_times.get(current, {"end": 0, "next": TradingSession.ASIAN})
        remaining = max(0, time_info["end"] - utc_hour)

        return {
            "current_session": current.value,
            "session_name": metrics.name,
            "volatility_profile": metrics.volatility_profile,
            "liquidity_score": metrics.liquidity_score,
            "average_range": metrics.average_range,
            "time_remaining_hours": remaining,
            "next_session": time_info["next"].value,
            "recommended_strategy": metrics.recommended_strategy
        }

    def get_correlation_state(self) -> Dict:
        """Get correlation state with other instruments (simulated)."""
        # In production, these would come from real data
        return {
            "dxy": {
                "symbol": "DXY",
                "correlation": -0.65,
                "direction": "inverse",
                "strength": "strong",
                "recent_move": 0.2,
                "signal_impact": "positive"  # Positive for gold
            },
            "us10y": {
                "symbol": "US10Y",
                "correlation": -0.55,
                "direction": "inverse",
                "strength": "moderate",
                "recent_move": -0.1,
                "signal_impact": "positive"
            },
            "crude": {
                "symbol": "CRUDE",
                "correlation": 0.45,
                "direction": "direct",
                "strength": "moderate",
                "recent_move": 0.3,
                "signal_impact": "positive"
            },
            "spx": {
                "symbol": "SPX",
                "correlation": 0.35,
                "direction": "direct",
                "strength": "weak",
                "recent_move": 0.1,
                "signal_impact": "neutral"
            },
            "aggregate_signal": 15  # -100 to +100
        }


# Singleton instance
session_intelligence = SessionIntelligence()
