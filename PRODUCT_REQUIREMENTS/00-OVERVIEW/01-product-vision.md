# Product Vision

## Product Name & Tagline

**Fortune Theorem** — AI-Powered Algorithmic Trading Platform for Indian Stock Markets

---

## Mission

Enable a single retail trader to create, backtest, paper trade, and deploy algorithmic trading strategies on Indian markets (NSE Equity and F&O) with AI assistance, all from a local desktop application. The platform eliminates the need for expensive data subscriptions, complex infrastructure setup, or cloud hosting by running entirely on the trader's own machine.

---

## Target User

- **Primary persona**: A single retail trader running the platform locally on their own machine.
- **Technical profile**: Comfortable writing basic TypeScript/JavaScript code but wants AI assistance for designing complex strategies, writing indicator logic, and debugging trading rules.
- **Not a multi-user SaaS**: No user accounts, no authentication layer, no multi-tenancy. One trader, one machine, one instance.
- **Market focus**: Trades on NSE — both cash (equity) and F&O segments (index options/futures and stock options/futures).
- **Broker relationships**: Has accounts with Zerodha (for market data) and Flattrade (for order execution).

---

## Core Value Proposition

### Zero API Subscription Costs

- **Market data**: Uses Zerodha's unofficial enctoken mechanism to stream real-time quotes and fetch historical candle data at no cost — no Kite Connect API subscription required.
- **Order execution**: Uses Flattrade's free trading API for placing and managing live orders — no per-order API charges.
- **AI assistance**: Leverages Claude CLI with an existing Max subscription for strategy generation, code review, and analysis — no per-call API costs.

### AI-Powered Strategy Creation

- Claude CLI integration enables natural-language strategy ideation, automatic code generation, indicator implementation, and debugging assistance.
- The trader describes what they want; the AI writes, explains, and refines the strategy code.

### Complete Trading Lifecycle

The platform covers every stage from idea to execution to review:

```
Idea --> Code --> Backtest --> Paper Trade --> Live Deploy --> Monitor --> Analyze
```

1. **Idea**: Describe a strategy concept in plain language or use the visual builder.
2. **Code**: AI generates TypeScript strategy code, or the trader writes it manually.
3. **Backtest**: Run the strategy against historical 1-minute candle data with detailed performance analytics.
4. **Paper Trade**: Simulate live execution against real-time market data without risking capital.
5. **Live Deploy**: Execute real orders through Flattrade with configurable risk controls.
6. **Monitor**: Real-time dashboard showing open positions, pending orders, P&L, and strategy state.
7. **Analyze**: Post-session analytics including trade log, equity curve, drawdown analysis, and performance metrics.

### Professional-Grade Analytics & Monitoring

- Real-time P&L tracking with mark-to-market updates.
- Detailed backtesting reports: Sharpe ratio, max drawdown, win rate, profit factor, and more.
- Options-specific analytics: OI analysis, put-call ratio, max pain, OI buildup tracking.
- WebSocket-driven live data with sub-second update latency.

---

## Scope

### In Scope (v1)

- **NSE Equity (Cash segment)**: Buy/sell equity shares on NSE.
- **NSE F&O (Futures & Options)**:
  - Index derivatives: NIFTY, BANKNIFTY, FINNIFTY.
  - Stock futures and stock options.
  - All standard expiries (weekly and monthly).
- **Single-instrument strategies**: Each strategy operates on one instrument at a time.
- **Historical data**: 1-minute candle data fetched from Zerodha, stored in TimescaleDB for fast backtesting.
- **Real-time streaming**: WebSocket-based live market data (LTP, depth, OHLC) from Zerodha.
- **Order types**: Market, Limit, SL, SL-M orders via Flattrade.
- **Strategy languages**: TypeScript and JavaScript only.
- **Deployment**: Local machine only.

### Future Scope (Not v1)

- **MCX (Commodities)**: Crude oil, natural gas, gold, silver, etc.
- **BSE**: Bombay Stock Exchange instruments.
- **CDS (Currency Derivatives)**: USD/INR and other currency pairs.
- **Multi-instrument / Pair strategies**: Strategies that trade two or more instruments simultaneously (pair trading, spread strategies, basket orders).
- **Multi-user support**: User accounts, role-based access, shared strategy libraries.
- **Cloud deployment**: Remote hosting, mobile access, always-on execution.

---

## Feature Map

The platform consists of 17 feature areas organized into functional groups.

### Trading Core

| # | Feature | Description |
|---|---------|-------------|
| 1 | **Live Trading** | Execute real orders on NSE via Flattrade API with risk controls, position sizing, and order management. |
| 2 | **Paper Trading** | Simulate strategy execution against real-time market data with a virtual portfolio, matching live trading behavior without capital risk. |
| 3 | **Trading Terminal** | Manual order placement interface with market depth, quick order entry, and position management — for discretionary trades alongside automated strategies. |

### Strategy Development

| # | Feature | Description |
|---|---------|-------------|
| 4 | **Strategy Builder (Visual)** | Drag-and-drop interface for constructing strategies from pre-built indicator blocks and condition nodes without writing code. |
| 5 | **Strategy Builder (Code)** | Full code editor with TypeScript support, syntax highlighting, auto-completion, and strategy template scaffolding. |
| 6 | **Strategy Builder (AI)** | Natural-language strategy creation via Claude CLI — describe a strategy in plain English, get working TypeScript code with explanations. |
| 7 | **Backtesting Engine** | High-performance event-driven backtester that replays historical 1-minute candle data through strategy logic, producing detailed performance reports. |

### Monitoring & Analytics

| # | Feature | Description |
|---|---------|-------------|
| 8 | **Dashboard** | Central hub showing portfolio summary, active strategies, today's P&L, open positions, recent trades, and system health at a glance. |
| 9 | **Trade Monitor** | Real-time view of all active strategy executions — pending signals, open orders, fills, rejections, and strategy state transitions. |
| 10 | **P&L Analytics** | Comprehensive performance analysis: equity curves, drawdown charts, trade logs, Sharpe ratio, profit factor, win rate, and segment-wise breakdowns. |
| 11 | **OI Analysis** | Options-focused analytics: option chain viewer, put-call ratio (PCR), max pain calculation, OI buildup detection, and multi-expiry comparison. |

### Data & Infrastructure

| # | Feature | Description |
|---|---------|-------------|
| 12 | **Market Data & Research** | Real-time quotes, watchlists, instrument search, and fundamental/technical data lookup for NSE equity and F&O instruments. |
| 13 | **Historical Data Management** | Download, store, and manage historical 1-minute candle data in TimescaleDB — with gap detection, data quality checks, and incremental updates. |
| 14 | **WebSocket Infrastructure** | Persistent WebSocket connections to Zerodha for real-time tick data, with automatic reconnection, heartbeat monitoring, and data fan-out to consumers. |
| 15 | **Database (TimescaleDB)** | Time-series optimized PostgreSQL database for storing candle data, trade logs, strategy state, and analytics — with hypertable partitioning for fast queries. |
| 16 | **Broker Integrations** | Dual-broker architecture: Zerodha (enctoken-based market data and historical candles) and Flattrade (jKey-based order execution and position tracking). |

### System

| # | Feature | Description |
|---|---------|-------------|
| 17 | **AI Assistant** | Claude CLI integration for strategy help, code debugging, market analysis prompts, and trading concept explanations — accessible throughout the platform. |
| 18 | **Settings** | Configuration for broker credentials, database connection, default strategy parameters, risk limits, notification preferences, and system tuning. |
| 19 | **Market Status** | Real-time display of market state (pre-open, open, closed), broker connection health, WebSocket status, and data feed quality indicators. |

### Feature Relationships

```
Broker Integrations (Zerodha + Flattrade)
    |
    +-- WebSocket Infrastructure (real-time data from Zerodha)
    |       |
    |       +-- Trade Monitor (live order/position updates)
    |       +-- Paper Trading (simulated execution on live data)
    |       +-- Live Trading (real order execution via Flattrade)
    |       +-- OI Analysis (live option chain data)
    |       +-- Market Data & Research (real-time quotes)
    |
    +-- Historical Data Management (candle data from Zerodha)
            |
            +-- Database / TimescaleDB (persistent storage)
            |       |
            |       +-- Backtesting Engine (replays stored candles)
            |       +-- P&L Analytics (queries trade history)
            |
            +-- Strategy Builder (Visual / Code / AI)
                    |
                    +-- AI Assistant (Claude CLI for code generation)
                    |
                    +-- Backtesting Engine --> Paper Trading --> Live Trading
                                                                    |
                                                                    +-- Trade Monitor
                                                                    +-- Dashboard
                                                                    +-- P&L Analytics

Settings & Market Status: Cross-cutting — affect all features.
Trading Terminal: Standalone manual trading, parallel to automated strategies.
```

---

## Deployment Model

### Architecture

- **Single process**: A Bun server that serves both the REST/WebSocket API and the static frontend (built React/Vite app) from one process.
- **Database**: TimescaleDB running locally — either installed natively or via Docker container.
- **No cloud dependencies**: The platform operates entirely on the local machine. The only external network calls are:
  - Zerodha servers (login, market data WebSocket, historical candle API).
  - Flattrade servers (login, order placement API).
  - Claude CLI (AI assistance, runs locally but calls Anthropic API).

### Runtime Requirements

- **Bun**: JavaScript/TypeScript runtime for the server process.
- **TimescaleDB**: PostgreSQL extension for time-series data storage.
- **Node.js ecosystem**: Compatible with npm packages where needed.
- **Browser**: Any modern browser for the frontend UI (accessed via localhost).

### Startup Sequence

1. Start TimescaleDB (if not already running).
2. Start the Bun server process.
3. Open browser to `localhost:<port>`.
4. Log in to Zerodha (obtain enctoken) and Flattrade (obtain jKey).
5. Platform is ready for use.

---

## Key Constraints

### Broker Authentication

- **Daily re-login required**: Both Zerodha enctoken and Flattrade jKey expire at the end of each trading day. The trader must re-authenticate every morning before market open.
- **Zerodha enctoken is unofficial**: This mechanism bypasses the paid Kite Connect API. It relies on scraping Zerodha's web login flow. If Zerodha changes their login page, cookie handling, or session management, the enctoken extraction will break until the integration is updated.
- **Flattrade jKey**: Obtained through Flattrade's official API login flow. More stable but still expires daily.

### Market Hours

- **Live trading window**: 9:15 AM to 3:30 PM IST (Indian Standard Time), Monday through Friday, excluding market holidays.
- **Pre-market session**: 9:00 AM to 9:15 AM IST — limited order types.
- **After-market orders**: AMO window varies by broker.
- **Data availability**: Historical data and research features work outside market hours. Paper trading and live trading require the market to be open.

### Strategy Constraints

- **Single instrument per strategy**: Each strategy instance trades exactly one instrument. No pair trading, no basket strategies, no multi-leg execution in v1.
- **TypeScript/JavaScript only**: All strategy code must be written in TypeScript or JavaScript. No Python, no Pine Script, no other languages.
- **Event-driven execution**: Strategies respond to candle close events (1-minute granularity). No tick-by-tick strategy execution in the core engine.

### Data Constraints

- **1-minute candle resolution**: The finest granularity for historical data and backtesting. No tick data storage or replay.
- **Zerodha historical data limits**: API rate limits and maximum date range per request apply. Large historical downloads must be batched.

### Platform Constraints

- **Local-only execution**: No remote access, no mobile app, no cloud failover. If the machine goes down, trading stops.
- **Single instance**: Not designed to run multiple instances simultaneously on the same machine.
- **No built-in alerting beyond the UI**: The trader must be at their desk monitoring the platform during live trading.

---

## Success Metrics

These are self-measured benchmarks for the trader to evaluate platform effectiveness.

### Strategy Development Speed

- **Target**: Create a new strategy (from idea to backtest-ready code) within **30 minutes**, with AI assistance.
- **Measurement**: Time from opening Strategy Builder to first successful backtest run.

### Backtesting Performance

- **Target**: Backtest 1 year of 1-minute candle data (approximately 252 trading days x 375 candles = ~94,500 candles) completes in under **30 seconds**.
- **Measurement**: Wall-clock time from backtest start to results display.

### Paper Trading Fidelity

- **Target**: Paper trade execution reflects live market conditions within **100ms** latency from tick receipt to simulated fill.
- **Measurement**: Timestamp difference between WebSocket tick arrival and paper trade fill generation.

### Live Order Latency

- **Target**: Live orders placed within **500ms** of strategy signal generation.
- **Measurement**: Timestamp difference between strategy signal emission and broker API order confirmation.

### Platform Reliability

- **Target**: **Zero** missed trades due to platform issues (crashes, WebSocket disconnects, database errors) during market hours.
- **Measurement**: Count of strategy signals that failed to generate corresponding orders due to non-market, non-broker platform failures.
- **Expectation**: Broker-side rejections (margin, circuit limits) and network outages are not counted as platform failures.
