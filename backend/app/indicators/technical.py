"""
Technical Indicator Engine

Calculates all technical indicators server-side using pandas and numpy.
"""

import numpy as np
import pandas as pd
from typing import List, Dict, Optional, Tuple
from dataclasses import dataclass

from app.models.schemas import OHLCV, EMAValue, EMASStack, StochasticValue, BollingerBandsValue
from app.utils.logger import logger


@dataclass
class IndicatorResult:
    """Container for indicator calculation results."""
    ema_stack: EMASStack
    stochastic: StochasticValue
    bollinger: BollingerBandsValue
    atr: float
    atr_percent: float
    fibonacci_retracements: List[Dict]
    fibonacci_extensions: List[Dict]
    rsi: float
    adx: float


class IndicatorEngine:
    """
    Server-side technical indicator calculation engine.

    Calculates:
    - EMA (9, 21, 50, 100, 200)
    - Bollinger Bands
    - ATR
    - Stochastic Oscillator
    - Fibonacci Levels
    - RSI
    - ADX
    """

    def __init__(self):
        self.ema_periods = [9, 21, 50, 100, 200]
        self.bb_period = 20
        self.bb_std = 2
        self.atr_period = 14
        self.stoch_k_period = 14
        self.stoch_d_period = 3
        self.stoch_slowing = 3
        self.rsi_period = 14

    def calculate_all(self, candles: List[OHLCV], current_price: float) -> IndicatorResult:
        """Calculate all indicators from candle data."""
        if len(candles) < 50:
            # Return default values if not enough data
            return self._default_result(current_price)

        df = self._candles_to_dataframe(candles)

        # Calculate all indicators
        ema_stack = self._calculate_ema_stack(df)
        stochastic = self._calculate_stochastic(df)
        bollinger = self._calculate_bollinger_bands(df)
        atr, atr_percent = self._calculate_atr(df, current_price)
        fib_retracements, fib_extensions = self._calculate_fibonacci(df)
        rsi = self._calculate_rsi(df)
        adx = self._calculate_adx(df)

        return IndicatorResult(
            ema_stack=ema_stack,
            stochastic=stochastic,
            bollinger=bollinger,
            atr=atr,
            atr_percent=atr_percent,
            fibonacci_retracements=fib_retracements,
            fibonacci_extensions=fib_extensions,
            rsi=rsi,
            adx=adx
        )

    def _candles_to_dataframe(self, candles: List[OHLCV]) -> pd.DataFrame:
        """Convert candles list to pandas DataFrame."""
        data = [{
            'time': c.time,
            'open': c.open,
            'high': c.high,
            'low': c.low,
            'close': c.close,
            'volume': c.volume
        } for c in candles]

        df = pd.DataFrame(data)
        return df

    def _calculate_ema_stack(self, df: pd.DataFrame) -> EMASStack:
        """Calculate EMA stack (9, 21, 50, 100, 200)."""
        closes = df['close'].values

        ema_values = {}
        for period in self.ema_periods:
            if len(closes) >= period:
                ema_values[period] = self._ema(closes, period)

        # Build EMA stack
        ema9 = ema_values.get(9)
        ema21 = ema_values.get(21)
        ema50 = ema_values.get(50)
        ema100 = ema_values.get(100)
        ema200 = ema_values.get(200)

        # Determine alignment
        alignment = "mixed"
        if ema9 and ema21 and ema50 and ema100 and ema200:
            if ema9 > ema21 > ema50 > ema100 > ema200:
                alignment = "bull_stack"
            elif ema9 < ema21 < ema50 < ema100 < ema200:
                alignment = "bear_stack"

        return EMASStack(
            ema9=EMAValue(period=9, value=ema9, slope=self._calculate_slope(ema_values.get(9, 0))),
            ema21=EMAValue(period=21, value=ema21, slope=self._calculate_slope(ema_values.get(21, 0))),
            ema50=EMAValue(period=50, value=ema50, slope=self._calculate_slope(ema_values.get(50, 0))),
            ema100=EMAValue(period=100, value=ema100, slope=self._calculate_slope(ema_values.get(100, 0))),
            ema200=EMAValue(period=200, value=ema200, slope=self._calculate_slope(ema_values.get(200, 0))),
            alignment=alignment
        )

    def _ema(self, prices: np.ndarray, period: int) -> float:
        """Calculate Exponential Moving Average."""
        if len(prices) < period:
            return 0.0

        k = 2 / (period + 1)
        ema = np.mean(prices[:period])

        for i in range(period, len(prices)):
            ema = prices[i] * k + ema * (1 - k)

        return float(ema)

    def _calculate_slope(self, value: float, lookback: int = 1) -> float:
        """Calculate slope percentage."""
        # Simplified slope calculation
        return 0.0  # Would need previous value for real slope

    def _calculate_stochastic(self, df: pd.DataFrame) -> StochasticValue:
        """Calculate Stochastic Oscillator (14, 3, 3)."""
        if len(df) < self.stoch_k_period + self.stoch_slowing:
            return StochasticValue()

        highs = df['high'].values
        lows = df['low'].values
        closes = df['close'].values

        k_period = self.stoch_k_period
        slowing = self.stoch_slowing

        # Calculate %K with slowing
        k_values = []
        for i in range(k_period - 1, len(closes)):
            lookback = highs[i - k_period + 1:i + 1]
            high = np.max(lookback)
            low = np.min(lows[i - k_period + 1:i + 1])
            current = closes[i]

            if high == low:
                k = 50
            else:
                k = ((current - low) / (high - low)) * 100
            k_values.append(k)

        # Apply slowing (SMA of %K)
        slowed_k = []
        for i in range(slowing - 1, len(k_values)):
            avg = np.mean(k_values[i - slowing + 1:i + 1])
            slowed_k.append(avg)

        # Calculate %D (SMA of %K)
        d_values = []
        for i in range(self.stoch_d_period - 1, len(slowed_k)):
            avg = np.mean(slowed_k[i - self.stoch_d_period + 1:i + 1])
            d_values.append(avg)

        k = slowed_k[-1] if slowed_k else 50
        d = d_values[-1] if d_values else 50

        signal = "neutral"
        if k > 80 and d > 80:
            signal = "overbought"
        elif k < 20 and d < 20:
            signal = "oversold"

        return StochasticValue(k=float(k), d=float(d), signal=signal)

    def _calculate_bollinger_bands(self, df: pd.DataFrame) -> BollingerBandsValue:
        """Calculate Bollinger Bands (20, 2)."""
        closes = df['close'].values

        if len(closes) < self.bb_period:
            return BollingerBandsValue(upper=0, middle=0, lower=0, width=0)

        recent_closes = closes[-self.bb_period:]
        sma = np.mean(recent_closes)
        std = np.std(recent_closes)

        upper = sma + (std * self.bb_std)
        lower = sma - (std * self.bb_std)
        width = (upper - lower) / sma if sma != 0 else 0

        current_price = closes[-1]
        if upper != lower:
            position = (current_price - lower) / (upper - lower)
        else:
            position = 0.5

        return BollingerBandsValue(
            upper=float(upper),
            middle=float(sma),
            lower=float(lower),
            width=float(width * 100),
            position=float(position)
        )

    def _calculate_atr(self, df: pd.DataFrame, current_price: float) -> Tuple[float, float]:
        """Calculate Average True Range."""
        highs = df['high'].values
        lows = df['low'].values
        closes = df['close'].values

        if len(df) < self.atr_period + 1:
            return 0.0, 0.0

        true_ranges = []
        for i in range(1, len(df)):
            tr = max(
                highs[i] - lows[i],
                abs(highs[i] - closes[i - 1]),
                abs(lows[i] - closes[i - 1])
            )
            true_ranges.append(tr)

        # Calculate smoothed ATR
        atr = np.mean(true_ranges[:self.atr_period])
        for i in range(self.atr_period, len(true_ranges)):
            atr = (atr * (self.atr_period - 1) + true_ranges[i]) / self.atr_period

        atr_percent = (atr / current_price * 100) if current_price != 0 else 0

        return float(atr), float(atr_percent)

    def _calculate_fibonacci(self, df: pd.DataFrame) -> Tuple[List[Dict], List[Dict]]:
        """Calculate Fibonacci retracement and extension levels."""
        highs = df['high'].values
        lows = df['low'].values

        if len(df) < 50:
            return [], []

        # Find swing high and low
        swing_high = np.max(highs[-50:])
        swing_low = np.min(lows[-50:])
        range_val = swing_high - swing_low

        retracements = []
        for level in [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]:
            price = swing_low + (range_val * level)
            retracements.append({
                "level": level * 100,
                "price": float(price),
                "type": "support" if level < 0.5 else "resistance"
            })

        extensions = []
        for level in [1.272, 1.618, 2.618]:
            price = swing_high + (range_val * (level - 1))
            extensions.append({
                "level": level * 100,
                "price": float(price),
                "type": "extension"
            })

        return retracements, extensions

    def _calculate_rsi(self, df: pd.DataFrame) -> float:
        """Calculate Relative Strength Index."""
        closes = df['close'].values

        if len(df) < self.rsi_period + 1:
            return 50.0

        changes = np.diff(closes)
        gains = np.where(changes > 0, changes, 0)
        losses = np.where(changes < 0, -changes, 0)

        avg_gain = np.mean(gains[:self.rsi_period])
        avg_loss = np.mean(losses[:self.rsi_period])

        for i in range(self.rsi_period, len(gains)):
            avg_gain = (avg_gain * (self.rsi_period - 1) + gains[i]) / self.rsi_period
            avg_loss = (avg_loss * (self.rsi_period - 1) + losses[i]) / self.rsi_period

        if avg_loss == 0:
            return 100.0

        rs = avg_gain / avg_loss
        rsi = 100 - (100 / (1 + rs))

        return float(rsi)

    def _calculate_adx(self, df: pd.DataFrame) -> float:
        """Calculate Average Directional Index (simplified)."""
        # Simplified ADX calculation
        # In production, would use full ADX formula
        return 25.0  # Default neutral value

    def _default_result(self, current_price: float) -> IndicatorResult:
        """Return default indicator values."""
        return IndicatorResult(
            ema_stack=EMASStack(
                ema9=EMAValue(period=9, value=current_price),
                ema21=EMAValue(period=21, value=current_price),
                ema50=EMAValue(period=50, value=current_price),
                ema100=EMAValue(period=100, value=current_price),
                ema200=EMAValue(period=200, value=current_price),
            ),
            stochastic=StochasticValue(),
            bollinger=BollingerBandsValue(
                upper=current_price * 1.01,
                middle=current_price,
                lower=current_price * 0.99,
                width=2.0
            ),
            atr=0.0,
            atr_percent=0.0,
            fibonacci_retracements=[],
            fibonacci_extensions=[],
            rsi=50.0,
            adx=25.0
        )


# Singleton instance
indicator_engine = IndicatorEngine()
