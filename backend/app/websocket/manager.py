"""
WebSocket Manager

Handles WebSocket connections and broadcasts to all connected clients.
"""

import asyncio
import json
from typing import Set, Dict, Any, Optional, Callable, TYPE_CHECKING
from datetime import datetime
from fastapi import WebSocket
from starlette.websockets import WebSocketState

from app.utils.logger import logger

if TYPE_CHECKING:
    from app.services.candle_aggregator import CandleAggregator


class WebSocketManager:
    """
    Manages WebSocket connections and broadcasts market data to clients.

    Features:
    - Connection management
    - Room-based subscriptions
    - Automatic reconnection handling
    - Heartbeat/ping-pong
    """

    def __init__(self):
        self._connections: Set[WebSocket] = set()
        self._rooms: Dict[str, Set[WebSocket]] = {
            "market": set(),
            "signals": set(),
            "indicators": set(),
            "regime": set(),
            "analytics": set()
        }
        self._connection_metadata: Dict[WebSocket, Dict] = {}
        self._heartbeat_task: Optional[asyncio.Task] = None
        self._running = False

    async def connect(self, websocket: WebSocket, room: str = "market") -> bool:
        """Accept and register a new WebSocket connection."""
        try:
            await websocket.accept()

            self._connections.add(websocket)
            self._rooms.get(room, self._connections).add(websocket)
            self._connection_metadata[websocket] = {
                "room": room,
                "connected_at": datetime.now().timestamp(),
                "last_message": datetime.now().timestamp()
            }

            logger.info(f"WebSocket connected. Room: {room}. Total connections: {len(self._connections)}")

            # Send welcome message
            await self._send_message(websocket, {
                "type": "connected",
                "data": {
                    "message": "Connected to Aegis Gold WebSocket",
                    "timestamp": int(datetime.now().timestamp() * 1000),
                    "room": room
                }
            })

            # Send initial state if available
            if hasattr(self, '_last_state') and self._last_state:
                await self._send_message(websocket, {
                    "type": "market_state",
                    "data": self._last_state
                })

            # Send initial candles for each timeframe
            from app.services.candle_aggregator import candle_aggregator, TIMEFRAME_INTERVALS
            from app.models.schemas import Timeframe
            for tf_key in ['M1', 'M5', 'M15', 'H1', 'H4', 'D1']:
                try:
                    tf = Timeframe(tf_key)
                    candles = candle_aggregator.get_history(tf, 100)
                    if candles:
                        await self._send_message(websocket, {
                            "type": "candles_snapshot",
                            "data": {
                                "timeframe": tf_key,
                                "candles": [c.model_dump() for c in candles]
                            }
                        })
                except Exception:
                    pass

            return True

        except Exception as e:
            logger.error(f"WebSocket connection error: {e}")
            return False

    async def disconnect(self, websocket: WebSocket):
        """Remove a WebSocket connection."""
        if websocket in self._connections:
            self._connections.remove(websocket)

            # Remove from all rooms
            for room in self._rooms.values():
                room.discard(websocket)

            # Remove metadata
            if websocket in self._connection_metadata:
                del self._connection_metadata[websocket]

            logger.info(f"WebSocket disconnected. Total connections: {len(self._connections)}")

    async def _send_message(self, websocket: WebSocket, message: Dict):
        """Send message to a single WebSocket."""
        try:
            if websocket.client_state == WebSocketState.CONNECTED:
                await websocket.send_json(message)
        except Exception as e:
            logger.error(f"Error sending message: {e}")
            await self.disconnect(websocket)

    async def broadcast(self, message: Dict, room: Optional[str] = None):
        """Broadcast message to all connections or specific room."""
        if room:
            connections = self._rooms.get(room, set())
        else:
            connections = self._connections

        # Add timestamp if not present
        if "timestamp" not in message:
            message["timestamp"] = int(datetime.now().timestamp() * 1000)

        disconnected = []

        for websocket in connections:
            try:
                await self._send_message(websocket, message)
            except Exception as e:
                logger.error(f"Broadcast error: {e}")
                disconnected.append(websocket)

        # Clean up disconnected
        for ws in disconnected:
            await self.disconnect(ws)

    async def broadcast_tick(self, tick_data: Dict):
        """Broadcast tick data to all market subscribers."""
        await self.broadcast({
            "type": "tick",
            "data": tick_data
        }, room="market")

    async def broadcast_candle(self, timeframe: str, candle_data: Dict):
        """Broadcast completed candle."""
        await self.broadcast({
            "type": "candle",
            "data": {
                "timeframe": timeframe,
                **candle_data
            }
        }, room="market")

    async def broadcast_market_state(self, state_data: Dict):
        """Broadcast complete market state."""
        await self.broadcast({
            "type": "market_state",
            "data": state_data
        }, room="market")

    async def broadcast_indicators(self, indicators_data: Dict):
        """Broadcast indicator updates."""
        await self.broadcast({
            "type": "indicators",
            "data": indicators_data
        }, room="indicators")

    async def broadcast_signal(self, signal_data: Dict):
        """Broadcast new signal."""
        await self.broadcast({
            "type": "signal",
            "data": signal_data
        }, room="signals")

    async def broadcast_regime(self, regime_data: Dict):
        """Broadcast regime change."""
        await self.broadcast({
            "type": "regime",
            "data": regime_data
        }, room="regime")

    async def broadcast_heartbeat(self):
        """Send heartbeat to all connections."""
        await self.broadcast({
            "type": "heartbeat",
            "data": {
                "timestamp": int(datetime.now().timestamp() * 1000),
                "connections": len(self._connections)
            }
        })

    async def start_heartbeat(self, interval: int = 30):
        """Start heartbeat task."""
        self._running = True
        while self._running:
            await asyncio.sleep(interval)
            await self.broadcast_heartbeat()

    async def stop_heartbeat(self):
        """Stop heartbeat task."""
        self._running = False

    async def handle_message(self, websocket: WebSocket, message: Dict):
        """Handle incoming message from client."""
        msg_type = message.get("type")

        try:
            if msg_type == "ping":
                await self._send_message(websocket, {"type": "pong", "timestamp": int(datetime.now().timestamp() * 1000)})

            elif msg_type == "subscribe":
                room = message.get("room", "market")
                if room in self._rooms:
                    # Remove from current room
                    current_room = self._connection_metadata.get(websocket, {}).get("room")
                    if current_room:
                        self._rooms.get(current_room, set()).discard(websocket)

                    # Add to new room
                    self._rooms[room].add(websocket)
                    if websocket in self._connection_metadata:
                        self._connection_metadata[websocket]["room"] = room

                    await self._send_message(websocket, {
                        "type": "subscribed",
                        "data": {"room": room}
                    })

            elif msg_type == "unsubscribe":
                room = message.get("room")
                if room and room in self._rooms:
                    self._rooms[room].discard(websocket)
                    await self._send_message(websocket, {
                        "type": "unsubscribed",
                        "data": {"room": room}
                    })

            elif msg_type == "get_state":
                # Client requests current state
                if hasattr(self, '_last_state'):
                    await self._send_message(websocket, {
                        "type": "state",
                        "data": self._last_state
                    })

        except Exception as e:
            logger.error(f"Error handling message: {e}")

    def get_connection_count(self) -> int:
        """Get total number of connections."""
        return len(self._connections)

    def get_room_count(self, room: str) -> int:
        """Get number of connections in a room."""
        return len(self._rooms.get(room, set()))

    async def send_to_connection(self, websocket: WebSocket, message: Dict):
        """Send message to specific connection."""
        await self._send_message(websocket, message)


# Singleton instance
websocket_manager = WebSocketManager()
