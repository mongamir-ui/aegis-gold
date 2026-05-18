'use client';

import React, { useState } from 'react';
import { TrendingUp, TrendingDown, Activity, Zap, Target, Clock, BarChart3 } from 'lucide-react';
import { useAppStore } from '@/lib/store';
import { useMarketData } from '@/hooks/useMarketData';

interface GaugeProps {
  value: number;
  max: number;
  label: string;
  color: string;
  size?: 'sm' | 'md' | 'lg';
}

const Gauge: React.FC<GaugeProps> = ({ value, max, label, color, size = 'md' }) => {
  const percentage = Math.min(100, (value / max) * 100);
  const sizeClasses = {
    sm: 'w-16 h-16',
    md: 'w-24 h-24',
    lg: 'w-32 h-32'
  };

  return (
    <div className="flex flex-col items-center">
      <div className={`${sizeClasses[size]} relative`}>
        <svg viewBox="0 0 100 60" className="w-full h-full">
          <path
            d="M 10 55 A 40 40 0 0 1 90 55"
            fill="none"
            stroke="#1f1f1f"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M 10 55 A 40 40 0 0 1 90 55"
            fill="none"
            stroke={color}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${percentage * 1.26} 126`}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center -mt-2">
          <span className="text-xl font-bold text-white">{value}</span>
        </div>
      </div>
      <span className="text-xs text-gray-400 mt-1">{label}</span>
    </div>
  );
};

interface MetricCardProps {
  title: string;
  value: string | number;
  subValue?: string;
  trend?: 'up' | 'down' | 'neutral';
  icon?: React.ReactNode;
  color?: string;
}

const MetricCard: React.FC<MetricCardProps> = ({
  title,
  value,
  subValue,
  trend,
  icon,
  color = 'text-gold-500'
}) => {
  const trendColors = {
    up: 'text-green-500',
    down: 'text-red-500',
    neutral: 'text-gray-400'
  };

  return (
    <div className="bg-[#141414] border border-[#1f1f1f] rounded-lg p-4 hover:border-[#D4AF37]/30 transition-colors">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-gray-500 uppercase tracking-wider">{title}</span>
        {icon && <span className={color}>{icon}</span>}
      </div>
      <div className="flex items-baseline gap-2">
        <span className={`text-2xl font-bold ${color}`}>{value}</span>
        {subValue && (
          <span className={`text-sm ${trend ? trendColors[trend] : 'text-gray-400'}`}>
            {subValue}
          </span>
        )}
      </div>
    </div>
  );
};

interface StatusBadgeProps {
  label: string;
  status: 'success' | 'warning' | 'danger' | 'info';
}

const StatusBadge: React.FC<StatusBadgeProps> = ({ label, status }) => {
  const colors = {
    success: 'bg-green-500/20 text-green-500 border-green-500/30',
    warning: 'bg-yellow-500/20 text-yellow-500 border-yellow-500/30',
    danger: 'bg-red-500/20 text-red-500 border-red-500/30',
    info: 'bg-gold-500/20 text-gold-500 border-gold-500/30'
  };

  return (
    <span className={`px-3 py-1 rounded-full text-xs font-medium border ${colors[status]}`}>
      {label}
    </span>
  );
};

export function Dashboard() {
  const { marketState } = useMarketData();
  const { aiConfidence, activeSignals, lastUpdate, systemHealth } = useAppStore();

  // Use defaults for indicators when not receiving from backend
  const [emaValues] = useState<any[]>([
    { period: 9, value: 0, slope: 0 },
    { period: 21, value: 0, slope: 0 },
    { period: 50, value: 0, slope: 0 },
    { period: 100, value: 0, slope: 0 },
    { period: 200, value: 0, slope: 0 }
  ]);
  const [stochValue] = useState<any>({ k: 50, d: 50, signal: 'NEUTRAL' });
  const [bbValue] = useState<any>({ upper: 0, middle: 0, lower: 0, width: 0 });

  if (!marketState) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-pulse text-gold-500">Loading market data...</div>
      </div>
    );
  }

  const { price, session, volatility, regime, htfBias } = marketState;

  const regimeLabels: Record<string, { label: string; color: string }> = {
    'TREND_CONTINUATION': { label: 'TREND', color: 'text-green-500' },
    'RANGE_CONSOLIDATION': { label: 'RANGE', color: 'text-yellow-500' },
    'COMPRESSION_PHASE': { label: 'COMPRESSION', color: 'text-orange-500' },
    'EXPANSION_PHASE': { label: 'EXPANSION', color: 'text-blue-500' },
    'EXHAUSTION_PHASE': { label: 'EXHAUSTION', color: 'text-red-500' }
  };

  const sessionLabels: Record<string, string> = {
    'ASIAN': 'Asian Session',
    'LONDON': 'London Session',
    'NY': 'New York Session',
    'OVERLAP': 'London/NY Overlap',
    'CLOSED': 'Market Closed'
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">XAUUSD Engine</h1>
          <p className="text-sm text-gray-500">Real-time AI Signal Intelligence</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-sm">
            <span className={`w-2 h-2 ${systemHealth.connected ? 'bg-green-500' : 'bg-yellow-500'} rounded-full animate-pulse`} />
            <span className={`font-medium ${systemHealth.connected ? 'text-green-500' : 'text-yellow-500'}`}>
              {systemHealth.connected ? 'LIVE' : 'CONNECTING'}
            </span>
          </div>
          <div className="text-xs text-gray-500">
            Last update: {lastUpdate ? new Date(lastUpdate).toLocaleTimeString() : 'Waiting...'}
          </div>
        </div>
      </div>

      {/* Price Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <MetricCard
          title="XAU/USD"
          value={price.bid.toFixed(2)}
          subValue={`${price.change >= 0 ? '+' : ''}${price.change.toFixed(2)} (${price.changePercent.toFixed(3)}%)`}
          trend={price.change >= 0 ? 'up' : 'down'}
          icon={<BarChart3 className="w-5 h-5" />}
          color={price.change >= 0 ? 'text-green-500' : 'text-red-500'}
        />
        <MetricCard
          title="Bid / Ask"
          value={price.bid.toFixed(2)}
          subValue={`Spread: ${price.spread.toFixed(2)}`}
          icon={<Activity className="w-5 h-5" />}
        />
        <MetricCard
          title="Session"
          value={sessionLabels[session]}
          subValue={`Vol: ${volatility.score}/100`}
          icon={<Clock className="w-5 h-5" />}
        />
      </div>

      {/* Market State Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* HTF Bias & Regime */}
        <div className="bg-[#141414] border border-[#1f1f1f] rounded-lg p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Market State</h2>
            <StatusBadge
              label={regimeLabels[regime]?.label || regime}
              status={regime === 'TREND_CONTINUATION' ? 'success' : regime === 'EXHAUSTION_PHASE' ? 'danger' : 'info'}
            />
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">HTF Bias</span>
              <div className="flex items-center gap-2">
                {htfBias.direction === 'BULLISH' ? (
                  <TrendingUp className="w-5 h-5 text-green-500" />
                ) : htfBias.direction === 'BEARISH' ? (
                  <TrendingDown className="w-5 h-5 text-red-500" />
                ) : (
                  <Activity className="w-5 h-5 text-gray-500" />
                )}
                <span className={`font-semibold ${
                  htfBias.direction === 'BULLISH' ? 'text-green-500' :
                  htfBias.direction === 'BEARISH' ? 'text-red-500' : 'text-gray-400'
                }`}>
                  {htfBias.direction}
                </span>
                <span className="text-xs text-gray-500">
                  ({Math.round(htfBias.strength)}% strength)
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">Aligned Timeframes</span>
              <div className="flex gap-1">
                {htfBias.alignedTimeframes.map((tf) => (
                  <span key={tf} className="px-2 py-0.5 bg-gold-500/20 text-gold-500 text-xs rounded">
                    {tf}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">Volatility Score</span>
              <Gauge value={volatility.score} max={100} label="VOL" color="#D4AF37" size="sm" />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">ATR</span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-white">{volatility.atr.toFixed(3)}</span>
                <StatusBadge
                  label={volatility.expansion}
                  status={volatility.expansion === 'EXPANSION' ? 'success' : volatility.expansion === 'CONTRACTION' ? 'warning' : 'info'}
                />
              </div>
            </div>
          </div>
        </div>

        {/* AI Confidence */}
        <div className="bg-[#141414] border border-[#1f1f1f] rounded-lg p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">AI Confidence Index</h2>
            {aiConfidence && (
              <StatusBadge
                label={aiConfidence.level}
                status={aiConfidence.level === 'VERY_HIGH' ? 'success' : aiConfidence.level === 'HIGH' ? 'info' : 'warning'}
              />
            )}
          </div>

          <div className="flex items-center gap-8">
            <Gauge
              value={aiConfidence?.score || 0}
              max={100}
              label="AI Score"
              color={aiConfidence?.score && aiConfidence.score >= 80 ? '#22C55E' : '#D4AF37'}
              size="lg"
            />

            <div className="flex-1 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-500">Bullish Prob</span>
                <span className="font-mono text-green-500">{aiConfidence?.bullishProb || 50}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-500">Bearish Prob</span>
                <span className="font-mono text-red-500">{aiConfidence?.bearishProb || 50}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-500">Active Signals</span>
                <span className="font-mono text-gold-500">{activeSignals.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-500">Expected Move</span>
                <span className="font-mono text-white">${aiConfidence?.expectedMove?.toFixed(2) || '0.00'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Indicators Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* EMA Stack */}
        <div className="bg-[#141414] border border-[#1f1f1f] rounded-lg p-4">
          <div className="flex items-center gap-2 mb-4">
            <Zap className="w-4 h-4 text-gold-500" />
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">EMA Stack</h3>
          </div>
          <div className="space-y-2">
            {emaValues.slice(0, 5).map((ema: any, idx: number) => (
              <div key={idx} className="flex items-center justify-between">
                <span className="text-xs text-gray-500">EMA {ema.period}</span>
                <span className="font-mono text-sm text-white">{ema.value?.toFixed(2)}</span>
                <span className={`text-xs ${ema.slope > 0 ? 'text-green-500' : ema.slope < 0 ? 'text-red-500' : 'text-gray-500'}`}>
                  {ema.slope > 0 ? '+' : ''}{ema.slope?.toFixed(3)}%
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Stochastic */}
        <div className="bg-[#141414] border border-[#1f1f1f] rounded-lg p-4">
          <div className="flex items-center gap-2 mb-4">
            <Activity className="w-4 h-4 text-gold-500" />
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Stochastic</h3>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">%K</span>
              <span className="font-mono text-white">{stochValue.k?.toFixed(1)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">%D</span>
              <span className="font-mono text-white">{stochValue.d?.toFixed(1)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">Signal</span>
              <StatusBadge
                label={stochValue.signal || 'NEUTRAL'}
                status={stochValue.signal === 'OVERSOLD' ? 'success' : stochValue.signal === 'OVERBOUGHT' ? 'danger' : 'info'}
              />
            </div>
          </div>
        </div>

        {/* Bollinger Bands */}
        <div className="bg-[#141414] border border-[#1f1f1f] rounded-lg p-4">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="w-4 h-4 text-gold-500" />
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Bollinger Bands</h3>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">Upper</span>
              <span className="font-mono text-sm text-green-500">{bbValue.upper?.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">Middle</span>
              <span className="font-mono text-sm text-white">{bbValue.middle?.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">Lower</span>
              <span className="font-mono text-sm text-red-500">{bbValue.lower?.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">Width</span>
              <StatusBadge
                label={bbValue.width < 0.5 ? 'SQUEEZE' : `${bbValue.width?.toFixed(2)}%`}
                status={bbValue.width < 0.5 ? 'warning' : 'info'}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Key Levels */}
      <div className="bg-[#141414] border border-[#1f1f1f] rounded-lg p-4">
        <div className="flex items-center gap-2 mb-4">
          <Target className="w-4 h-4 text-gold-500" />
          <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Key Levels (H4)</h3>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {htfBias.keyLevels.slice(0, 4).map((level, idx) => (
            <div key={idx} className="flex items-center justify-between p-2 bg-[#0a0a0a] rounded">
              <span className={`text-xs ${level.type === 'RESISTANCE' ? 'text-red-500' : 'text-green-500'}`}>
                {level.type}
              </span>
              <span className="font-mono text-sm text-white">{level.price.toFixed(2)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default Dashboard;
