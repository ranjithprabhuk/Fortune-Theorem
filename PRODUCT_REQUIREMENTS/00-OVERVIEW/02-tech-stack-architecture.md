# Tech Stack & Architecture

> Fortune Theorem - AI-Powered Algorithmic Trading Platform for Indian Markets (NSE Equity & F&O)

This document defines every technology choice, the system architecture, communication patterns, port assignments, and cross-cutting concerns (authentication, error handling, CORS) for the entire platform.

---

## Table of Contents

- [1. Tech Stack](#1-tech-stack)
  - [1.1 Frontend](#11-frontend)
  - [1.2 Backend](#12-backend)
  - [1.3 Database](#13-database)
  - [1.4 AI](#14-ai)
  - [1.5 External APIs](#15-external-apis)
- [2. System Architecture](#2-system-architecture)
  - [2.1 Architecture Diagram](#21-architecture-diagram)
  - [2.2 Layer Descriptions](#22-layer-descriptions)
- [3. Communication Patterns](#3-communication-patterns)
- [4. Port Assignments](#4-port-assignments)
- [5. CORS & Proxy Configuration](#5-cors--proxy-configuration)
- [6. Authentication Architecture](#6-authentication-architecture)
- [7. Error Handling Strategy](#7-error-handling-strategy)
- [8. Development vs Production](#8-development-vs-production)

---

## 1. Tech Stack

### 1.1 Frontend

| Technology | Version | Purpose | Rationale |
|---|---|---|---|
| **React** | 18+ | UI framework | Component-based architecture enables reusable widgets (charts, tables, forms). Largest ecosystem of third-party libraries. Concurrent rendering features (Suspense, transitions) improve perceived performance for data-heavy dashboards. |
| **TypeScript** | 5.x | Type safety | Compile-time error detection is critical for a trading platform where a wrong type could mean an incorrect order. Provides excellent IDE autocompletion for strategy SDK types, broker API shapes, and database models. |
| **Vite** | 5.x | Build tool & dev server | Sub-second HMR (Hot Module Replacement) during development. Rollup-based production builds with tree-shaking, code splitting, and chunk optimization. Native ESM support pairs well with Bun runtime on the backend. |
| **TailwindCSS** | 3.x | Styling | Utility-first approach enforces a consistent design system. No CSS naming collisions. Purged production builds are extremely small. Dark theme support via `class` strategy works perfectly for the always-dark trading UI. |
| **shadcn/ui** | latest | Component library | Not installed as a dependency -- components are copied into the project and fully customizable. Built on Radix UI primitives (accessible, keyboard-navigable). Integrates natively with TailwindCSS. Provides complex components out of the box: dialogs, dropdowns, tabs, data tables, command palette, sheets, toasts. |
| **Zustand** | 4.x | State management | Lightweight (~1KB), no boilerplate, no providers/wrappers. Perfect for a single-user app where Redux's ceremony is overkill. Supports middleware (persist, devtools, immer). Stores can be composed and subscribed to selectively, preventing unnecessary re-renders on fast-updating market data. |
| **Lightweight Charts** | 4.x (TradingView) | Candlestick / price charts | The same rendering engine used by TradingView.com. Handles millions of data points efficiently via WebGL. Supports candlestick, line, area, bar, histogram series. Built-in crosshair, legends, time axis, price scale. Critical for market data visualization and backtest result overlays. |
| **Recharts** | 2.x | Analytics charts | Declarative, composable React charting library. Used for non-price charts: P&L bar charts, equity curves (line), win rate distribution (pie), trade heatmaps (calendar), drawdown visualization. Recharts handles the analytics layer while Lightweight Charts handles the market data layer. |
| **Monaco Editor** | latest | Code editor | The exact editor from VS Code, embedded in the browser. Provides syntax highlighting, IntelliSense, error markers, minimap, multi-cursor, find/replace. Essential for the Code Strategy Editor where users write TypeScript strategy logic. Supports custom language services for the Strategy SDK autocompletion. |
| **React Router** | v6 | Client-side routing | Nested route support maps perfectly to the sidebar navigation + page layout pattern. Loader/action pattern for data fetching. URL-driven state for shareable backtest results and strategy links. |

**Additional Frontend Libraries:**

- **@tanstack/react-table** -- headless table logic for order book, trade log, positions tables
- **react-hot-toast** or **sonner** -- toast notification system for trade alerts, errors
- **date-fns** -- date manipulation (market hours, expiry dates, IST timezone handling)
- **clsx** / **tailwind-merge** -- conditional className composition
- **react-resizable-panels** -- draggable panel layouts for the Trading Terminal

### 1.2 Backend

| Technology | Version | Purpose | Rationale |
|---|---|---|---|
| **Bun** | 1.x | JavaScript/TypeScript runtime | 3-4x faster startup than Node.js. Native TypeScript execution (no transpilation step). Built-in test runner (`bun test`) eliminates Jest/Vitest dependency. Built-in SQLite for potential local caching. `Bun.spawn()` for subprocess management (Claude CLI). `Bun.serve()` with native WebSocket support. Built-in `.env` loading. |
| **Elysia** | 1.x | HTTP framework | Purpose-built for Bun, leveraging Bun's native HTTP server for maximum throughput. End-to-end type safety -- route definitions, request/response types, and validation schemas are all TypeScript-native. Built-in WebSocket support on the same server (no separate ws library). Plugin ecosystem: CORS, static files, Swagger docs. Fastest HTTP framework in Bun benchmarks. |
| **Drizzle ORM** | 0.3x+ | Database ORM / query builder | Type-safe SQL queries -- TypeScript types are derived from schema definitions. Supports raw SQL when needed (critical for TimescaleDB-specific functions like `time_bucket`, `compress_chunk`). Zero-overhead query generation. Migration system with `drizzle-kit`. Works natively with PostgreSQL via `drizzle-orm/node-postgres` or `drizzle-orm/postgres-js`. |
| **node-cron** | 3.x | Task scheduling | Cron-expression-based scheduling for automated tasks: daily market-open login, historical data gap fills, end-of-day P&L snapshots, token refresh. Lightweight, no external dependencies. Compatible with Bun runtime. |

**Additional Backend Libraries:**

- **postgres** (postgres.js) -- PostgreSQL driver (used by Drizzle, also available for raw TimescaleDB queries)
- **zod** -- runtime schema validation for API request bodies, broker API responses
- **ws** or Bun native WebSocket -- Zerodha binary WebSocket protocol parsing
- **otplib** -- TOTP generation for automated Zerodha login

### 1.3 Database

| Technology | Version | Purpose | Rationale |
|---|---|---|---|
| **TimescaleDB** | 2.x (on PostgreSQL 16) | Primary database | PostgreSQL extension optimized for time-series data. A trading platform is fundamentally a time-series application -- every candle, tick, order, trade, and P&L snapshot is timestamped. |

**Why TimescaleDB instead of plain PostgreSQL:**

| Feature | Plain PostgreSQL | TimescaleDB | Impact on Fortune Theorem |
|---|---|---|---|
| **Hypertables** | Manual table partitioning | Automatic time-based partitioning | 1-minute candle data for 2000+ NSE instruments over years generates hundreds of millions of rows. Hypertables partition transparently by time chunks (e.g., 1-week chunks), keeping queries fast regardless of total data volume. |
| **Compression** | pg_compress (limited) | Native columnar compression (90-95% ratio) | Historical candle data compresses from ~100GB to ~5-10GB. Compressed chunks are still queryable without decompression step. |
| **Continuous Aggregates** | Materialized views (manual refresh) | Incrementally updated materialized views | 5-min, 15-min, 1-hour, daily candles are automatically derived from 1-min data and incrementally updated as new data arrives. No need to store redundant timeframes. |
| **Retention Policies** | Manual DELETE + VACUUM | `drop_chunks()` policy | Automatically drop tick data older than 30 days, keep 1-min candles for 3 years, keep daily candles forever. No manual maintenance. |
| **Time-bucket queries** | Complex date_trunc + GROUP BY | `time_bucket('5 min', timestamp)` | Clean, optimized aggregation for any arbitrary timeframe. Essential for OHLCV resampling. |
| **Chunk exclusion** | Index-based filtering | Automatic chunk pruning | Queries like "get NIFTY candles for last 5 days" skip all chunks outside that time range entirely. Orders of magnitude faster than index scans on a monolithic table. |

**Database tables span two categories:**

1. **Time-series tables** (hypertables): `candles_1min`, `ticks`, `portfolio_snapshots`, `strategy_signals` -- these benefit directly from TimescaleDB features.
2. **Relational tables** (regular PostgreSQL): `strategies`, `orders`, `trades`, `broker_credentials`, `settings` -- these use standard PostgreSQL features and Drizzle ORM.

### 1.4 AI

| Technology | Purpose | Rationale |
|---|---|---|
| **Claude CLI** (subprocess) | AI-powered strategy generation, analysis, and assistant | Invoked as a subprocess via `Bun.spawn('claude', [...args])`. Streams stdout for real-time token display in the chat UI. No API key management -- authenticates via the user's existing Claude Max subscription. |

**How Claude CLI is used:**

- **Strategy Generation**: User describes a trading idea in natural language. The system passes a system prompt (with Strategy SDK reference, market rules, risk constraints) + the user's request to Claude CLI. The output is a complete TypeScript strategy file.
- **Backtest Analysis**: After a backtest completes, the metrics, trade log (sampled), and equity curve data are serialized and passed to Claude CLI with an analysis prompt. Claude returns insights, identifies patterns, and suggests improvements.
- **Code Review**: When a user writes or modifies strategy code, Claude CLI reviews it for logical errors, risk issues, and optimization opportunities.
- **General Assistant**: The AI Assistant chat page streams Claude CLI output in real-time for ad-hoc questions about markets, strategies, and platform usage.

**Context window strategy:**

- Claude's context window is large enough to accommodate: strategy source code (typically 200-500 lines) + backtest summary metrics + sampled trade log (last 50 trades) + system prompt with SDK reference.
- For very large outputs (full trade logs), results are written to a temp file and the file path is passed instead.

### 1.5 External APIs

#### Zerodha (Unofficial enctoken) -- Market Data Only

| Endpoint Category | Usage | Key Details |
|---|---|---|
| **Login + enctoken** | Authentication | POST to `kite.zerodha.com/api/login` with user_id + password, then 2FA with TOTP. Extract `enctoken` from response cookies. |
| **Historical candles** | OHLCV data download | `/api/instruments/historical/{instrument_token}/{interval}` -- supports 1min, 5min, 15min, 30min, 60min, day. Rate limit: 3 requests/second. |
| **Live quotes** | Current market snapshot | `/api/quote?i=NSE:NIFTY 50&i=NSE:RELIANCE` -- returns LTP, OHLC, volume, OI, bid/ask. |
| **Instrument master** | Symbol-to-token mapping | `/api/instruments` -- CSV dump of all tradable instruments (~100K rows). Downloaded daily. Maps trading symbols to numeric instrument tokens needed for data APIs and WebSocket subscriptions. |
| **WebSocket streaming** | Real-time tick data | Binary WebSocket protocol at `wss://ws.zerodha.com`. Supports three modes: `modeFull` (LTP + OHLC + depth), `modeQuote` (LTP + OHLC), `modeLTP` (LTP only). Binary frames must be parsed according to Zerodha's byte-offset specification. |

**Why Zerodha for data:**
- Most reliable and fastest market data among Indian brokers
- WebSocket binary protocol is bandwidth-efficient (critical for streaming 100+ instruments)
- Historical data covers long timeframes with 1-minute granularity
- enctoken approach avoids paid API subscription (uses existing Zerodha trading account)

#### Flattrade PiConnect API -- Order Execution Only

| Endpoint Category | Usage | Key Details |
|---|---|---|
| **Authentication** | Session token (jKey) | OAuth redirect flow: user logs in via browser at `https://piconnect.flattrade.in/...`, redirect callback receives `requestCode`, exchanged for `jKey` session token. |
| **Place Order** | New order submission | POST `/NorenWClientTP/PlaceOrder` with `jData` JSON (symbol, qty, price, order type, product type). Returns `norenordno` (order number). |
| **Modify Order** | Amend pending orders | POST `/NorenWClientTP/ModifyOrder` -- change price, qty, or order type of pending orders. |
| **Cancel Order** | Cancel pending orders | POST `/NorenWClientTP/CancelOrder` -- requires `norenordno`. |
| **Order Book** | All orders for the day | POST `/NorenWClientTP/OrderBook` -- returns complete order history with status. |
| **Trade Book** | All executed trades | POST `/NorenWClientTP/TradeBook` -- returns fills with actual execution prices. |
| **Positions** | Open positions (day/net) | POST `/NorenWClientTP/PositionBook` -- returns current positions with P&L. |
| **Holdings** | Delivery holdings | POST `/NorenWClientTP/Holdings` -- CNC/delivery equity holdings. |
| **Limits** | Account margins | POST `/NorenWClientTP/Limits` -- available margin, used margin, collateral. |
| **GTT / OCO** | Conditional orders | Good-Till-Triggered and One-Cancels-Other order types for stop-loss management. |

**Why Flattrade for execution:**
- Competitive brokerage rates (flat fee structure)
- Official API (PiConnect) -- no unofficial workarounds needed for order placement
- Supports all required order types: LIMIT, MARKET, SL, SL-M for both equity and F&O
- GTT/OCO support for persistent stop-loss/take-profit orders

**Why separate brokers for data vs execution:**
- Best-of-breed approach: Zerodha has superior data infrastructure; Flattrade has favorable execution costs
- Separation of concerns: data pipeline failures never affect order execution and vice versa
- Redundancy: if one broker has an outage, the other continues functioning in its domain

---

## 2. System Architecture

### 2.1 Architecture Diagram

```
┌──────────────────────────────────────────────────────────────┐
│                     FRONTEND (React + TypeScript)             │
│   Vite Dev Server / Static Build served by Elysia            │
│   Port: 5173 (dev) / served from backend (prod)              │
├───────────────┬───────────────────────────────┬──────────────┤
│   REST API    │      WebSocket Client         │   UI State   │
│   (fetch)     │      (live ticks, trades,     │   (Zustand)  │
│               │       signals, P&L)           │              │
└───────┬───────┴───────────────┬───────────────┴──────────────┘
        │                       │
        │  HTTP requests        │  ws://localhost:3000/ws
        │  to /api/*            │
        ▼                       ▼
┌──────────────────────────────────────────────────────────────┐
│                  BACKEND (Bun + Elysia)                       │
│                     Port: 3000                                │
├──────────┬───────────┬───────────┬───────────┬───────────────┤
│   REST   │ WebSocket │  Trading  │ Backtest  │    Claude     │
│  Routes  │  Server   │  Engine   │  Engine   │    CLI        │
│          │           │           │           │  (subprocess) │
│ /api/v1  │  /ws      │  live +   │  event-   │  Bun.spawn() │
│  CRUD    │  pub/sub  │  paper    │  driven   │  streaming    │
│  ops     │  relay    │  trading  │  simulation│  stdout      │
├──────────┴───────────┴─────┬─────┴───────────┴───────────────┤
│                            │                                  │
│     Internal Event Bus (Pub/Sub)                              │
│     - tick:received, order:placed, order:filled               │
│     - signal:generated, strategy:started, pnl:updated         │
│                            │                                  │
├────────────────────────────┼──────────────────────────────────┤
│                            │                                  │
│     Broker Abstraction Layer                                  │
│     ┌──────────────┐   ┌──────────────────┐                  │
│     │   Zerodha    │   │    Flattrade     │                  │
│     │   Adapter    │   │    Adapter       │                  │
│     │              │   │                  │                  │
│     │ - historicals│   │ - placeOrder()   │                  │
│     │ - quotes     │   │ - modifyOrder()  │                  │
│     │ - instruments│   │ - cancelOrder()  │                  │
│     │ - WS ticks   │   │ - orderBook()    │                  │
│     │              │   │ - positions()    │                  │
│     │ (data only)  │   │ - limits()       │                  │
│     │              │   │ (orders only)    │                  │
│     └──────┬───────┘   └────────┬─────────┘                  │
├────────────┼────────────────────┼─────────────┬──────────────┤
             │                    │              │
             ▼                    ▼              ▼
      ┌────────────┐     ┌────────────┐  ┌───────────────┐
      │  Zerodha   │     │ Flattrade  │  │  TimescaleDB  │
      │  APIs      │     │  APIs      │  │  (PostgreSQL) │
      │            │     │            │  │               │
      │ kite.      │     │ piconnect. │  │  Port: 5432   │
      │ zerodha.com│     │ flattrade. │  │               │
      │            │     │ in         │  │  Hypertables: │
      │ + WebSocket│     │            │  │  - candles    │
      │ wss://ws.  │     │ All POST   │  │  - ticks      │
      │ zerodha.com│     │ endpoints  │  │  - snapshots  │
      └────────────┘     └────────────┘  └───────────────┘
```

### 2.2 Layer Descriptions

#### Frontend Layer

The React application is the sole user interface. In development, Vite serves it on port 5173 with Hot Module Replacement. In production, the built static files (`dist/`) are served directly by the Elysia backend, eliminating the need for a separate web server.

Key responsibilities:
- Render dashboards, charts, tables, and forms
- Manage UI state with Zustand stores (market data store, strategy store, order store, settings store)
- Establish WebSocket connection to backend for real-time updates
- Make REST API calls for all CRUD operations
- Host Monaco Editor for strategy code editing
- Render TradingView Lightweight Charts for market data visualization

#### Backend Layer

The Bun + Elysia server is the central orchestrator. All external communication (broker APIs, Claude CLI, database) flows through the backend. The frontend never communicates directly with external services.

**REST Routes (`/api/v1/...`):**
- Strategies: CRUD, versioning, import/export
- Backtests: trigger, status, results
- Orders: manual order placement, modification, cancellation
- Market data: quotes, historical data (proxied from Zerodha)
- Settings: broker credentials, risk parameters
- Health: system status, broker connectivity, database health

**WebSocket Server (`/ws`):**
- Single WebSocket endpoint with message-type-based routing
- Relays live market ticks from Zerodha WebSocket to connected frontend clients
- Pushes order status updates, fill notifications, strategy signals
- Sends real-time P&L calculations
- Supports subscription-based filtering (subscribe to specific instruments, strategies)

**Trading Engine:**
- Manages strategy lifecycle: start, stop, pause, resume
- Executes strategy logic on each incoming tick
- Routes generated signals to the Flattrade adapter for order placement
- Handles both live trading and paper trading modes
- Enforces risk management rules before every order

**Backtest Engine:**
- Event-driven simulation engine
- Replays historical candle data through strategy logic
- Simulates order fills with configurable slippage and fee models
- Calculates comprehensive performance metrics (Sharpe, Sortino, max drawdown, win rate, etc.)
- Runs in a separate worker to avoid blocking the main event loop

**Claude CLI Integration:**
- Spawns `claude` as a subprocess via `Bun.spawn()`
- Passes system prompts + user context via stdin or command-line arguments
- Streams stdout back to the frontend via WebSocket for real-time token display
- Manages concurrent Claude sessions (one per feature: strategy gen, analysis, assistant)

#### Broker Abstraction Layer

A unified interface that decouples the application from specific broker implementations. If a broker is replaced in the future, only the adapter changes -- no application logic modifications needed.

```typescript
// Market Data Interface (implemented by Zerodha Adapter)
interface IMarketDataProvider {
  getHistoricalCandles(params: CandleRequest): Promise<Candle[]>;
  getQuotes(instruments: string[]): Promise<Quote[]>;
  getInstrumentMaster(): Promise<Instrument[]>;
  subscribeTicks(tokens: number[], mode: TickMode): void;
  onTick(callback: (tick: Tick) => void): void;
  connect(): Promise<void>;
  disconnect(): void;
}

// Order Execution Interface (implemented by Flattrade Adapter)
interface IOrderExecutionProvider {
  placeOrder(order: OrderRequest): Promise<OrderResponse>;
  modifyOrder(orderId: string, changes: OrderModification): Promise<void>;
  cancelOrder(orderId: string): Promise<void>;
  getOrderBook(): Promise<Order[]>;
  getTradeBook(): Promise<Trade[]>;
  getPositions(): Promise<Position[]>;
  getHoldings(): Promise<Holding[]>;
  getLimits(): Promise<AccountLimits>;
  placeGTT(params: GTTRequest): Promise<GTTResponse>;
}
```

#### Database Layer

TimescaleDB serves as the single source of truth for all persistent data. Drizzle ORM handles schema definition, migrations, and query building. Raw SQL is used for TimescaleDB-specific operations (hypertable creation, compression policies, continuous aggregate definitions).

---

## 3. Communication Patterns

### 3.1 Frontend <-> Backend REST

**Direction:** Bidirectional (request/response)
**Transport:** HTTP/1.1 over localhost
**Format:** JSON request/response bodies

Used for all CRUD operations that do not require real-time updates:

| Category | Methods | Examples |
|---|---|---|
| Strategies | GET, POST, PUT, DELETE | List strategies, create strategy, update code, delete strategy |
| Backtests | POST, GET | Trigger backtest run, get results, list past backtests |
| Orders | POST, PUT, DELETE, GET | Place order, modify order, cancel order, get order book |
| Market Data | GET | Historical candles, quotes, instrument search |
| Settings | GET, PUT | Get/update broker credentials, risk parameters |
| Health | GET | System status, broker connectivity check |

**Request/Response contract:**

```typescript
// Success response
{
  "success": true,
  "data": { ... },
  "meta": { "timestamp": "2026-01-15T09:30:00+05:30" }
}

// Error response
{
  "success": false,
  "error": {
    "code": "BROKER_AUTH_EXPIRED",
    "message": "Zerodha enctoken has expired. Please re-authenticate.",
    "details": { "broker": "zerodha", "lastValidAt": "..." }
  }
}
```

### 3.2 Frontend <-> Backend WebSocket

**Direction:** Primarily server-to-client push, with client-to-server subscription control
**Transport:** WebSocket (`ws://localhost:3000/ws`)
**Format:** JSON messages with `type` field for routing

**Message types (server -> client):**

```typescript
{ type: "tick",           data: { token: 256265, ltp: 22450.50, ... } }
{ type: "order:update",   data: { orderId: "...", status: "COMPLETE", ... } }
{ type: "signal",         data: { strategyId: "...", action: "BUY", ... } }
{ type: "pnl:update",     data: { strategyId: "...", realizedPnl: 1250, ... } }
{ type: "claude:token",   data: { sessionId: "...", token: "The strategy..." } }
{ type: "backtest:progress", data: { id: "...", percent: 45 } }
{ type: "alert",          data: { level: "warning", message: "..." } }
```

**Message types (client -> server):**

```typescript
{ type: "subscribe:ticks",   data: { tokens: [256265, 260105], mode: "full" } }
{ type: "unsubscribe:ticks", data: { tokens: [260105] } }
{ type: "subscribe:strategy", data: { strategyId: "..." } }
```

### 3.3 Backend -> Zerodha REST

**Direction:** Backend to Zerodha servers (outbound only)
**Transport:** HTTPS
**Auth:** `Authorization: enctoken <token>` header

- All Zerodha API calls are made from the backend -- never from the frontend
- Rate limited to 3 requests/second (enforced by a request queue in the Zerodha adapter)
- Responses are parsed, normalized to internal types, and cached where appropriate (instrument master cached for 24 hours)

### 3.4 Backend -> Zerodha WebSocket

**Direction:** Backend to Zerodha WebSocket server (persistent connection)
**Transport:** WebSocket (`wss://ws.zerodha.com`)
**Auth:** Connection URL includes `api_key` and `enctoken` as query parameters

- Binary protocol -- frames are packed binary data, not JSON
- Each tick packet contains: instrument token (4 bytes), LTP (4 bytes), and additional fields depending on mode
- Backend parses binary frames into structured `Tick` objects
- Parsed ticks are published to the internal event bus
- Event bus relays ticks to: (a) connected frontend WebSocket clients, (b) trading engine for strategy evaluation, (c) database for tick storage (if enabled)

### 3.5 Backend -> Flattrade REST

**Direction:** Backend to Flattrade PiConnect servers (outbound only)
**Transport:** HTTPS
**Auth:** `jKey` session token included in every `jData` JSON payload

- All requests use POST method with JSON body format: `jData=<JSON>&jKey=<token>`
- Order responses include `norenordno` (order number) used for subsequent modifications/cancellations
- Order status polling is done via periodic OrderBook requests (Flattrade does not provide WebSocket order updates)

### 3.6 Backend -> Claude CLI

**Direction:** Backend spawns Claude CLI as a child process
**Transport:** stdin/stdout pipes via `Bun.spawn()`
**Format:** Text input, streaming text output

```typescript
const proc = Bun.spawn(['claude', '--print', '--system-prompt', systemPrompt], {
  stdin: 'pipe',
  stdout: 'pipe',
  stderr: 'pipe',
});

// Write user prompt to stdin
proc.stdin.write(userPrompt);
proc.stdin.end();

// Stream stdout tokens to frontend via WebSocket
const reader = proc.stdout.getReader();
while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  const text = new TextDecoder().decode(value);
  ws.send(JSON.stringify({ type: 'claude:token', data: { sessionId, token: text } }));
}
```

### 3.7 Backend -> TimescaleDB

**Direction:** Backend to database (localhost or container)
**Transport:** PostgreSQL wire protocol (TCP port 5432)
**Driver:** `postgres` (postgres.js) via Drizzle ORM

- Connection pool: 10-20 connections (configurable)
- All schema migrations managed by `drizzle-kit`
- Hypertable creation, compression policies, and continuous aggregates managed via raw SQL migrations
- Bulk inserts for historical candle data use `COPY` or batched `INSERT ... ON CONFLICT` for upsert behavior

---

## 4. Port Assignments

| Service | Port | Protocol | Notes |
|---|---|---|---|
| **Frontend dev server** | `5173` | HTTP | Vite dev server, only active during development |
| **Backend API + WebSocket** | `3000` | HTTP + WS | Elysia serves REST API and WebSocket on the same port |
| **TimescaleDB** | `5432` | PostgreSQL | Standard PostgreSQL port, accessible from backend only |

All services run on `localhost`. No external network exposure is required -- this is a single-user local application.

---

## 5. CORS & Proxy Configuration

### The CORS Problem

- **Zerodha APIs** are NOT CORS-enabled. Browser-based `fetch()` calls to `kite.zerodha.com` are blocked by the browser's same-origin policy. All Zerodha API calls must be proxied through the backend.
- **Flattrade APIs** are also proxied through the backend, not for CORS reasons but for security -- broker session tokens (`jKey`) must never be exposed to the frontend JavaScript runtime.

### Development Proxy

In development, the Vite dev server (port 5173) proxies API requests to the backend (port 3000):

```typescript
// vite.config.ts
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:3000',
        ws: true,
      },
    },
  },
});
```

### Production Setup

In production, Elysia serves the built frontend static files directly:

```typescript
// Backend serves frontend build
app.use(staticPlugin({ assets: './frontend/dist', prefix: '/' }));
```

No proxy is needed in production because both the frontend and API are served from the same origin (`http://localhost:3000`).

### Backend CORS Configuration

The Elysia backend enables CORS for the development scenario where frontend and backend are on different ports:

```typescript
app.use(cors({
  origin: 'http://localhost:5173',
  credentials: true,
}));
```

---

## 6. Authentication Architecture

### No User Authentication

Fortune Theorem is a **single-user, locally-hosted application**. There is no user registration, login, or session management. The application is accessed via `http://localhost:3000` (or `http://localhost:5173` in development) and is implicitly trusted.

### Broker Token Management

Broker authentication tokens are the most sensitive data in the system. They grant direct access to trading accounts.

#### Storage

- Tokens are stored in the `auth_tokens` database table
- Stored values are **encrypted at rest** using AES-256-GCM
- Encryption key is derived from an environment variable (`ENCRYPTION_KEY`) that the user sets once during initial setup
- Token table schema:

```sql
CREATE TABLE auth_tokens (
  id            SERIAL PRIMARY KEY,
  broker        VARCHAR(20) NOT NULL,      -- 'zerodha' | 'flattrade'
  token_type    VARCHAR(20) NOT NULL,      -- 'enctoken' | 'jkey'
  token_value   TEXT NOT NULL,             -- encrypted
  iv            TEXT NOT NULL,             -- initialization vector
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  expires_at    TIMESTAMPTZ,
  is_valid      BOOLEAN DEFAULT true
);
```

#### Zerodha enctoken Refresh

```
Daily at 09:00 IST (before market opens at 09:15):
1. Read stored credentials (user_id, password, TOTP secret) from settings
2. POST /api/login with user_id + password -> receive request_id
3. Generate TOTP using stored secret (otplib)
4. POST /api/twofa with request_id + TOTP -> receive enctoken in Set-Cookie
5. Extract enctoken, encrypt, store in auth_tokens table
6. Mark previous enctoken as invalid
```

#### Flattrade jKey Refresh

```
Daily (requires manual user action):
1. Backend generates the PiConnect OAuth URL with API key + redirect URI
2. User clicks "Login to Flattrade" button in Settings -> opens browser to OAuth URL
3. User logs in on Flattrade's website
4. Flattrade redirects to localhost callback URL with requestCode
5. Backend exchanges requestCode for jKey session token
6. jKey is encrypted and stored in auth_tokens table
```

#### Token Validity Checking

Before every automated trading session start (market open at 09:15 IST):

1. Check if Zerodha enctoken is valid: make a lightweight API call (e.g., `/api/quote` for NIFTY)
2. Check if Flattrade jKey is valid: call `/NorenWClientTP/Limits`
3. If either token is invalid:
   - Attempt auto-refresh for Zerodha (using stored TOTP secret)
   - Alert user for Flattrade (requires manual OAuth login)
   - Do NOT start automated trading until both tokens are confirmed valid

---

## 7. Error Handling Strategy

### 7.1 Backend Error Handling

All API endpoints return structured error responses:

```typescript
interface ApiError {
  code: string;        // Machine-readable error code
  message: string;     // Human-readable description
  details?: object;    // Additional context (broker, endpoint, params)
  timestamp: string;   // ISO 8601 timestamp
}
```

**Error code categories:**

| Prefix | Category | Examples |
|---|---|---|
| `AUTH_*` | Authentication errors | `AUTH_TOKEN_EXPIRED`, `AUTH_TOTP_FAILED` |
| `BROKER_*` | Broker API errors | `BROKER_RATE_LIMITED`, `BROKER_ORDER_REJECTED` |
| `STRATEGY_*` | Strategy errors | `STRATEGY_COMPILE_ERROR`, `STRATEGY_RUNTIME_ERROR` |
| `RISK_*` | Risk management | `RISK_MAX_LOSS_EXCEEDED`, `RISK_POSITION_LIMIT` |
| `DATA_*` | Data errors | `DATA_GAP_DETECTED`, `DATA_DOWNLOAD_FAILED` |
| `DB_*` | Database errors | `DB_CONNECTION_LOST`, `DB_MIGRATION_FAILED` |
| `SYSTEM_*` | System errors | `SYSTEM_CLAUDE_UNAVAILABLE`, `SYSTEM_MEMORY_HIGH` |

### 7.2 Frontend Error Handling

- **Global Error Boundary**: Wraps the entire React app. Catches unhandled exceptions, displays a recovery UI, and logs the error.
- **Toast Notifications**: API errors trigger toast notifications (using sonner or react-hot-toast) with the error message. Toasts are color-coded: red for errors, yellow for warnings, blue for info.
- **Inline Validation**: Form inputs (order quantity, price, strategy parameters) are validated inline before submission with clear error messages.
- **Loading & Error States**: Every data-fetching component handles three states: loading (skeleton), success (data), and error (retry button + message).

### 7.3 Broker API Failure Handling

```
On broker API call failure:
1. Identify error type:
   - Network error (timeout, connection refused) -> retry
   - Auth error (401/403, token expired) -> refresh token, then retry
   - Rate limit (429) -> wait, then retry
   - Business error (order rejected, insufficient margin) -> do NOT retry, alert user

2. Retry logic (for retryable errors):
   - Attempt 1: immediate
   - Attempt 2: wait 1 second
   - Attempt 3: wait 3 seconds
   - After 3 failures: mark broker as unhealthy, alert user, stop affected strategies

3. Recovery:
   - Background health check every 30 seconds when broker is marked unhealthy
   - Auto-recover when health check succeeds
   - Notify user of recovery
```

### 7.4 WebSocket Disconnection Handling

**Zerodha WebSocket (backend -> Zerodha):**
- Auto-reconnect with exponential backoff: 1s, 2s, 4s, 8s, 16s (max 30s)
- During disconnection: mark live data as stale in the UI
- On reconnection: re-subscribe to all previously subscribed instruments
- If disconnected for > 2 minutes: fall back to REST polling for quotes (slower but functional)

**Frontend WebSocket (frontend -> backend):**
- Auto-reconnect with exponential backoff: 500ms, 1s, 2s, 4s (max 10s)
- During disconnection: show "Reconnecting..." banner in the UI
- On reconnection: re-subscribe to all ticks and strategy updates
- Buffering: backend buffers events for up to 30 seconds; on frontend reconnection, a "catch-up" batch is sent

### 7.5 Database Connection Handling

- **Health check endpoint**: `GET /api/v1/health/db` -- runs a simple `SELECT 1` query
- **Connection pool**: postgres.js manages a pool of 10-20 connections with automatic cleanup of idle connections
- **Connection loss**: Drizzle/postgres.js automatically reconnects on next query attempt
- **Startup check**: backend waits for database connectivity before accepting HTTP requests (with 30-second timeout)

---

## 8. Development vs Production

| Aspect | Development | Production |
|---|---|---|
| **Frontend** | Vite dev server on port 5173 with HMR | Static build served by Elysia from `./frontend/dist` |
| **Backend** | `bun --watch src/index.ts` (auto-restart on changes) | `bun src/index.ts` (stable process) |
| **API URL** | Proxied: `http://localhost:5173/api/*` -> `http://localhost:3000/api/*` | Same origin: `http://localhost:3000/api/*` |
| **WebSocket URL** | Proxied: `ws://localhost:5173/ws` -> `ws://localhost:3000/ws` | Same origin: `ws://localhost:3000/ws` |
| **Database** | Local TimescaleDB (Docker or native) | Same local TimescaleDB instance |
| **Source maps** | Enabled | Disabled |
| **Error detail** | Full stack traces in API responses | Error codes and messages only (no stack traces) |
| **CORS** | Enabled (port 5173 -> port 3000) | Not needed (same origin) |
| **Logging** | Verbose (debug level) | Standard (info level + errors) |

**Environment variables** (`.env` file loaded by Bun automatically):

```bash
# Database
DATABASE_URL=postgresql://fortune:password@localhost:5432/fortune_theorem

# Encryption
ENCRYPTION_KEY=<user-generated-32-byte-hex-key>

# Zerodha Credentials (for automated login)
ZERODHA_USER_ID=XX0000
ZERODHA_PASSWORD=<encrypted-or-env-only>
ZERODHA_TOTP_SECRET=<base32-totp-secret>

# Flattrade Credentials
FLATTRADE_API_KEY=<api-key>
FLATTRADE_API_SECRET=<api-secret>
FLATTRADE_REDIRECT_URI=http://localhost:3000/api/v1/auth/flattrade/callback

# Application
NODE_ENV=development
PORT=3000
LOG_LEVEL=debug
```

---

> **Next document:** [03-project-structure.md](03-project-structure.md) -- Monorepo layout, naming conventions, file organization
