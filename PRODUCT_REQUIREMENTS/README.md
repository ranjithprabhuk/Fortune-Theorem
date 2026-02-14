# Fortune Theorem - Product Requirements

## Navigation Index

This folder contains the complete product requirements for **Fortune Theorem**, an AI-powered algorithmic trading platform for Indian stock markets (NSE Equity & F&O).

### Reading Order

Start with the **Overview** section, then read **Broker Integrations** and **Database/WebSocket** for infrastructure context. Feature documents can be read in any order after that.

---

### Foundation

| # | Section | File | Description |
|---|---------|------|-------------|
| 0.1 | Overview | [Product Vision](00-OVERVIEW/01-product-vision.md) | Mission, scope, target user, feature map |
| 0.2 | Overview | [Tech Stack & Architecture](00-OVERVIEW/02-tech-stack-architecture.md) | Technology choices, system architecture, communication patterns |
| 0.3 | Overview | [Project Structure](00-OVERVIEW/03-project-structure.md) | Monorepo layout, naming conventions, environment variables |
| 0.4 | Overview | [Design System](00-OVERVIEW/04-design-system.md) | Dark theme, colors, shadcn/ui patterns, component guidelines |
| 0.5 | Overview | [Glossary](00-OVERVIEW/05-glossary.md) | Indian market + broker-specific terminology definitions |

### Infrastructure

| # | Section | File | Description |
|---|---------|------|-------------|
| 15.1 | Broker | [Zerodha (enctoken)](15-BROKER-INTEGRATIONS/01-zerodha-enctoken-integration.md) | Login flow, enctoken extraction, historical data, WebSocket binary protocol |
| 15.2 | Broker | [Flattrade PiConnect](15-BROKER-INTEGRATIONS/02-flattrade-piconnect-integration.md) | All endpoints, jData format, field mappings, order types |
| 15.3 | Broker | [Broker Abstraction Layer](15-BROKER-INTEGRATIONS/03-broker-abstraction-layer.md) | Unified interfaces for market data and order execution |
| 16.1 | Database | [Database Schema](16-DATABASE/01-database-schema.md) | All tables, columns, types, indexes, relationships |
| 16.2 | Database | [TimescaleDB Configuration](16-DATABASE/02-timescaledb-hypertables.md) | Hypertables, compression, retention, continuous aggregates |
| 17.1 | Real-time | [WebSocket Infrastructure](17-WEBSOCKET-REALTIME/01-websocket-infrastructure.md) | Zerodha WS binary parsing, backend relay to frontend |
| 17.2 | Real-time | [Event System](17-WEBSOCKET-REALTIME/02-event-system-pubsub.md) | Internal event bus, event types, publisher-subscriber patterns |
| 14.1 | Data | [Historical Data Management](14-HISTORICAL-DATA/01-historical-data-management.md) | Download UI, rate limiting, gap detection, scheduling |

### Features

| # | Section | File | Description |
|---|---------|------|-------------|
| 1.1 | Dashboard | [Dashboard Home](01-DASHBOARD/01-dashboard-home.md) | Portfolio summary, active strategies, market overview, quick actions |
| 2.1 | Strategy | [Visual Strategy Builder](02-STRATEGY-BUILDER/01-visual-strategy-builder.md) | Drag-drop nodes, indicators, conditions, validation |
| 2.2 | Strategy | [Code Strategy Editor](02-STRATEGY-BUILDER/02-code-strategy-editor.md) | Monaco editor, Strategy SDK API, templates, sandboxing |
| 2.3 | Strategy | [AI Strategy Generation](02-STRATEGY-BUILDER/03-ai-strategy-generation.md) | Claude CLI integration, prompts, code generation, guardrails |
| 2.4 | Strategy | [Strategy Management](02-STRATEGY-BUILDER/04-strategy-management.md) | CRUD, versioning, import/export, tagging, folders |
| 3.1 | Backtest | [Backtesting Engine](03-BACKTESTING/01-backtesting-engine.md) | Event-driven simulation, fees model, slippage, F&O handling |
| 3.2 | Backtest | [Results Visualization](03-BACKTESTING/02-backtest-results-visualization.md) | Metrics dashboard, charts, trade log, comparison, export |
| 4.1 | Paper | [Paper Trading Engine](04-PAPER-TRADING/01-paper-trading-engine.md) | Virtual portfolio, fill simulation, real-time P&L |
| 5.1 | Live | [Live Trading Engine](05-LIVE-TRADING/01-live-trading-engine.md) | Strategy deployment, order routing, auto-start/stop |
| 5.2 | Live | [Order Management](05-LIVE-TRADING/02-order-management.md) | All Flattrade order types, field mapping, GTT/OCO |
| 5.3 | Live | [Risk Management](05-LIVE-TRADING/03-risk-management.md) | Pre-trade checks, daily limits, kill switch, circuit breakers |
| 6.1 | Monitor | [Trade Monitor](06-TRADE-MONITOR/01-trade-monitor-realtime.md) | Live positions, orders, trades, alerts, multi-strategy view |
| 7.1 | Analytics | [P&L Analytics](07-PNL-ANALYTICS/01-pnl-analytics.md) | P&L views, charges breakdown, calendar heatmap, export |
| 8.1 | Research | [Market Data & Research](08-MARKET-DATA-RESEARCH/01-market-data-research.md) | Watchlists, charting, screener, F&O option chain |
| 9.1 | AI | [AI Assistant](09-AI-ASSISTANT/01-ai-assistant-claude.md) | Chat UI, context feeding, system prompts, safety guardrails |
| 10.1 | Settings | [Settings & Configuration](10-SETTINGS/01-settings-configuration.md) | Broker credentials, risk params, notifications, data management |
| 11.1 | Terminal | [Trading Terminal](11-TRADING-TERMINAL/01-one-page-trading-terminal.md) | Compact/advanced toggle, live/paper mode, keyboard shortcuts |
| 12.1 | OI | [OI Chain & Change](12-OI-ANALYSIS/01-oi-chain-and-change.md) | Option chain table, OI change bars, buildup classification |
| 12.2 | OI | [PCR, Max Pain & Buildup](12-OI-ANALYSIS/02-pcr-maxpain-buildup.md) | PCR gauge, max pain calculation, support/resistance from OI |
| 12.3 | OI | [Multi-Expiry Analysis](12-OI-ANALYSIS/03-multi-expiry-analysis.md) | Cross-expiry comparison, rollover tracking, time decay |
| 13.1 | Status | [Market Status](13-MARKET-STATUS/01-market-status-overview.md) | Market phase, broker health, WebSocket status, holidays |

---

### Cross-Reference Guide

**Building order execution?** Read: 05-LIVE-TRADING/, 15-BROKER-INTEGRATIONS/02 (Flattrade), 15-BROKER-INTEGRATIONS/03 (abstraction), 16-DATABASE/01 (orders/trades tables)

**Building market data pipeline?** Read: 15-BROKER-INTEGRATIONS/01 (Zerodha), 17-WEBSOCKET-REALTIME/, 14-HISTORICAL-DATA/, 16-DATABASE/02 (TimescaleDB)

**Building strategy system?** Read: 02-STRATEGY-BUILDER/, 03-BACKTESTING/, 04-PAPER-TRADING/, 05-LIVE-TRADING/01

**Building OI analysis?** Read: 12-OI-ANALYSIS/, 15-BROKER-INTEGRATIONS/01 (Zerodha quotes with OI), 15-BROKER-INTEGRATIONS/02 (Flattrade GetOptionGreek), 17-WEBSOCKET-REALTIME/

**Building the UI?** Read: 00-OVERVIEW/04-design-system.md first, then individual feature docs for page layouts
