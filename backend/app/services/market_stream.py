"""
Deriv WebSocket Market Stream Service

Handles connection to Deriv WebSocket API for real-time XAUUSD tick data.
"""

import asyncio
import json
from typing import Optional, Callable, Dict, Any
from datetime import datetime
import httpx

from app.config import get_settings
from app.utils.logger import logger


class MarketStreamService:
    """
    Service for streaming real-time market data from Deriv WebSocket API.

    Features:
    - WebSocket connection management
    - Automatic reconnection
    - Heartbeat monitoring
    - Stale feed detection
    - Tick buffering
    """

    def __init__(self):
        self.settings = get_settings()
        self.ws_url = self.settings.deriv_api_url
        self.app_id = self.settings.deriv_app_id

        self._ws: Optional[Any] = None
        self._connected = False
        self._connecting = False
        self._running = False
        self._last_tick_time: int = 0
        self._heartbeat_task: Optional[asyncio.Task] = None
        self._reconnect_task: Optional[asyncio.Task] = None
        self._tick_callbacks: list = []
        self._subscription_id: Optional[str] = None

        # Configuration
        self.reconnect_delay = 5  # seconds
        self.heartbeat_interval = 30  # seconds
        self.stale_threshold = 10  # seconds without tick = stale

    async def connect(self) -> bool:
        """Establish WebSocket connection to Deriv API."""
        if self._connected or self._connecting:
            return self._connected

        self._connecting = True

        try:
            # First, authorize with API token
            authorize_response = await self._authorize()
            if not authorize_response:
                logger.error("Failed to authorize with Deriv API")
                self._connecting = False
                return False

            # Now connect to WebSocket
            logger.info(f"Connecting to Deriv WebSocket: {self.ws_url}")
            self._ws = await websockets.connect(
                self.ws_url,
                extra_headers={"origin": "https://app.deriv.com"}
            )

            self._connected = True
            self._connecting = False
            self._running = True

            # Start heartbeat monitoring
            self._heartbeat_task = asyncio.create_task(self._heartbeat_loop())

            logger.info("Successfully connected to Deriv WebSocket")
            return True

        except Exception as e:
            logger.error(f"Failed to connect to Deriv WebSocket: {e}")
            self._connected = False
            self._connecting = False
            return False

    async def _authorize(self) -> bool:
        """Authorize with Deriv API using token."""
        if not self.settings.deriv_api_token:
            logger.warning("No Deriv API token provided - running in simulation mode")
            return False

        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    "https://auth.deriv.com/api/v1/authorize",
                    json={"authorize": self.settings.deriv_api_token}
                )
                if response.status_code == 200:
                    data = response.json()
                    if "authorize" in data:
                        logger.info("Successfully authorized with Deriv API")
                        return True
            return False
        except Exception as e:
            logger.error(f"Authorization error: {e}")
            return False

    async def subscribe_ticks(self, symbol: str = "XAUUSD") -> bool:
        """Subscribe to real-time tick data for a symbol."""
        if not self._connected or not self._ws:
            logger.error("Not connected to WebSocket")
            return False

        try:
            # Send subscription request
            subscribe_request = {
                "subscribe": 1,
                " ticks": symbol,
                "tick_history": 1,
                "count": 100
            }

            await self._ws.send(json.dumps(subscribe_request))

            # Wait for subscription confirmation
            response = await asyncio.wait_for(self._ws.recv(), timeout=5.0)
            data = json.loads(response)

            if "error" in data:
                logger.error(f"Subscription error: {data['error']}")
                return False

            self._subscription_id = symbol
            logger.info(f"Subscribed to {symbol} ticks")
            return True

        except Exception as e:
            logger.error(f"Failed to subscribe to ticks: {e}")
            return False

    async def _receive_loop(self):
        """Main loop for receiving tick data."""
        while self._running and self._connected:
            try:
                if not self._ws:
                    break

                # Receive message with timeout
                message = await asyncio.wait_for(self.ws.recv(), timeout=1.0)
                await self._process_message(message)

            except asyncio.TimeoutError:
                # Check for stale feed
                if self._last_tick_time > 0:
                    stale_seconds = (datetime.now().timestamp() - self._last_tick_time / 1000)
                    if stale_seconds > self.stale_threshold:
                        logger.warning(f"Feed may be stale: {stale_seconds:.1f}s since last tick")
                continue

            except websockets.exceptions.ConnectionClosed:
                logger.warning("WebSocket connection closed")
                await self._handle_disconnect()
                break

            except Exception as e:
                logger.error(f"Error receiving message: {e}")
                continue

    async def _process_message(self, message: str):
        """Process incoming WebSocket message."""
        try:
            data = json.loads(message)

            # Handle different message types
            if "tick" in data:
                await self._handle_tick(data["tick"])
            elif "error" in data:
                logger.error(f"WebSocket error: {data['error']}")
            elif "subscribe" in data:
                logger.info(f"Subscription confirmed: {data}")

        except json.JSONDecodeError:
            logger.warning(f"Invalid JSON message: {message[:100]}")
        except Exception as e:
            logger.error(f"Error processing message: {e}")

    async def _handle_tick(self, tick_data: Dict):
        """Process a single tick."""
        try:
            self._last_tick_time = int(datetime.now().timestamp() * 1000)

            tick = {
                "symbol": tick_data.get("symbol", "XAUUSD"),
                "bid": float(tick_data.get("bid", 0)),
                "ask": float(tick_data.get("ask", 0)),
                "spread": float(tick_data.get("ask", 0) - tick_data.get("bid", 0)),
                "time": int(tick_data.get("epoch", 0) * 1000)
            }

            # Notify all callbacks
            for callback in self._tick_callbacks:
                try:
                    if asyncio.iscoroutinefunction(callback):
                        await callback(tick)
                    else:
                        callback(tick)
                except Exception as e:
                    logger.error(f"Error in tick callback: {e}")

        except Exception as e:
            logger.error(f"Error handling tick: {e}")

    async def _heartbeat_loop(self):
        """Send periodic heartbeat/ping to keep connection alive."""
        while self._running and self._connected:
            try:
                await asyncio.sleep(self.heartbeat_interval)
                if self._ws:
                    await self._ws.send(json.dumps({"ping": 1}))
                    logger.debug("Sent heartbeat ping")
            except Exception as e:
                logger.error(f"Heartbeat error: {e}")
                break

    async def _handle_disconnect(self):
        """Handle WebSocket disconnection with reconnection logic."""
        self._connected = False

        if self._running:
            logger.info(f"Attempting reconnect in {self.reconnect_delay}s...")
            self._reconnect_task = asyncio.create_task(self._reconnect())

    async def _reconnect(self):
        """Reconnect to WebSocket after delay."""
        await asyncio.sleep(self.reconnect_delay)

        if self._running:
            success = await self.connect()
            if success:
                await self.subscribe_ticks()
            else:
                # Schedule another reconnect
                self._reconnect_task = asyncio.create_task(self._reconnect())

    async def disconnect(self):
        """Gracefully disconnect from WebSocket."""
        logger.info("Disconnecting from Deriv WebSocket...")
        self._running = False
        self._connected = False

        if self._heartbeat_task:
            self._heartbeat_task.cancel()
        if self._reconnect_task:
            self._reconnect_task.cancel()

        if self._ws:
            await self._ws.close()
            self._ws = None

        logger.info("Disconnected from Deriv WebSocket")

    def register_tick_callback(self, callback: Callable):
        """Register a callback to receive tick updates."""
        if callback not in self._tick_callbacks:
            self._tick_callbacks.append(callback)

    def unregister_tick_callback(self, callback: Callable):
        """Unregister a tick callback."""
        if callback in self._tick_callbacks:
            self._tick_callbacks.remove(callback)

    @property
    def is_connected(self) -> bool:
        return self._connected

    @property
    def last_tick_time(self) -> int:
        return self._last_tick_time

    @property
    def is_stale(self) -> bool:
        """Check if feed is stale (no tick received recently)."""
        if self._last_tick_time == 0:
            return True
        stale_seconds = (datetime.now().timestamp() - self._last_tick_time / 1000)
        return stale_seconds > self.stale_threshold


# Import websockets at module level
import websockets


# Singleton instance
market_stream_service = MarketStreamService()
