# 03 - Project Structure

## Overview

Fortune Theorem is organized as a **Bun monorepo** with three primary packages: `client` (React frontend), `server` (Bun + Elysia backend), and `shared` (common types and constants). This structure enforces a clean separation of concerns while allowing type-safe code sharing between frontend and backend.

---

## Monorepo Layout

```
fortune-theorem/
├── client/                          # React frontend (Vite)
│   ├── public/                      # Static assets
│   ├── src/
│   │   ├── components/              # Reusable UI components
│   │   │   ├── ui/                  # shadcn/ui base components (Button, Dialog, etc.)
│   │   │   ├── charts/              # Chart components
│   │   │   │   ├── CandlestickChart.tsx    # TradingView Lightweight Charts wrapper
│   │   │   │   ├── EquityCurve.tsx         # Recharts line chart for equity
│   │   │   │   ├── PnLCalendar.tsx         # Calendar heatmap
│   │   │   │   ├── DrawdownChart.tsx       # Drawdown visualization
│   │   │   │   └── OIChart.tsx             # OI bar charts
│   │   │   ├── trading/             # Trading-specific components
│   │   │   │   ├── OrderForm.tsx           # Buy/Sell order entry
│   │   │   │   ├── PositionTable.tsx       # Open positions
│   │   │   │   ├── OrderBook.tsx           # Pending/filled orders
│   │   │   │   ├── TradeLog.tsx            # Executed trades list
│   │   │   │   └── OptionChain.tsx         # F&O option chain display
│   │   │   └── layout/              # Layout components
│   │   │       ├── AppShell.tsx            # Main app layout (sidebar + content)
│   │   │       ├── Sidebar.tsx             # Navigation sidebar
│   │   │       ├── Header.tsx              # Top bar with broker status
│   │   │       └── StatusBar.tsx           # Bottom status bar
│   │   ├── pages/                   # Page components (one per route)
│   │   │   ├── Dashboard/
│   │   │   │   └── index.tsx
│   │   │   ├── StrategyBuilder/
│   │   │   │   ├── index.tsx
│   │   │   │   ├── VisualBuilder.tsx
│   │   │   │   ├── CodeEditor.tsx
│   │   │   │   └── AIGenerator.tsx
│   │   │   ├── Backtest/
│   │   │   │   ├── index.tsx
│   │   │   │   └── Results.tsx
│   │   │   ├── PaperTrading/
│   │   │   │   └── index.tsx
│   │   │   ├── LiveTrading/
│   │   │   │   └── index.tsx
│   │   │   ├── TradeMonitor/
│   │   │   │   └── index.tsx
│   │   │   ├── Analytics/
│   │   │   │   └── index.tsx
│   │   │   ├── MarketData/
│   │   │   │   └── index.tsx
│   │   │   ├── AIAssistant/
│   │   │   │   └── index.tsx
│   │   │   ├── TradingTerminal/
│   │   │   │   └── index.tsx
│   │   │   ├── OIAnalysis/
│   │   │   │   └── index.tsx
│   │   │   ├── MarketStatus/
│   │   │   │   └── index.tsx
│   │   │   └── Settings/
│   │   │       └── index.tsx
│   │   ├── hooks/                   # Custom React hooks
│   │   │   ├── useWebSocket.ts            # WebSocket connection + subscription
│   │   │   ├── useLiveTick.ts             # Subscribe to live instrument ticks
│   │   │   ├── useStrategy.ts             # Strategy CRUD operations
│   │   │   ├── useBacktest.ts             # Backtest execution + results
│   │   │   ├── useBrokerStatus.ts         # Broker connection status
│   │   │   └── useNotification.ts         # Toast + sound notifications
│   │   ├── stores/                  # Zustand stores
│   │   │   ├── marketStore.ts             # Live market data, ticks
│   │   │   ├── tradingStore.ts            # Positions, orders, P&L
│   │   │   ├── strategyStore.ts           # Strategy list, active strategy
│   │   │   ├── settingsStore.ts           # App settings, preferences
│   │   │   └── uiStore.ts                 # UI state (sidebar, modals, theme)
│   │   ├── services/                # API clients
│   │   │   ├── api.ts                     # REST API client (fetch wrapper)
│   │   │   └── ws.ts                      # WebSocket client
│   │   ├── lib/                     # Utilities
│   │   │   ├── utils.ts                   # General utilities (cn, formatters)
│   │   │   ├── format.ts                  # Indian number formatting (lakhs, crores)
│   │   │   ├── marketHours.ts             # IST market hours utilities
│   │   │   └── indicators.ts              # Client-side indicator calculations (for charts)
│   │   ├── types/                   # TypeScript types
│   │   │   └── index.ts                   # Shared frontend types
│   │   ├── App.tsx                  # Root component with router
│   │   ├── main.tsx                 # Entry point
│   │   └── index.css                # Global styles + Tailwind directives
│   ├── index.html
│   ├── vite.config.ts
│   ├── tailwind.config.ts
│   ├── tsconfig.json
│   ├── postcss.config.js
│   └── components.json             # shadcn/ui config
├── server/                          # Bun + Elysia backend
│   ├── src/
│   │   ├── index.ts                 # Server entry point
│   │   ├── routes/                  # API route handlers
│   │   │   ├── strategies.ts
│   │   │   ├── backtests.ts
│   │   │   ├── trading.ts
│   │   │   ├── market-data.ts
│   │   │   ├── zerodha.ts
│   │   │   ├── flattrade.ts
│   │   │   ├── claude.ts
│   │   │   ├── settings.ts
│   │   │   ├── historical.ts
│   │   │   └── health.ts
│   │   ├── services/                # Business logic
│   │   │   ├── auth/
│   │   │   │   ├── zerodha-auth.ts
│   │   │   │   └── flattrade-auth.ts
│   │   │   ├── data-fetcher/
│   │   │   │   ├── historical-fetcher.ts
│   │   │   │   └── instrument-fetcher.ts
│   │   │   └── notifications/
│   │   │       └── notification-service.ts
│   │   ├── engine/                  # Core trading engine
│   │   │   ├── backtest.ts
│   │   │   ├── executor.ts
│   │   │   ├── paper-executor.ts
│   │   │   ├── live-executor.ts
│   │   │   ├── indicators.ts
│   │   │   ├── risk.ts
│   │   │   ├── scheduler.ts
│   │   │   └── broker/
│   │   │       ├── types.ts                # Broker abstraction interfaces
│   │   │       ├── flattrade-adapter.ts
│   │   │       └── zerodha-adapter.ts
│   │   ├── claude/
│   │   │   ├── subprocess.ts               # Claude CLI invocation
│   │   │   └── prompts.ts                  # System prompts for different use cases
│   │   ├── ws/
│   │   │   ├── server.ts                   # Elysia WebSocket handlers
│   │   │   ├── zerodha-ws.ts               # Zerodha WebSocket client
│   │   │   └── subscription-manager.ts     # Track instrument subscriptions
│   │   ├── db/
│   │   │   ├── connection.ts               # Database connection
│   │   │   ├── schema.ts                   # Drizzle schema definitions
│   │   │   └── queries/                    # Reusable query functions
│   │   │       ├── candles.ts
│   │   │       ├── strategies.ts
│   │   │       ├── trades.ts
│   │   │       └── instruments.ts
│   │   └── utils/
│   │       ├── crypto.ts                   # Token encryption/decryption
│   │       ├── market-hours.ts             # IST market hours, holidays
│   │       └── fees.ts                     # Indian market fee calculator
│   ├── tsconfig.json
│   └── package.json
├── shared/                          # Shared between frontend and backend
│   ├── types/
│   │   ├── market.ts                # Candle, Tick, Instrument, Quote types
│   │   ├── trading.ts               # Order, Trade, Position types
│   │   ├── strategy.ts              # Strategy, StrategyVersion types
│   │   ├── broker.ts                # Broker connection, auth types
│   │   └── events.ts                # WebSocket event message types
│   └── constants/
│       ├── exchanges.ts             # NSE, NFO, BSE, MCX exchange codes
│       ├── market-hours.ts          # Trading hours, holidays
│       └── fees.ts                  # STT, brokerage, GST rates
├── db/
│   ├── migrations/                  # SQL migration files (timestamped)
│   └── seeds/                       # Seed data (instrument master, default settings)
├── .env.example                     # Environment variable template
├── .gitignore
├── .npmrc                           # registry=https://registry.npmjs.org/
├── package.json                     # Root package.json (workspace config)
├── tsconfig.base.json               # Shared TypeScript config
├── docker-compose.yml               # TimescaleDB container
└── PRODUCT_REQUIREMENTS/            # This documentation folder
```

---

## Package Descriptions

### `client/` -- React Frontend

The frontend is a single-page application built with **React 18**, **Vite**, **TypeScript**, **Tailwind CSS**, and **shadcn/ui**. It communicates with the backend over REST for CRUD operations and WebSocket for real-time market data and trade updates.

| Directory | Purpose |
|---|---|
| `components/ui/` | Base shadcn/ui components (Button, Dialog, Input, Table, etc.). These are generated via `npx shadcn-ui@latest add` and rarely modified directly. |
| `components/charts/` | Chart wrappers. `CandlestickChart` wraps TradingView Lightweight Charts for OHLC data. `EquityCurve`, `DrawdownChart`, and `PnLCalendar` use Recharts for analytics. `OIChart` renders open interest bar charts. |
| `components/trading/` | Domain-specific components tightly coupled to trading workflows. `OrderForm` handles buy/sell entry with market/limit toggles. `PositionTable` shows open positions with live P&L. `OrderBook` lists pending and filled orders. `OptionChain` renders the F&O option chain grid. |
| `components/layout/` | Structural components. `AppShell` composes the sidebar, header, content area, and status bar into the main layout. |
| `pages/` | One directory per route. Each `index.tsx` is the page entry point. Sub-files within a page directory are page-specific components (not reusable). |
| `hooks/` | Custom React hooks that encapsulate data fetching, subscriptions, and side effects. Hooks consume Zustand stores and API services internally. |
| `stores/` | Zustand stores for global client state. Each store is a single file with its own slice of state. Stores are accessed directly via `useStore(selector)` in components. |
| `services/` | API communication layer. `api.ts` is a typed fetch wrapper for all REST calls. `ws.ts` manages the WebSocket connection lifecycle, reconnection, and message routing. |
| `lib/` | Pure utility functions with no React dependencies. `format.ts` handles Indian currency formatting (converting to lakhs and crores). `marketHours.ts` determines whether the market is open based on IST. |
| `types/` | Frontend-only TypeScript types. Shared types live in the `shared/` package. |

### `server/` -- Bun + Elysia Backend

The backend runs on **Bun** with the **Elysia** framework. It exposes REST APIs, manages WebSocket connections, runs the trading engine, and interfaces with broker APIs and the Claude CLI.

| Directory | Purpose |
|---|---|
| `routes/` | Elysia route handlers grouped by domain. Each file exports a plugin that mounts routes under a prefix (e.g., `strategies.ts` mounts under `/api/strategies`). |
| `services/auth/` | Broker authentication logic. `zerodha-auth.ts` handles the automated login flow (credentials + TOTP). `flattrade-auth.ts` handles the OAuth redirect flow. |
| `services/data-fetcher/` | Background data services. `historical-fetcher.ts` downloads and stores OHLC candle data. `instrument-fetcher.ts` refreshes the instrument master list daily. |
| `services/notifications/` | `notification-service.ts` manages desktop notifications, sound triggers, and alert persistence. |
| `engine/` | The core trading engine. `backtest.ts` runs historical simulations. `executor.ts` is the base class. `paper-executor.ts` simulates order fills using live data. `live-executor.ts` routes orders to the real broker. `risk.ts` enforces position limits and daily loss caps. `scheduler.ts` manages strategy start/stop based on market hours. |
| `engine/broker/` | Broker adapter layer. `types.ts` defines the `BrokerAdapter` interface. `flattrade-adapter.ts` and `zerodha-adapter.ts` implement it for their respective APIs. All broker-specific logic is contained here. |
| `claude/` | Claude AI integration. `subprocess.ts` spawns the Claude CLI as a child process with appropriate flags. `prompts.ts` contains system prompts for strategy generation, trade analysis, and natural language interaction. |
| `ws/` | WebSocket infrastructure. `server.ts` sets up Elysia WebSocket routes and handles client subscriptions. `zerodha-ws.ts` connects to the Zerodha Kite WebSocket for live ticks. `subscription-manager.ts` tracks which instruments each client is subscribed to and fans out tick data efficiently. |
| `db/` | Database layer using Drizzle ORM. `connection.ts` initializes the PostgreSQL connection. `schema.ts` defines all tables (strategies, trades, candles, instruments, settings). `queries/` contains reusable parameterized query functions. |
| `utils/` | Server-side utilities. `crypto.ts` handles AES encryption for stored broker tokens. `market-hours.ts` provides IST-aware market session checks and holiday calendars. `fees.ts` calculates STT, brokerage, stamp duty, exchange charges, and GST for realistic P&L. |

### `shared/` -- Common Types and Constants

The shared package contains TypeScript types and constants used by both the client and server. It has no runtime dependencies and is purely declarative.

| Directory | Purpose |
|---|---|
| `types/market.ts` | `Candle`, `Tick`, `Instrument`, `Quote`, `OHLCV` types for market data. |
| `types/trading.ts` | `Order`, `Trade`, `Position`, `Fill` types for trading operations. |
| `types/strategy.ts` | `Strategy`, `StrategyVersion`, `StrategyConfig`, `BacktestResult` types. |
| `types/broker.ts` | `BrokerConnection`, `BrokerAuth`, `BrokerStatus` types for broker management. |
| `types/events.ts` | WebSocket event message types. Defines the shape of every message that flows over the WebSocket (tick updates, order updates, strategy status changes, error notifications). |
| `constants/exchanges.ts` | Exchange segment codes (`NSE`, `NFO`, `BSE`, `MCX`) and related mappings. |
| `constants/market-hours.ts` | Market open/close times in IST, pre-market session times, and the NSE holiday calendar. |
| `constants/fees.ts` | STT rates, exchange transaction charges, SEBI turnover fees, stamp duty rates, GST percentage, and brokerage structures for Zerodha and Flattrade. |

### `db/` -- Database Migrations and Seeds

| Directory | Purpose |
|---|---|
| `migrations/` | Timestamped SQL migration files generated by Drizzle Kit. Each migration is an atomic schema change. Migrations run in order during deployment via `bun run db:migrate`. |
| `seeds/` | Initial data for development and fresh installs. Includes the instrument master list, default application settings, and sample strategies for testing. |

---

## Naming Conventions

Consistent naming across the entire codebase reduces cognitive load and makes files predictable to locate.

### Files

| Context | Convention | Example |
|---|---|---|
| All source files | kebab-case | `market-hours.ts`, `order-form.tsx` |
| React components | PascalCase export, kebab-case filename | `OrderForm.tsx` exports `OrderForm` |
| Hooks | camelCase with `use` prefix | `useLiveTick.ts` |
| Stores | camelCase with `Store` suffix | `marketStore.ts` |
| Database migrations | Timestamped prefix | `20260101_000000_create_candles.sql` |

### Code

| Context | Convention | Example |
|---|---|---|
| Variables and functions | camelCase | `getMarketHours()`, `currentPrice` |
| React components | PascalCase | `OrderForm`, `CandlestickChart` |
| Types and interfaces | PascalCase, no `I` prefix | `Strategy`, `BrokerConnection` |
| Enums | PascalCase name, PascalCase members | `OrderType.Market`, `OrderType.Limit` |
| Constants | UPPER_SNAKE_CASE | `MAX_DAILY_LOSS`, `DEFAULT_SLIPPAGE` |
| Database columns | snake_case | `instrument_token`, `created_at` |
| API routes | kebab-case | `/api/market-data`, `/api/paper-trading` |
| Environment variables | UPPER_SNAKE_CASE | `DATABASE_URL`, `ZERODHA_USER_ID` |

### Import Ordering

Imports within each file should follow this order, separated by blank lines:

1. External dependencies (`react`, `zustand`, `elysia`, etc.)
2. Shared package imports (`@shared/types`, `@shared/constants`)
3. Internal absolute imports (`@/components`, `@/hooks`, `@/stores`)
4. Relative imports (`./VisualBuilder`, `../utils`)
5. Type-only imports (`import type { ... }`)
6. CSS/style imports

---

## Environment Variables

All environment variables are defined in `.env` at the project root. A `.env.example` file is committed to the repository as a template.

```bash
# ==============================================================================
# Database
# ==============================================================================
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/fortune_theorem

# ==============================================================================
# Zerodha (unofficial automated login)
# ==============================================================================
ZERODHA_USER_ID=
ZERODHA_PASSWORD=
ZERODHA_TOTP_SECRET=

# ==============================================================================
# Flattrade (official API)
# ==============================================================================
FLATTRADE_CLIENT_ID=
FLATTRADE_API_KEY=
FLATTRADE_API_SECRET=
FLATTRADE_REDIRECT_URL=http://localhost:3000/api/flattrade/callback

# ==============================================================================
# Claude AI
# ==============================================================================
CLAUDE_CLI_PATH=/usr/local/bin/claude

# ==============================================================================
# Server
# ==============================================================================
PORT=3000
NODE_ENV=development
```

### Variable Notes

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string pointing to TimescaleDB. |
| `ZERODHA_USER_ID` | No | Zerodha login user ID. Only required if using Zerodha as the broker. |
| `ZERODHA_PASSWORD` | No | Zerodha login password. Stored locally only, never transmitted to third parties. |
| `ZERODHA_TOTP_SECRET` | No | Base32 TOTP secret from Zerodha authenticator setup. Used to generate TOTP codes programmatically for automated login. |
| `FLATTRADE_CLIENT_ID` | No | Flattrade client ID. Only required if using Flattrade as the broker. |
| `FLATTRADE_API_KEY` | No | Flattrade API key from the developer portal. |
| `FLATTRADE_API_SECRET` | No | Flattrade API secret. Used to generate request tokens. |
| `FLATTRADE_REDIRECT_URL` | No | OAuth callback URL. Must match the URL registered in the Flattrade developer portal. |
| `CLAUDE_CLI_PATH` | Yes | Absolute path to the Claude CLI binary. Used by the subprocess manager to invoke Claude for AI features. |
| `PORT` | No | Server port. Defaults to `3000`. |
| `NODE_ENV` | No | Environment mode. `development` enables hot reload and verbose logging. `production` enables optimizations. |

### Security

- The `.env` file is listed in `.gitignore` and must never be committed.
- Broker credentials are stored only in `.env` on the local machine.
- Stored broker session tokens are encrypted at rest using AES-256 via `server/src/utils/crypto.ts`.
- No credentials are ever sent to the frontend. The server proxies all broker API calls.

---

## Package Management

### Workspace Configuration

The project uses **Bun workspaces** for monorepo management. The root `package.json` defines the workspace packages:

```json
{
  "name": "fortune-theorem",
  "private": true,
  "workspaces": [
    "client",
    "server",
    "shared"
  ]
}
```

### npm Registry

An `.npmrc` file is present at the project root to explicitly set the package registry:

```
registry=https://registry.npmjs.org/
```

### Dependency Boundaries

| Package | Can import from | Cannot import from |
|---|---|---|
| `client` | `shared` | `server` |
| `server` | `shared` | `client` |
| `shared` | (none) | `client`, `server` |

The `shared` package has zero dependencies. It contains only TypeScript types and plain constant values. This ensures it can be consumed by both the client and server without introducing unwanted dependencies.

### Path Aliases

Each package defines path aliases for clean imports:

- **client**: `@/` maps to `client/src/`, `@shared/` maps to `shared/`
- **server**: `@/` maps to `server/src/`, `@shared/` maps to `shared/`

These aliases are configured in the respective `tsconfig.json` files and in `vite.config.ts` for the client.

---

## Scripts

### Root Scripts

The root `package.json` provides convenience scripts that delegate to individual packages:

```json
{
  "scripts": {
    "dev": "bun run --filter '*' dev",
    "dev:client": "bun run --filter client dev",
    "dev:server": "bun run --filter server dev",
    "build": "bun run --filter client build",
    "db:migrate": "bun run --filter server db:migrate",
    "db:seed": "bun run --filter server db:seed",
    "test": "bun test"
  }
}
```

### Script Descriptions

| Script | Description |
|---|---|
| `bun run dev` | Starts both the Vite dev server (client) and the Elysia server (server) concurrently. |
| `bun run dev:client` | Starts only the Vite dev server for frontend development. |
| `bun run dev:server` | Starts only the Elysia backend server with hot reload. |
| `bun run build` | Produces a production build of the client via Vite. Output goes to `client/dist/`. |
| `bun run db:migrate` | Runs all pending database migrations against the `DATABASE_URL` database. |
| `bun run db:seed` | Seeds the database with initial data (instruments, default settings). |
| `bun run test` | Runs the full test suite using Bun's built-in test runner. |

### Development Workflow

1. **First-time setup**:
   ```bash
   # Start TimescaleDB
   docker compose up -d

   # Install dependencies
   bun install

   # Copy environment template
   cp .env.example .env
   # Edit .env with your broker credentials

   # Run database migrations
   bun run db:migrate

   # Seed initial data
   bun run db:seed
   ```

2. **Daily development**:
   ```bash
   # Start everything
   bun run dev

   # Or start individually
   bun run dev:client   # Frontend at http://localhost:5173
   bun run dev:server   # Backend at http://localhost:3000
   ```

---

## Docker Configuration

### docker-compose.yml

The project uses Docker Compose to run **TimescaleDB** (PostgreSQL with time-series extensions) as the only external service. The application itself runs natively on the developer's machine.

```yaml
version: "3.8"

services:
  timescaledb:
    image: timescale/timescaledb:latest-pg16
    container_name: fortune-theorem-db
    restart: unless-stopped
    ports:
      - "5432:5432"
    environment:
      POSTGRES_DB: fortune_theorem
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    volumes:
      - timescaledb_data:/var/lib/postgresql/data

volumes:
  timescaledb_data:
    driver: local
```

### Configuration Details

| Setting | Value | Rationale |
|---|---|---|
| Image | `timescale/timescaledb:latest-pg16` | TimescaleDB on PostgreSQL 16 for hypertable support on candle data. |
| Container name | `fortune-theorem-db` | Predictable name for logs and debugging. |
| Restart policy | `unless-stopped` | Auto-restarts after system reboot but respects manual stops. |
| Port mapping | `5432:5432` | Standard PostgreSQL port. Accessible from the host machine. |
| Database name | `fortune_theorem` | Matches the `DATABASE_URL` in `.env`. |
| Volume | `timescaledb_data` | Named volume ensures data persists across container restarts and removals. |

### Database Management

```bash
# Start the database
docker compose up -d

# Stop the database
docker compose down

# Stop and delete all data
docker compose down -v

# View database logs
docker compose logs -f timescaledb

# Connect via psql
docker compose exec timescaledb psql -U postgres -d fortune_theorem
```

---

## TypeScript Configuration

### Base Configuration (tsconfig.base.json)

The root `tsconfig.base.json` defines shared compiler options inherited by all packages:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
  }
}
```

### Per-Package Overrides

- **client/tsconfig.json**: Extends the base config, adds `"jsx": "react-jsx"`, configures path aliases for `@/` and `@shared/`, and includes Vite client types.
- **server/tsconfig.json**: Extends the base config, adds Bun types, configures path aliases for `@/` and `@shared/`.
- **shared/**: No separate `tsconfig.json`. Compiled as part of whichever package imports it.

---

## Directory Conventions

### Page Directory Pattern

Each page in `client/src/pages/` follows a consistent pattern:

```
pages/
└── StrategyBuilder/
    ├── index.tsx           # Page entry point, handles layout and routing
    ├── VisualBuilder.tsx   # Page-specific component (not reusable)
    ├── CodeEditor.tsx      # Page-specific component (not reusable)
    └── AIGenerator.tsx     # Page-specific component (not reusable)
```

- `index.tsx` is always the entry point for the page.
- Sub-components within a page directory are specific to that page. If a component is needed by multiple pages, it should be promoted to `components/`.

### Route File Pattern

Each route file in `server/src/routes/` exports an Elysia plugin:

```typescript
// server/src/routes/strategies.ts
import { Elysia } from "elysia";

export const strategiesRoutes = new Elysia({ prefix: "/api/strategies" })
  .get("/", listStrategies)
  .get("/:id", getStrategy)
  .post("/", createStrategy)
  .put("/:id", updateStrategy)
  .delete("/:id", deleteStrategy);
```

All route files are composed together in `server/src/index.ts`.

### Query Function Pattern

Database queries in `server/src/db/queries/` are pure functions that accept a database client and return typed results:

```typescript
// server/src/db/queries/candles.ts
export async function getCandles(
  db: Database,
  instrumentToken: number,
  from: Date,
  to: Date,
  interval: string
): Promise<Candle[]> {
  // ...
}
```

This pattern keeps queries testable and reusable across routes and engine code.
