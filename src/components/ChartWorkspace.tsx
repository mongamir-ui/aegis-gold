'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createChart, IChartApi, ISeriesApi, CandlestickData, LineData, HistogramData, ColorType } from 'lightweight-charts';
import { useAppStore } from '@/lib/store';
import { useMarketData } from '@/hooks/useMarketData';
import { marketEngine } from '@/lib/marketEngine';
import { calculateEMA, calculateBollingerBands, calculateFibonacciLevels } from '@/lib/indicators';
import { Timeframe } from '@/lib/types/market';
import { CandlestickChart, TrendingUp, Layers, Settings } from 'lucide-react';

const timeframes: { value: Timeframe; label: string }[] = [
  { value: 'M1', label: '1M' },
  { value: 'M5', label: '5M' },
  { value: 'M15', label: '15M' },
  { value: 'H1', label: '1H' },
  { value: 'H4', label: '4H' },
  { value: 'D1', label: '1D' }
];

interface ChartOverlay {
  id: string;
  name: string;
  enabled: boolean;
}

export function ChartWorkspace() {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const emaSeriesRef = useRef<Map<number, ISeriesApi<'Line'>>>(new Map());
  const bbSeriesRef = useRef<ISeriesApi<'Line'>[]>([]);

  const { selectedTimeframe, setSelectedTimeframe, candles } = useAppStore();
  const { marketState } = useMarketData();

  const [overlays, setOverlays] = useState<ChartOverlay[]>([
    { id: 'ema9', name: 'EMA 9', enabled: true },
    { id: 'ema21', name: 'EMA 21', enabled: true },
    { id: 'ema50', name: 'EMA 50', enabled: false },
    { id: 'bb', name: 'Bollinger Bands', enabled: true },
    { id: 'fib', name: 'Fibonacci', enabled: false }
  ]);

  const [showSettings, setShowSettings] = useState(false);

  // Initialize chart
  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#0a0a0a' },
        textColor: '#9ca3af'
      },
      grid: {
        vertLines: { color: '#1f1f1f' },
        horzLines: { color: '#1f1f1f' }
      },
      crosshair: {
        mode: 1,
        vertLine: { color: '#D4AF37', width: 1, style: 2 },
        horzLine: { color: '#D4AF37', width: 1, style: 2 }
      },
      rightPriceScale: {
        borderColor: '#1f1f1f',
        scaleMargins: { top: 0.1, bottom: 0.1 }
      },
      timeScale: {
        borderColor: '#1f1f1f',
        timeVisible: true,
        secondsVisible: false
      },
      handleScale: { axisPressedMouseMove: true },
      handleScroll: { mouseWheel: true, pressedMouseMove: true }
    });

    chartRef.current = chart;

    // Create candlestick series
    const candleSeries = chart.addCandlestickSeries({
      upColor: '#22C55E',
      downColor: '#EF4444',
      borderUpColor: '#22C55E',
      borderDownColor: '#EF4444',
      wickUpColor: '#22C55E',
      wickDownColor: '#EF4444'
    });
    candleSeriesRef.current = candleSeries;

    // Handle resize
    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: chartContainerRef.current.clientWidth,
          height: chartContainerRef.current.clientHeight
        });
      }
    };

    window.addEventListener('resize', handleResize);
    handleResize();

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
    };
  }, []);

  // Update chart data when timeframe changes
  useEffect(() => {
    const chartCandles = candles.get(selectedTimeframe) || [];

    if (chartCandles.length > 0 && candleSeriesRef.current) {
      const candleData: CandlestickData[] = chartCandles.map(c => ({
        time: (c.time / 1000) as any,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close
      }));

      candleSeriesRef.current.setData(candleData);
      chartRef.current?.timeScale().fitContent();

      // Update overlays
      updateOverlays(chartCandles);
    }
  }, [selectedTimeframe, candles]);

  // Update overlays
  const updateOverlays = (chartCandles: any[]) => {
    if (!chartRef.current || chartCandles.length === 0) return;

    const closes = chartCandles.map(c => c.close);
    const emaColors = ['#3B82F6', '#8B5CF6', '#EC4899', '#F59E0B', '#10B981'];

    // Remove old EMA series
    emaSeriesRef.current.forEach((series, period) => {
      chartRef.current?.removeSeries(series);
    });
    emaSeriesRef.current.clear();

    // Add EMA overlays
    const emaPeriods = [9, 21, 50, 100, 200];
    emaPeriods.forEach((period, idx) => {
      const overlay = overlays.find(o => o.id === `ema${period}`);
      if (overlay?.enabled && closes.length >= period) {
        const ema = calculateEMA(closes, period);
        const startIdx = closes.length - ema.length;

        const emaSeries = chartRef.current!.addLineSeries({
          color: emaColors[idx],
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false
        });

        const emaData: LineData[] = ema.map((value, i) => ({
          time: (chartCandles[startIdx + i].time / 1000) as any,
          value
        }));

        emaSeries.setData(emaData);
        emaSeriesRef.current.set(period, emaSeries);
      }
    });

    // Update Bollinger Bands
    bbSeriesRef.current.forEach(series => {
      chartRef.current?.removeSeries(series);
    });
    bbSeriesRef.current = [];

    const bbOverlay = overlays.find(o => o.id === 'bb');
    if (bbOverlay?.enabled && closes.length >= 20) {
      const bb = calculateBollingerBands(closes, 20, 2);

      // Upper band
      const upperSeries = chartRef.current!.addLineSeries({
        color: '#6b7280',
        lineWidth: 1,
        lineStyle: 2,
        priceLineVisible: false,
        lastValueVisible: false
      });
      const upperData = closes.slice(-20).map((_, i) => ({
        time: (chartCandles[chartCandles.length - 20 + i].time / 1000) as any,
        value: bb.upper
      }));
      upperSeries.setData(upperData);
      bbSeriesRef.current.push(upperSeries);

      // Lower band
      const lowerSeries = chartRef.current!.addLineSeries({
        color: '#6b7280',
        lineWidth: 1,
        lineStyle: 2,
        priceLineVisible: false,
        lastValueVisible: false
      });
      const lowerData = closes.slice(-20).map((_, i) => ({
        time: (chartCandles[chartCandles.length - 20 + i].time / 1000) as any,
        value: bb.lower
      }));
      lowerSeries.setData(lowerData);
      bbSeriesRef.current.push(lowerSeries);

      // Middle band
      const middleSeries = chartRef.current!.addLineSeries({
        color: '#6b7280',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false
      });
      const middleData = closes.slice(-20).map((_, i) => ({
        time: (chartCandles[chartCandles.length - 20 + i].time / 1000) as any,
        value: bb.middle
      }));
      middleSeries.setData(middleData);
      bbSeriesRef.current.push(middleSeries);
    }
  };

  // Toggle overlay
  const toggleOverlay = (id: string) => {
    setOverlays(prev => prev.map(o =>
      o.id === id ? { ...o, enabled: !o.enabled } : o
    ));
  };

  return (
    <div className="h-full flex flex-col">
      {/* Toolbar */}
      <div className="bg-[#141414] border-b border-[#1f1f1f] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <CandlestickChart className="w-5 h-5 text-gold-500" />
              <span className="text-sm font-semibold text-white">Chart Workspace</span>
            </div>

            {/* Timeframe selector */}
            <div className="flex items-center gap-1 bg-[#0a0a0a] rounded-lg p-1">
              {timeframes.map(tf => (
                <button
                  key={tf.value}
                  onClick={() => setSelectedTimeframe(tf.value)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                    selectedTimeframe === tf.value
                      ? 'bg-gold-500 text-black'
                      : 'text-gray-400 hover:text-white hover:bg-[#1f1f1f]'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Price info */}
            {marketState && (
              <div className="flex items-center gap-4 text-sm">
                <div>
                  <span className="text-gray-500">Bid: </span>
                  <span className="font-mono text-green-500">{marketState.price.bid.toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-gray-500">Ask: </span>
                  <span className="font-mono text-red-500">{marketState.price.ask.toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-gray-500">Spread: </span>
                  <span className="font-mono text-white">{marketState.price.spread.toFixed(2)}</span>
                </div>
              </div>
            )}

            {/* Settings toggle */}
            <button
              onClick={() => setShowSettings(!showSettings)}
              className={`p-2 rounded-lg transition-colors ${
                showSettings ? 'bg-gold-500/20 text-gold-500' : 'text-gray-400 hover:text-white hover:bg-[#1f1f1f]'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Overlay settings */}
        {showSettings && (
          <div className="mt-4 flex flex-wrap gap-4 p-4 bg-[#0a0a0a] rounded-lg">
            <span className="text-xs text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <Layers className="w-4 h-4" />
              Overlays
            </span>
            {overlays.map(overlay => (
              <label key={overlay.id} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overlay.enabled}
                  onChange={() => toggleOverlay(overlay.id)}
                  className="w-4 h-4 rounded border-[#1f1f1f] bg-[#141414] text-gold-500 focus:ring-gold-500"
                />
                <span className="text-sm text-gray-400">{overlay.name}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Chart */}
      <div className="flex-1 relative">
        <div ref={chartContainerRef} className="w-full h-full" />

        {/* Legend */}
        <div className="absolute top-4 left-4 flex flex-wrap gap-3">
          {overlays.filter(o => o.enabled).map(overlay => (
            <div key={overlay.id} className="flex items-center gap-2 px-2 py-1 bg-[#141414]/90 rounded text-xs">
              {overlay.id === 'bb' && <span className="w-3 h-0.5 bg-gray-500" />}
              {overlay.id === 'fib' && <span className="w-3 h-0.5 bg-gold-500" />}
              {overlay.id === 'ema9' && <span className="w-3 h-0.5 bg-blue-500" />}
              {overlay.id === 'ema21' && <span className="w-3 h-0.5 bg-purple-500" />}
              {overlay.id === 'ema50' && <span className="w-3 h-0.5 bg-pink-500" />}
              <span className="text-gray-400">{overlay.name}</span>
            </div>
          ))}
        </div>

        {/* Regime indicator */}
        {marketState && (
          <div className="absolute top-4 right-4 px-3 py-1 bg-[#141414]/90 rounded text-xs">
            <span className="text-gray-500">Regime: </span>
            <span className={`font-medium ${
              marketState.regime === 'TREND_CONTINUATION' ? 'text-green-500' :
              marketState.regime === 'EXHAUSTION_PHASE' ? 'text-red-500' :
              marketState.regime === 'COMPRESSION_PHASE' ? 'text-yellow-500' : 'text-gray-400'
            }`}>
              {marketState.regime.replace(/_/g, ' ')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export default ChartWorkspace;
