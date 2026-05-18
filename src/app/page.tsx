'use client';

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { LayoutDashboard, Zap, CandlestickChart, BarChart3, Activity, Shield } from 'lucide-react';
import { useAppStore } from '@/lib/store';
import { useMarketData } from '@/hooks/useMarketData';

// Dynamic imports for client-side components
const Dashboard = dynamic(() => import('@/components/Dashboard'), { ssr: false });
const SignalFeed = dynamic(() => import('@/components/SignalFeed'), { ssr: false });
const ChartWorkspace = dynamic(() => import('@/components/ChartWorkspace'), { ssr: false });
const AnalyticsPanel = dynamic(() => import('@/components/AnalyticsPanel'), { ssr: false });

type TabType = 'dashboard' | 'signals' | 'chart' | 'analytics';

interface Tab {
  id: TabType;
  label: string;
  icon: React.ReactNode;
}

const tabs: Tab[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'signals', label: 'Signals', icon: <Zap className="w-4 h-4" /> },
  { id: 'chart', label: 'Chart', icon: <CandlestickChart className="w-4 h-4" /> },
  { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-4 h-4" /> },
];

function AppContent() {
  const { activeTab, setActiveTab, marketState, activeSignals } = useAppStore();
  const { } = useMarketData();
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsInitialized(true), 100);
    return () => clearTimeout(timer);
  }, []);

  if (!isInitialized) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-gold-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-gold-500 text-sm font-medium">Initializing Aegis Gold Engine...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex flex-col">
      {/* Header */}
      <header className="bg-[#141414] border-b border-[#1f1f1f] px-6 py-4">
        <div className="flex items-center justify-between">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-gold-500 to-yellow-600 flex items-center justify-center">
              <Shield className="w-6 h-6 text-black" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Aegis Gold</h1>
              <p className="text-xs text-gray-500">XAUUSD AI Signal Engine</p>
            </div>
          </div>

          {/* Live Status */}
          <div className="flex items-center gap-6">
            {marketState && (
              <div className="flex items-center gap-4 text-sm">
                <div className="flex items-center gap-2">
                  <span className="text-gray-500">XAU/USD</span>
                  <span className="font-mono font-bold text-white">{marketState.price.bid.toFixed(2)}</span>
                  <span className={`text-xs ${marketState.price.change >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                    {marketState.price.change >= 0 ? '+' : ''}{marketState.price.changePercent.toFixed(3)}%
                  </span>
                </div>
                <div className="w-px h-4 bg-[#1f1f1f]" />
                <div className="flex items-center gap-2">
                  <span className="text-gray-500">Spread</span>
                  <span className="font-mono text-white">{marketState.price.spread.toFixed(2)}</span>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-500 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
              </span>
              <span className="text-xs font-medium text-green-500">LIVE</span>
            </div>

            <div className="flex items-center gap-2 px-3 py-1.5 bg-[#0a0a0a] rounded-lg">
              <Activity className="w-4 h-4 text-gold-500" />
              <span className="text-xs text-gray-400">Signals:</span>
              <span className="text-xs font-bold text-gold-500">{activeSignals?.length || 0}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Navigation */}
      <nav className="bg-[#141414] border-b border-[#1f1f1f] px-6">
        <div className="flex gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium transition-colors relative ${
                activeTab === tab.id
                  ? 'text-gold-500'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {tab.icon}
              {tab.label}
              {activeTab === tab.id && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-gold-500" />
              )}
            </button>
          ))}
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 overflow-auto">
        {activeTab === 'dashboard' && <Dashboard />}
        {activeTab === 'signals' && <SignalFeed />}
        {activeTab === 'chart' && <ChartWorkspace />}
        {activeTab === 'analytics' && <AnalyticsPanel />}
      </main>

      {/* Footer */}
      <footer className="bg-[#141414] border-t border-[#1f1f1f] px-6 py-3">
        <div className="flex items-center justify-between text-xs text-gray-500">
          <div className="flex items-center gap-4">
            <span>Aegis Gold v1.0.0</span>
            <span className="w-px h-3 bg-[#1f1f1f]" />
            <span>AI Signal Engine</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 bg-green-500 rounded-full" />
              Market Data: Active
            </span>
            <span className="w-px h-3 bg-[#1f1f1f]" />
            <span>Last Update: {new Date().toLocaleTimeString()}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function Home() {
  return <AppContent />;
}
