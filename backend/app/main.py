"""
Aegis Gold - XAUUSD Real-Time Intelligence Platform

Main FastAPI application that orchestrates all services.
"""

import asyncio
import json
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Optional

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.utils.logger import logger
from app.websocket.manager import websocket_manager
from app.services.candle_aggregator import candle_aggregator, TIMEFRAME_INTERVALS
from app.indicators.technical import indicator_engine
from app.indicators.regime import regime_engine
from app.signal_engine.generator import signal_engine
from app.models.schemas import (
    MarketRegime, TradingSession, Timeframe, OHLCV,
    MarketState, PriceData, SystemHealth
)


# Global state
class AppState:
    """Application state container."""
    deriv_connected = False
    last_tick_time = 0
    candles_generated = 0
    signals_generated = 0
    current_price = 0.0
    base_price = 3274.14  # Base XAUUSD price

    # Market state
    current_regime = MarketRegime.RANGING
    current_session = TradingSession.ASIAN
    volatility_score = 50

    # Indicator cache
    last_indicators = None


app_state = AppState()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager."""
    logger.info("Starting Aegis Gold Backend...")

    # Start background tasks
    asyncio.create_task(market_processor())
    asyncio.create_task(signal_generator())
    asyncio.create_task(websocket_manager.start_heartbeat())

    yield

    # Cleanup
    logger.info("Shutting down Aegis Gold Backend...")
    await websocket_manager.stop_heartbeat()


# Create FastAPI app
app = FastAPI(
    title="Aegis Gold API",
    description="Real-time XAUUSD Intelligence Platform",
    version="1.0.0",
    lifespan=lifespan
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============ Helper Functions ============

def get_trading_session() -> TradingSession:
    """Determine current trading session based on UTC time."""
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

    # NY Session: 12:00 - 20:00 UTC
    if utc_hour >= 12 and utc_hour < 20:
        return TradingSession.NY

    # Overlap: 12:00 - 16:00 UTC
    return TradingSession.OVERLAP


async def process_tick(tick: dict):
    """Process incoming tick and update all systems."""
    app_state.last_tick_time = int(datetime.now().timestamp() * 1000)
    app_state.current_price = (tick["bid"] + tick["ask"]) / 2
    app_state.deriv_connected = True

    # Update candles
    completed = await candle_aggregator.process_tick(tick)

    # Broadcast tick
    await websocket_manager.broadcast_tick(tick)

    # Check for completed candles and broadcast
    for tf, candle in completed.items():
        if candle:
            app_state.candles_generated += 1
            await websocket_manager.broadcast_candle(
                tf.value,
                candle.model_dump()
            )

    # Update current session
    app_state.current_session = get_trading_session()


async def market_processor():
    """Background task to process market data and generate indicators."""
    while True:
        try:
            # Simulate tick generation if no real connection
            if not app_state.deriv_connected:
                await simulate_tick()

            await asyncio.sleep(1)  # 1 second tick interval

        except Exception as e:
            logger.error(f"Market processor error: {e}")
            await asyncio.sleep(5)


async def simulate_tick():
    """Simulate tick data for development/testing."""
    # Generate realistic tick based on current price
    volatility = 0.0002  # 0.02% per tick
    change = (app_state.base_price * volatility * (2 * asyncio.get_event_loop().time() % 1 - 1))
    app_state.current_price = app_state.base_price + change * 100

    tick = {
        "symbol": "XAUUSD",
        "bid": round(app_state.current_price, 2),
        "ask": round(app_state.current_price + 0.3, 2),  # Spread
        "spread": 0.30,
        "time": int(datetime.now().timestamp() * 1000)
    }

    await process_tick(tick)


async def signal_generator():
    """Background task to evaluate market and generate signals."""
    while True:
        try:
            # Get current candles
            m15_candles = candle_aggregator.get_history(Timeframe.M15, 100)
            m5_candles = candle_aggregator.get_history(Timeframe.M5, 100)
            h1_candles = candle_aggregator.get_history(Timeframe.H1, 100)

            if len(m15_candles) < 50:
                await asyncio.sleep(10)
                continue

            # Calculate indicators
            current_price = app_state.current_price or app_state.base_price
            indicators = indicator_engine.calculate_all(m15_candles, current_price)

            # Analyze regime
            regime = regime_engine.analyze(m15_candles, indicators, current_price)
            app_state.current_regime = regime.regime
            app_state.volatility_score = int(regime.trend_strength)

            # Broadcast indicators
            await websocket_manager.broadcast_indicators({
                "ema": indicators.ema_stack.model_dump(),
                "stochastic": indicators.stochastic.model_dump(),
                "bollinger": indicators.bollinger.model_dump(),
                "atr": indicators.atr,
                "atr_percent": indicators.atr_percent,
                "regime": regime.model_dump()
            })

            # Broadcast regime
            await websocket_manager.broadcast_regime({
                "regime": regime.regime.value,
                "confidence": regime.confidence,
                "characteristics": regime.characteristics,
                "trend_strength": regime.trend_strength
            })

            # Broadcast correlation state (simulated for now)
            correlation_state = {
                "dxy": {"symbol": "DXY", "correlation": -0.7, "direction": "INVERSE", "strength": "MODERATE", "recentMove": 0.2, "signalImpact": "POSITIVE"},
                "us10y": {"symbol": "US10Y", "correlation": -0.5, "direction": "INVERSE", "strength": "WEAK", "recentMove": 0.1, "signalImpact": "POSITIVE"},
                "crude": {"symbol": "CRUDE", "correlation": 0.6, "direction": "DIRECT", "strength": "MODERATE", "recentMove": -0.3, "signalImpact": "NEGATIVE"},
                "spx": {"symbol": "SPX", "correlation": 0.4, "direction": "DIRECT", "strength": "WEAK", "recentMove": 0.1, "signalImpact": "NEUTRAL"},
                "aggregateSignal": 25
            }
            await websocket_manager.broadcast({
                "type": "correlation_state",
                "data": {"correlations": correlation_state}
            })

            # Generate signal if conditions met
            signal = await signal_engine.evaluate(
                current_price=current_price,
                indicators=indicators,
                regime=regime,
                session=app_state.current_session,
                atr=indicators.atr
            )

            if signal:
                app_state.signals_generated += 1
                await websocket_manager.broadcast_signal(signal.model_dump())

            # Broadcast market state
            market_state = {
                "price": {
                    "symbol": "XAUUSD",
                    "bid": round(current_price, 2),
                    "ask": round(current_price + 0.3, 2),
                    "spread": 0.30,
                    "change": round(current_price - app_state.base_price, 2),
                    "change_percent": round((current_price - app_state.base_price) / app_state.base_price * 100, 3),
                    "timestamp": app_state.last_tick_time
                },
                "session": app_state.current_session.value,
                "volatility_score": app_state.volatility_score,
                "atr": indicators.atr,
                "atr_percent": indicators.atr_percent,
                "regime": regime.regime.value,
                "htf_bias": indicators.ema_stack.alignment
            }
            await websocket_manager.broadcast_market_state(market_state)

            # Store last state for clients requesting current state
            websocket_manager._last_state = market_state

            # Broadcast system health
            await websocket_manager.broadcast({
                "type": "system_health",
                "data": {
                    "connected": True,
                    "derivConnected": app_state.deriv_connected,
                    "connections": websocket_manager.get_connection_count(),
                    "candlesGenerated": app_state.candles_generated,
                    "signalsGenerated": app_state.signals_generated
                }
            })

            await asyncio.sleep(5)  # Evaluate every 5 seconds

        except Exception as e:
            logger.error(f"Signal generator error: {e}")
            await asyncio.sleep(10)


# ============ WebSocket Endpoint ============

@app.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    room: str = Query(default="market")
):
    """WebSocket endpoint for real-time market data."""
    await websocket_manager.connect(websocket, room)

    try:
        while True:
            data = await websocket.receive_text()
            try:
                message = json.loads(data)
                await websocket_manager.handle_message(websocket, message)
            except json.JSONDecodeError:
                logger.warning(f"Invalid JSON: {data[:100]}")

    except WebSocketDisconnect:
        await websocket_manager.disconnect(websocket)
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        await websocket_manager.disconnect(websocket)


# ============ REST API Endpoints ============

@app.get("/")
async def root():
    """Root endpoint."""
    return {
        "name": "Aegis Gold API",
        "version": "1.0.0",
        "status": "running"
    }


@app.get("/api/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "timestamp": int(datetime.now().timestamp() * 1000),
        "deriv_connected": app_state.deriv_connected,
        "connections": websocket_manager.get_connection_count()
    }


@app.get("/api/market/state")
async def get_market_state():
    """Get current market state."""
    current_price = app_state.current_price or app_state.base_price

    return {
        "price": {
            "symbol": "XAUUSD",
            "bid": round(current_price, 2),
            "ask": round(current_price + 0.3, 2),
            "spread": 0.30,
            "timestamp": app_state.last_tick_time
        },
        "session": app_state.current_session.value,
        "volatility_score": app_state.volatility_score,
        "regime": app_state.current_regime.value,
        "deriv_connected": app_state.deriv_connected
    }


@app.get("/api/market/candles/{timeframe}")
async def get_candles(
    timeframe: str,
    limit: int = Query(default=100, ge=1, le=1000)
):
    """Get historical candles for a timeframe."""
    try:
        tf = Timeframe(timeframe)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid timeframe")

    candles = candle_aggregator.get_history(tf, limit)

    return {
        "timeframe": tf.value,
        "count": len(candles),
        "candles": [c.model_dump() for c in candles]
    }


@app.get("/api/market/indicators")
async def get_indicators():
    """Get current indicator values."""
    m15_candles = candle_aggregator.get_history(Timeframe.M15, 100)
    current_price = app_state.current_price or app_state.base_price

    if len(m15_candles) < 50:
        raise HTTPException(status_code=503, detail="Insufficient data")

    indicators = indicator_engine.calculate_all(m15_candles, current_price)
    regime = regime_engine.analyze(m15_candles, indicators, current_price)

    return {
        "ema": indicators.ema_stack.model_dump(),
        "stochastic": indicators.stochastic.model_dump(),
        "bollinger": indicators.bollinger.model_dump(),
        "atr": indicators.atr,
        "atr_percent": indicators.atr_percent,
        "regime": regime.model_dump()
    }


@app.get("/api/signals")
async def get_signals():
    """Get active signals."""
    return {
        "count": len(signal_engine.active_signals),
        "signals": [s.model_dump() for s in signal_engine.get_active_signals()]
    }


@app.get("/api/system/health")
async def get_system_health():
    """Get system health metrics."""
    return {
        "connected": True,
        "last_update": app_state.last_tick_time,
        "latency_ms": 0,
        "data_quality": "good" if app_state.deriv_connected else "simulation",
        "deriv_connected": app_state.deriv_connected,
        "candles_generated": app_state.candles_generated,
        "signals_generated": app_state.signals_generated,
        "websocket_connections": websocket_manager.get_connection_count()
    }


@app.exception_handler(Exception)
async def global_exception_handler(request, exc):
    """Global exception handler."""
    logger.error(f"Unhandled exception: {exc}")
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"}
    )


if __name__ == "__main__":
    import uvicorn
    settings = get_settings()
    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        reload=settings.debug
    )
