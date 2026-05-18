"""
Candle Aggregator Service

Aggregates tick data into multi-timeframe OHLCV candles.
"""

import asyncio
from typing import Dict, Optional, List, Callable
from datetime import datetime
from dataclasses import dataclass, field

from app.models.schemas import OHLCV, Timeframe
from app.utils.logger import logger


# Timeframe intervals in seconds
TIMEFRAME_INTERVALS: Dict[Timeframe, int] = {
    Timeframe.M1: 60,
    Timeframe.M5: 300,
    Timeframe.M15: 900,
    Timeframe.H1: 3600,
    Timeframe.H4: 14400,
    Timeframe.D1: 86400,
}


@dataclass
class CandleBuffer:
    """Buffer for aggregating ticks into a candle."""
    timeframe: Timeframe
    interval: int
    current_candle: Optional[OHLCV] = None
    history: List[OHLCV] = field(default_factory=list)
    max_history: int = 200

    def update(self, tick_bid: float, tick_ask: float, timestamp_ms: int) -> Optional[OHLCV]:
        """
        Update candle buffer with new tick.
        Returns completed candle if candle period has ended.
        """
        timestamp_sec = timestamp_ms // 1000
        candle_time = (timestamp_sec // self.interval) * self.interval

        price = (tick_bid + tick_ask) / 2

        # Check if we need a new candle
        if self.current_candle is None or self.current_candle.time < candle_time:
            # Complete current candle if exists
            completed = None
            if self.current_candle is not None:
                completed = self.current_candle
                self.history.append(completed)
                if len(self.history) > self.max_history:
                    self.history.pop(0)

            # Start new candle
            self.current_candle = OHLCV(
                time=candle_time,
                open=price,
                high=price,
                low=price,
                close=price,
                volume=1
            )
            return completed

        # Update current candle
        self.current_candle.high = max(self.current_candle.high, price)
        self.current_candle.low = min(self.current_candle.low, price)
        self.current_candle.close = price
        self.current_candle.volume += 1

        return None

    def get_current_candle(self) -> Optional[OHLCV]:
        return self.current_candle

    def get_history(self, count: Optional[int] = None) -> List[OHLCV]:
        """Get candle history, optionally limited to last N candles."""
        if count is None:
            return list(self.history)
        return list(self.history[-count:])


class CandleAggregator:
    """
    Service for aggregating ticks into multi-timeframe candles.

    Features:
    - Real-time candle aggregation
    - Multi-timeframe support (M1, M5, M15, H1, H4, D1)
    - Historical data storage
    - Callback notifications on candle completion
    """

    def __init__(self):
        self._buffers: Dict[Timeframe, CandleBuffer] = {}
        self._callbacks: List[Callable] = []
        self._running = False

        # Initialize buffers for all timeframes
        for tf in Timeframe:
            interval = TIMEFRAME_INTERVALS[tf]
            self._buffers[tf] = CandleBuffer(
                timeframe=tf,
                interval=interval
            )

        logger.info("CandleAggregator initialized")

    async def process_tick(self, tick: dict) -> Dict[Timeframe, Optional[OHLCV]]:
        """
        Process a tick and update all timeframe buffers.
        Returns dict of completed candles by timeframe.
        """
        tick_bid = tick["bid"]
        tick_ask = tick["ask"]
        timestamp = tick["time"]

        completed: Dict[Timeframe, Optional[OHLCV]] = {}

        # Update all timeframe buffers
        for tf, buffer in self._buffers.items():
            completed_candle = buffer.update(tick_bid, tick_ask, timestamp)
            if completed_candle:
                completed[tf] = completed_candle
                # Notify callbacks
                await self._notify_candle_completed(tf, completed_candle)

        return completed

    async def _notify_candle_completed(self, timeframe: Timeframe, candle: OHLCV):
        """Notify registered callbacks of completed candle."""
        for callback in self._callbacks:
            try:
                if asyncio.iscoroutinefunction(callback):
                    await callback(timeframe, candle)
                else:
                    callback(timeframe, candle)
            except Exception as e:
                logger.error(f"Error in candle callback: {e}")

    def get_candle(self, timeframe: Timeframe) -> Optional[OHLCV]:
        """Get current (incomplete) candle for timeframe."""
        buffer = self._buffers.get(timeframe)
        if buffer:
            return buffer.get_current_candle()
        return None

    def get_history(self, timeframe: Timeframe, count: Optional[int] = None) -> List[OHLCV]:
        """Get historical candles for timeframe."""
        buffer = self._buffers.get(timeframe)
        if buffer:
            return buffer.get_history(count)
        return []

    def get_all_current_candles(self) -> Dict[Timeframe, OHLCV]:
        """Get current candle for all timeframes."""
        return {
            tf: buffer.get_current_candle()
            for tf, buffer in self._buffers.items()
            if buffer.get_current_candle() is not None
        }

    def get_all_history(self, count: int = 100) -> Dict[Timeframe, List[OHLCV]]:
        """Get historical candles for all timeframes."""
        return {
            tf: buffer.get_history(count)
            for tf, buffer in self._buffers.items()
        }

    def register_callback(self, callback: Callable):
        """Register callback for candle completion events."""
        if callback not in self._callbacks:
            self._callbacks.append(callback)
            logger.info(f"Registered candle callback: {callback.__name__}")

    def unregister_callback(self, callback: Callable):
        """Unregister callback."""
        if callback in self._callbacks:
            self._callbacks.remove(callback)

    def load_historical_candles(self, timeframe: Timeframe, candles: List[OHLCV]):
        """Load historical candles into buffer."""
        buffer = self._buffers.get(timeframe)
        if buffer:
            buffer.history = candles[-buffer.max_history:]
            logger.info(f"Loaded {len(candles)} historical candles for {timeframe.value}")

    def reset(self):
        """Reset all buffers."""
        for buffer in self._buffers.values():
            buffer.current_candle = None
            buffer.history = []
        logger.info("CandleAggregator reset")


# Singleton instance
candle_aggregator = CandleAggregator()
