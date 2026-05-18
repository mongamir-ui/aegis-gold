'use client';

import React, { useState, useEffect } from 'react';
import { TrendingUp, TrendingDown, AlertCircle, Clock, Zap, ChevronRight, Info, X } from 'lucide-react';
import { useAppStore } from '@/lib/store';
import { useSignalGeneration } from '@/hooks/useMarketData';
import { Signal, SignalDirection } from '@/lib/types/market';
import { formatDistanceToNow } from 'date-fns';

interface SignalCardProps {
  signal: Signal;
  onSelect: (signal: Signal) => void;
  isSelected: boolean;
}

const SignalCard: React.FC<SignalCardProps> = ({ signal, onSelect, isSelected }) => {
  const isLong = signal.direction === 'LONG';
  const isWatchlist = signal.direction === 'WATCHLIST';

  const statusColors = {
    ACTIVE: 'bg-yellow-500/20 text-yellow-500 border-yellow-500/30',
    TRIGGERED: 'bg-green-500/20 text-green-500 border-green-500/30',
    EXPIRED: 'bg-gray-500/20 text-gray-500 border-gray-500/30',
    INVALIDATED: 'bg-red-500/20 text-red-500 border-red-500/30'
  };

  return (
    <div
      onClick={() => onSelect(signal)}
      className={`p-4 rounded-lg border cursor-pointer transition-all ${
        isSelected ? 'border-gold-500 bg-gold-500/5' : 'border-[#1f1f1f] bg-[#141414] hover:border-[#1f1f1f]/80'
      }`}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
            isLong ? 'bg-green-500/20' : isWatchlist ? 'bg-yellow-500/20' : 'bg-red-500/20'
          }`}>
            {isLong ? (
              <TrendingUp className="w-5 h-5 text-green-500" />
            ) : isWatchlist ? (
              <AlertCircle className="w-5 h-5 text-yellow-500" />
            ) : (
              <TrendingDown className="w-5 h-5 text-red-500" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className={`font-bold ${
                isLong ? 'text-green-500' : isWatchlist ? 'text-yellow-500' : 'text-red-500'
              }`}>
                {signal.direction}
              </span>
              <span className="text-sm text-gray-500">XAUUSD</span>
            </div>
            <div className="text-xs text-gray-500">
              {formatDistanceToNow(signal.timestamp, { addSuffix: true })}
            </div>
          </div>
        </div>

        <div className="text-right">
          <div className={`px-2 py-0.5 rounded text-xs font-medium border ${
            signal.aiConfidence >= 80 ? 'bg-green-500/20 text-green-500 border-green-500/30' :
            signal.aiConfidence >= 60 ? 'bg-gold-500/20 text-gold-500 border-gold-500/30' :
            'bg-gray-500/20 text-gray-500 border-gray-500/30'
          }`}>
            {signal.aiConfidence}% AI
          </div>
          <div className="mt-1 text-xs text-gray-500">
            Score: {signal.probabilityScore}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-sm mb-3">
        <div className="flex justify-between">
          <span className="text-gray-500">Entry</span>
          <span className="font-mono text-white">
            {signal.entryZone.min.toFixed(2)} - {signal.entryZone.max.toFixed(2)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-500">Stop Loss</span>
          <span className="font-mono text-red-500">{signal.stopLoss.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-500">Risk:Reward</span>
          <span className="font-mono text-gold-500">1:{signal.riskReward}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-500">Regime</span>
          <span className="text-xs text-gray-400">{signal.regime.replace(/_/g, ' ')}</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-1">
        {signal.timeframeAlignment.slice(0, 4).map((tf) => (
          <span key={tf} className="px-2 py-0.5 bg-[#0a0a0a] text-xs text-gray-400 rounded">
            {tf}
          </span>
        ))}
      </div>
    </div>
  );
};

interface SignalDetailProps {
  signal: Signal;
  onClose: () => void;
}

const SignalDetail: React.FC<SignalDetailProps> = ({ signal, onClose }) => {
  const isLong = signal.direction === 'LONG';

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
      <div className="bg-[#141414] border border-[#1f1f1f] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="p-6 border-b border-[#1f1f1f]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                isLong ? 'bg-green-500/20' : 'bg-red-500/20'
              }`}>
                {isLong ? (
                  <TrendingUp className="w-6 h-6 text-green-500" />
                ) : (
                  <TrendingDown className="w-6 h-6 text-red-500" />
                )}
              </div>
              <div>
                <h2 className={`text-2xl font-bold ${
                  isLong ? 'text-green-500' : 'text-red-500'
                }`}>
                  {signal.direction} XAUUSD
                </h2>
                <div className="flex items-center gap-2 text-sm text-gray-500">
                  <Clock className="w-4 h-4" />
                  {formatDistanceToNow(signal.timestamp, { addSuffix: true })}
                </div>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-white hover:bg-[#1f1f1f] rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Trade Levels */}
          <div>
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-4">
              Trade Levels
            </h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 bg-[#0a0a0a] rounded-lg">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-gold-500" />
                  <span className="text-gray-400">Entry Zone</span>
                </div>
                <span className="font-mono text-lg text-white">
                  {signal.entryZone.min.toFixed(2)} - {signal.entryZone.max.toFixed(2)}
                </span>
              </div>

              <div className="flex items-center justify-between p-3 bg-[#0a0a0a] rounded-lg">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-red-500" />
                  <span className="text-gray-400">Stop Loss</span>
                </div>
                <span className="font-mono text-lg text-red-500">
                  {signal.stopLoss.toFixed(2)}
                </span>
              </div>

              {signal.takeProfits.map((tp, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 bg-[#0a0a0a] rounded-lg">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full bg-green-500" />
                    <span className="text-gray-400">Take Profit {idx + 1}</span>
                    <span className="text-xs text-gold-500">R:{tp.percent}</span>
                  </div>
                  <span className="font-mono text-lg text-green-500">
                    {tp.level.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Scoring */}
          <div>
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-4">
              Signal Scoring
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-[#0a0a0a] rounded-lg">
                <div className="text-xs text-gray-500 mb-1">AI Confidence</div>
                <div className="text-2xl font-bold text-gold-500">{signal.aiConfidence}%</div>
              </div>
              <div className="p-3 bg-[#0a0a0a] rounded-lg">
                <div className="text-xs text-gray-500 mb-1">Probability Score</div>
                <div className="text-2xl font-bold text-white">{signal.probabilityScore}</div>
              </div>
              <div className="p-3 bg-[#0a0a0a] rounded-lg">
                <div className="text-xs text-gray-500 mb-1">Risk:Reward</div>
                <div className="text-2xl font-bold text-green-500">1:{signal.riskReward}</div>
              </div>
              <div className="p-3 bg-[#0a0a0a] rounded-lg">
                <div className="text-xs text-gray-500 mb-1">Regime</div>
                <div className="text-lg font-semibold text-white">
                  {signal.regime.replace(/_/g, ' ')}
                </div>
              </div>
            </div>
          </div>

          {/* Reasoning */}
          <div>
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-4">
              Signal Reasoning
            </h3>
            <div className="space-y-4">
              <div className="p-4 bg-[#0a0a0a] rounded-lg border-l-2 border-gold-500">
                <div className="text-xs text-gold-500 mb-2 uppercase tracking-wider">Primary</div>
                <p className="text-white">{signal.reasoning.primary}</p>
              </div>

              <div>
                <div className="text-xs text-gray-500 mb-2 uppercase tracking-wider">
                  Supporting Factors
                </div>
                <ul className="space-y-2">
                  {signal.reasoning.supporting.map((s, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-sm text-gray-400">
                      <ChevronRight className="w-4 h-4 text-gold-500 flex-shrink-0 mt-0.5" />
                      {s}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="text-xs text-gray-500 mb-2 uppercase tracking-wider">
                  Indicator Breakdown
                </div>
                <div className="space-y-2">
                  {signal.reasoning.indicators.map((ind, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2 bg-[#0a0a0a] rounded">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${
                          ind.direction === 'BULLISH' ? 'bg-green-500' :
                          ind.direction === 'BEARISH' ? 'bg-red-500' : 'bg-gray-500'
                        }`} />
                        <span className="text-sm text-white">{ind.name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-gray-500">{ind.state}</span>
                        <span className="text-xs text-gold-500">{ind.contribution}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {signal.reasoning.riskFactors.length > 0 && (
                <div>
                  <div className="text-xs text-red-500 mb-2 uppercase tracking-wider">
                    Risk Factors
                  </div>
                  <ul className="space-y-2">
                    {signal.reasoning.riskFactors.map((rf, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-sm text-red-400">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        {rf}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Timeframe Alignment */}
          <div>
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-4">
              Timeframe Alignment
            </h3>
            <div className="flex flex-wrap gap-2">
              {signal.timeframeAlignment.map((tf) => (
                <span key={tf} className="px-3 py-1.5 bg-gold-500/20 text-gold-500 text-sm rounded-lg font-medium">
                  {tf}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export function SignalFeed() {
  const { activeSignals, currentSignal, setCurrentSignal } = useAppStore();
  const { generateNewSignal } = useSignalGeneration();

  const [selectedSignal, setSelectedSignal] = useState<Signal | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  // Generate initial signals
  useEffect(() => {
    if (activeSignals.length === 0) {
      // Generate a few initial signals
      for (let i = 0; i < 3; i++) {
        generateNewSignal();
      }
    }
  }, []);

  const handleSelectSignal = (signal: Signal) => {
    setSelectedSignal(signal);
    setCurrentSignal(signal);
  };

  const activeSignalsFiltered = activeSignals.filter(s => s.status === 'ACTIVE');
  const watchlistSignals = activeSignals.filter(s => s.direction === 'WATCHLIST');

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Signal Feed</h1>
          <p className="text-sm text-gray-500">Real-time AI-generated trading signals</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-sm text-gray-500">
            <span className="text-white font-medium">{activeSignalsFiltered.length}</span> Active
            <span className="mx-2">|</span>
            <span className="text-yellow-500 font-medium">{watchlistSignals.length}</span> Watchlist
          </div>
          <button
            onClick={() => generateNewSignal()}
            className="flex items-center gap-2 px-4 py-2 bg-gold-500 text-black font-medium rounded-lg hover:bg-gold-400 transition-colors"
          >
            <Zap className="w-4 h-4" />
            Generate Signal
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-4">
        <button
          onClick={() => setShowHistory(false)}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            !showHistory ? 'bg-gold-500 text-black' : 'bg-[#141414] text-gray-400 hover:text-white'
          }`}
        >
          Active Signals
        </button>
        <button
          onClick={() => setShowHistory(true)}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            showHistory ? 'bg-gold-500 text-black' : 'bg-[#141414] text-gray-400 hover:text-white'
          }`}
        >
          Signal History
        </button>
      </div>

      {/* Signals List */}
      <div className="space-y-4">
        {showHistory ? (
          // Historical signals
          <div className="text-center py-12 text-gray-500">
            <Info className="w-8 h-8 mx-auto mb-2 opacity-50" />
            <p>Signal history will appear here after signals expire or trigger.</p>
          </div>
        ) : activeSignalsFiltered.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            <Zap className="w-8 h-8 mx-auto mb-2 opacity-50" />
            <p>No active signals. Click "Generate Signal" to create one.</p>
          </div>
        ) : (
          activeSignalsFiltered.map((signal) => (
            <SignalCard
              key={signal.id}
              signal={signal}
              onSelect={handleSelectSignal}
              isSelected={currentSignal?.id === signal.id}
            />
          ))
        )}
      </div>

      {/* Watchlist */}
      {watchlistSignals.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold text-yellow-500 mb-4 flex items-center gap-2">
            <AlertCircle className="w-5 h-5" />
            Watchlist
          </h2>
          <div className="space-y-2">
            {watchlistSignals.map((signal) => (
              <SignalCard
                key={signal.id}
                signal={signal}
                onSelect={handleSelectSignal}
                isSelected={currentSignal?.id === signal.id}
              />
            ))}
          </div>
        </div>
      )}

      {/* Signal Detail Modal */}
      {selectedSignal && (
        <SignalDetail
          signal={selectedSignal}
          onClose={() => setSelectedSignal(null)}
        />
      )}
    </div>
  );
}

export default SignalFeed;
