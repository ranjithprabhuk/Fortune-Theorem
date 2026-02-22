import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { lazy, Suspense } from 'react'

import { AppShell } from '@/components/layout/AppShell'

const Dashboard = lazy(() => import('@/pages/Dashboard'))
const StrategyBuilder = lazy(() => import('@/pages/StrategyBuilder'))
const Backtest = lazy(() => import('@/pages/Backtest'))
const Optimizer = lazy(() => import('@/pages/Optimizer'))
const MLPipeline = lazy(() => import('@/pages/MLPipeline'))
const PaperTrading = lazy(() => import('@/pages/PaperTrading'))
const LiveTrading = lazy(() => import('@/pages/LiveTrading'))
const TradeMonitor = lazy(() => import('@/pages/TradeMonitor'))
const Analytics = lazy(() => import('@/pages/Analytics'))
const MarketData = lazy(() => import('@/pages/MarketData'))
const HistoricalData = lazy(() => import('@/pages/HistoricalData'))
const ChartViewer = lazy(() => import('@/pages/ChartViewer'))
const AIAssistant = lazy(() => import('@/pages/AIAssistant'))
const TradingTerminal = lazy(() => import('@/pages/TradingTerminal'))
const OIAnalysis = lazy(() => import('@/pages/OIAnalysis'))
const MarketStatus = lazy(() => import('@/pages/MarketStatus'))
const Settings = lazy(() => import('@/pages/Settings'))

function PageLoader() {
  return (
    <div className="flex items-center justify-center h-32 text-muted-foreground text-sm">
      Loading...
    </div>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/strategies" element={<StrategyBuilder />} />
            <Route path="/backtest" element={<Backtest />} />
            <Route path="/optimizer" element={<Optimizer />} />
            <Route path="/ml-pipeline" element={<MLPipeline />} />
            <Route path="/paper-trading" element={<PaperTrading />} />
            <Route path="/live-trading" element={<LiveTrading />} />
            <Route path="/trade-monitor" element={<TradeMonitor />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/market-data" element={<MarketData />} />
            <Route path="/historical-data" element={<HistoricalData />} />
            <Route path="/chart-viewer" element={<ChartViewer />} />
            <Route path="/ai-assistant" element={<AIAssistant />} />
            <Route path="/terminal" element={<TradingTerminal />} />
            <Route path="/oi-analysis" element={<OIAnalysis />} />
            <Route path="/market-status" element={<MarketStatus />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
