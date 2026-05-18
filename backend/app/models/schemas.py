from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime
from enum import Enum


class Timeframe(str, Enum):
    M1 = "M1"
    M5 = "M5"
    M15 = "M15"
    H1 = "H1"
    H4 = "H4"
    D1 = "D1"


class MarketRegime(str, Enum):
    TRENDING = "trending"
    RANGING = "ranging"
    COMPRESSION = "compression"
    EXPANSION = "expansion"
    EXHAUSTION = "exhaustion"


class TradingSession(str, Enum):
    ASIAN = "asian"
    LONDON = "london"
    NY = "ny"
    OVERLAP = "overlap"
    CLOSED = "closed"


class SignalDirection(str, Enum):
    LONG = "long"
    SHORT = "short"
    WATCHLIST = "watchlist"


# ============ OHLCV Models ============

class OHLCV(BaseModel):
    """One candlestick of OHLCV data."""
    time: int  # Unix timestamp in seconds
    open: float
    high: float
    low: float
    close: float
    volume: int = 0


class Tick(BaseModel):
    """Real-time tick data from Deriv."""
    symbol: str
    bid: float
    ask: float
    spread: float
    time: int  # Unix timestamp in milliseconds


# ============ Price & Market State ============

class PriceData(BaseModel):
    """Current price state."""
    symbol: str = "XAUUSD"
    bid: float
    ask: float
    spread: float
    change: float = 0.0
    change_percent: float = 0.0
    timestamp: int


class MarketState(BaseModel):
    """Complete market state snapshot."""
    price: PriceData
    session: TradingSession
    volatility_score: int = 50
    atr: float = 0.0
    atr_percent: float = 0.0
    regime: MarketRegime = MarketRegime.RANGING
    htf_bias: str = "neutral"  # bullish, bearish, neutral


# ============ Indicator Models ============

class EMAValue(BaseModel):
    period: int
    value: float
    slope: float = 0.0


class EMASStack(BaseModel):
    ema9: Optional[EMAValue] = None
    ema21: Optional[EMAValue] = None
    ema50: Optional[EMAValue] = None
    ema100: Optional[EMAValue] = None
    ema200: Optional[EMAValue] = None
    alignment: str = "mixed"  # bull_stack, bear_stack, mixed


class StochasticValue(BaseModel):
    k: float = 50.0
    d: float = 50.0
    signal: str = "neutral"  # overbought, oversold, neutral


class BollingerBandsValue(BaseModel):
    upper: float
    middle: float
    lower: float
    width: float
    position: float = 0.5


class FibonacciLevels(BaseModel):
    retracements: List[dict] = []
    extensions: List[dict] = []


class IndicatorSnapshot(BaseModel):
    """Complete indicator snapshot."""
    ema: EMASStack = EMASStack()
    stochastic: StochasticValue = StochasticValue()
    bollinger: BollingerBandsValue
    atr: float = 0.0
    fibonacci: FibonacciLevels = FibonacciLevels()


# ============ Signal Models ============

class TakeProfitLevel(BaseModel):
    level: float
    percent: float  # R multiple


class SignalReasoning(BaseModel):
    primary: str
    supporting: List[str] = []
    indicators: List[dict] = []
    risk_factors: List[str] = []


class Signal(BaseModel):
    """Trading signal."""
    id: str
    direction: SignalDirection
    symbol: str = "XAUUSD"
    entry_zone_min: float
    entry_zone_max: float
    stop_loss: float
    take_profits: List[TakeProfitLevel] = []
    risk_reward: float
    probability_score: int
    ai_confidence: int
    timeframe_alignment: List[str] = []
    regime: MarketRegime
    volatility_condition: str
    invalidation_level: float
    reasoning: SignalReasoning
    timestamp: int
    expires_at: int
    status: str = "active"  # active, triggered, expired, invalidated


# ============ Analytics Models ============

class PerformanceMetrics(BaseModel):
    total_trades: int = 0
    win_rate: float = 0.0
    loss_rate: float = 0.0
    expectancy: float = 0.0
    max_drawdown: float = 0.0
    profit_factor: float = 0.0
    sharpe_ratio: float = 0.0
    avg_hold_time: float = 0.0
    avg_r_multiple: float = 0.0


class RegimePerformance(BaseModel):
    regime: MarketRegime
    trades: int = 0
    win_rate: float = 0.0
    expectancy: float = 0.0
    avg_rr: float = 0.0


# ============ WebSocket Messages ============

class WSMessageType(str, Enum):
    TICK = "tick"
    CANDLE = "candle"
    MARKET_STATE = "market_state"
    INDICATORS = "indicators"
    SIGNAL = "signal"
    REGIME = "regime"
    HEARTBEAT = "heartbeat"
    ERROR = "error"


class WSMessage(BaseModel):
    type: WSMessageType
    data: dict
    timestamp: int = Field(default_factory=lambda: int(datetime.now().timestamp() * 1000))


# ============ Correlation Models ============

class CorrelationData(BaseModel):
    symbol: str
    correlation: float
    direction: str  # direct, inverse
    strength: str  # weak, moderate, strong
    recent_move: float = 0.0
    signal_impact: str = "neutral"  # positive, negative, neutral


class CorrelationState(BaseModel):
    dxy: CorrelationData
    us10y: CorrelationData
    crude: CorrelationData
    spx: CorrelationData
    aggregate_signal: int = 0  # -100 to +100


# ============ System State ============

class SystemHealth(BaseModel):
    connected: bool = False
    last_update: int = 0
    latency_ms: int = 0
    data_quality: str = "good"  # excellent, good, fair, poor
    deriv_connected: bool = False
    candles_generated: int = 0
    signals_generated: int = 0
