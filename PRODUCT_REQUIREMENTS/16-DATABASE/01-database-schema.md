# 01 - Database Schema

> Fortune Theorem Trading Platform -- Complete Database Schema Reference
> Database Engine: TimescaleDB (PostgreSQL 16 + TimescaleDB 2.x extension)
> ORM: Drizzle ORM with drizzle-kit for migrations
> Single-user, local-first architecture -- no multi-tenancy

---

## 1. Purpose and Overview

### 1.1 Why TimescaleDB

TimescaleDB is PostgreSQL extended with first-class time-series capabilities. Fortune Theorem chooses TimescaleDB for the following reasons:

- **Time-series optimization** -- Candle data (OHLCV) and portfolio snapshots are inherently time-series. TimescaleDB hypertables partition data by time automatically, providing orders-of-magnitude faster range queries compared to vanilla PostgreSQL.
- **Transparent compression** -- Older candle chunks compress at 10-20x ratios without application changes. Queries decompress on the fly.
- **Continuous aggregates** -- Materialized views that auto-refresh, enabling instant 5m/15m/1h/1d rollups from raw 1-minute candles.
- **Full PostgreSQL compatibility** -- All relational features (foreign keys, JSONB, enums, partial indexes, CTEs) work unchanged. Drizzle ORM treats it as standard Postgres.
- **Single database simplicity** -- One `fortune_theorem` database stores everything: relational strategy/order data alongside time-series candle/portfolio data.

### 1.2 Database Name

```
fortune_theorem
```

All tables reside in the `public` schema unless otherwise stated.

### 1.3 ORM Layer -- Drizzle

- Schema definitions live in `src/db/schema/` as TypeScript files (one file per table or logical group).
- Drizzle Kit generates SQL migration files into `db/migrations/`.
- The application calls `migrate()` on startup in development mode for automatic schema evolution.
- Drizzle provides type-safe query building, eliminating raw SQL in application code while allowing raw SQL escape hatches for TimescaleDB-specific DDL (hypertable creation, compression policies).

### 1.4 Conventions

| Convention | Rule |
|---|---|
| Primary keys | `id SERIAL PRIMARY KEY` for relational tables; composite `PRIMARY KEY (timestamp, ...)` for hypertables |
| Timestamps | All `TIMESTAMPTZ` (timezone-aware), stored in UTC |
| Naming | `snake_case` for all table and column names |
| Soft deletes | Not used. Rows are hard-deleted when removed. |
| Audit | The `audit_log` table records significant system events separately |
| Money/Price | `DECIMAL(12,2)` for prices, `DECIMAL(14,2)` for portfolio-level amounts |
| JSONB | Used for semi-structured data (strategy parameters, broker responses, fee breakdowns) |
| created_at | Present on every relational table, defaults to `NOW()` |
| updated_at | Present on mutable relational tables, defaults to `NOW()`, updated by application code or trigger |

---

## 2. Enum Types

All enums are PostgreSQL `CREATE TYPE` enums. Drizzle maps them to TypeScript union types automatically.

### 2.1 exchange_enum

```sql
CREATE TYPE exchange_enum AS ENUM ('NSE', 'NFO', 'BSE', 'MCX', 'CDS');
```

| Value | Description |
|---|---|
| `NSE` | National Stock Exchange -- equity and index cash segment |
| `NFO` | NSE Futures & Options segment |
| `BSE` | Bombay Stock Exchange -- equity cash segment |
| `MCX` | Multi Commodity Exchange -- commodity futures and options |
| `CDS` | Currency Derivatives Segment |

**Usage**: `instruments.exchange`, `trades.exchange`, `orders.exchange`, `positions.exchange`, `watchlist_items.exchange`, `data_fetch_jobs.exchange`, `strategies.exchange`.

### 2.2 segment_enum

```sql
CREATE TYPE segment_enum AS ENUM ('equity', 'futures', 'options');
```

| Value | Description |
|---|---|
| `equity` | Cash equity segment (stocks, ETFs, indices) |
| `futures` | Futures contracts |
| `options` | Call and Put option contracts |

**Usage**: `instruments.segment`.

### 2.3 instrument_type_enum

```sql
CREATE TYPE instrument_type_enum AS ENUM ('EQ', 'FUT', 'CE', 'PE', 'IDX');
```

| Value | Description |
|---|---|
| `EQ` | Equity stock |
| `FUT` | Futures contract |
| `CE` | Call Option (European-style on NSE) |
| `PE` | Put Option (European-style on NSE) |
| `IDX` | Index (not directly tradeable, used for charting/reference) |

**Usage**: `instruments.instrument_type`.

### 2.4 order_side_enum

```sql
CREATE TYPE order_side_enum AS ENUM ('BUY', 'SELL');
```

| Value | Description |
|---|---|
| `BUY` | Buy order (long entry or short cover) |
| `SELL` | Sell order (short entry or long exit) |

**Usage**: `trades.side`, `orders.side`, `positions.side`.

### 2.5 order_type_enum

```sql
CREATE TYPE order_type_enum AS ENUM ('MARKET', 'LIMIT', 'SL-LIMIT', 'SL-MARKET');
```

| Value | Description |
|---|---|
| `MARKET` | Execute immediately at best available price |
| `LIMIT` | Execute at specified price or better |
| `SL-LIMIT` | Stop-loss with limit -- triggers at trigger_price, then places limit order at price |
| `SL-MARKET` | Stop-loss with market -- triggers at trigger_price, then places market order |

**Usage**: `trades.entry_order_type`, `trades.exit_order_type`, `orders.order_type`.

### 2.6 product_type_enum

```sql
CREATE TYPE product_type_enum AS ENUM ('CNC', 'MIS', 'NRML', 'BO', 'CO');
```

| Value | Description |
|---|---|
| `CNC` | Cash and Carry -- delivery-based equity (no leverage, hold overnight) |
| `MIS` | Margin Intraday Square-off -- intraday with leverage, auto-squared off by 3:15 PM |
| `NRML` | Normal -- overnight F&O positions (full margin required) |
| `BO` | Bracket Order -- order with built-in target and stop-loss |
| `CO` | Cover Order -- order with compulsory stop-loss |

**Usage**: `trades.product_type`, `orders.product_type`, `positions.product_type`, `strategies.product_type`.

### 2.7 order_status_enum

```sql
CREATE TYPE order_status_enum AS ENUM (
  'PENDING',
  'OPEN',
  'COMPLETE',
  'CANCELLED',
  'REJECTED',
  'TRIGGER_PENDING',
  'PARTIAL'
);
```

| Value | Description |
|---|---|
| `PENDING` | Order created locally, not yet sent to broker |
| `OPEN` | Order accepted by exchange, sitting in order book |
| `COMPLETE` | Order fully filled |
| `CANCELLED` | Order cancelled by user or system |
| `REJECTED` | Order rejected by broker/exchange (insufficient margin, invalid params) |
| `TRIGGER_PENDING` | SL/SL-M order waiting for trigger price to be hit |
| `PARTIAL` | Order partially filled, remainder still open |

**Usage**: `orders.status`.

### 2.8 trade_mode_enum

```sql
CREATE TYPE trade_mode_enum AS ENUM ('backtest', 'paper', 'live');
```

| Value | Description |
|---|---|
| `backtest` | Trade generated during historical backtest simulation |
| `paper` | Trade generated during paper trading (simulated, real-time) |
| `live` | Trade placed with real money through a connected broker |

**Usage**: `trades.mode`, `orders.mode`, `positions.mode`, `portfolio_snapshots.mode`, `strategies.current_mode`.

### 2.9 strategy_type_enum

```sql
CREATE TYPE strategy_type_enum AS ENUM ('visual', 'code', 'ai');
```

| Value | Description |
|---|---|
| `visual` | Strategy built with the drag-and-drop visual node builder |
| `code` | Strategy written directly in TypeScript/JavaScript code |
| `ai` | Strategy generated or assisted by the AI assistant (Claude) |

**Usage**: `strategies.type`.

### 2.10 strategy_status_enum

```sql
CREATE TYPE strategy_status_enum AS ENUM ('draft', 'ready', 'running', 'stopped', 'error');
```

| Value | Description |
|---|---|
| `draft` | Strategy is being edited, not yet validated |
| `ready` | Strategy has been validated and is ready to be deployed |
| `running` | Strategy is actively executing (in paper or live mode) |
| `stopped` | Strategy was running but has been manually or automatically stopped |
| `error` | Strategy encountered a runtime error and was halted |

**Usage**: `strategies.status`.

### 2.11 broker_enum

```sql
CREATE TYPE broker_enum AS ENUM ('zerodha', 'flattrade');
```

| Value | Description |
|---|---|
| `zerodha` | Zerodha Kite Connect -- used for market data feed and instrument master |
| `flattrade` | Flattrade NorenOMS -- used for order execution (primary broker) |

**Usage**: `auth_tokens.broker`.

### 2.12 fetch_status_enum

```sql
CREATE TYPE fetch_status_enum AS ENUM ('pending', 'running', 'completed', 'failed');
```

| Value | Description |
|---|---|
| `pending` | Job is queued, not yet started |
| `running` | Job is actively downloading data |
| `completed` | Job finished successfully |
| `failed` | Job encountered an error and stopped |

**Usage**: `data_fetch_jobs.status`, `backtests.status`.

### 2.13 candle_interval_enum

```sql
CREATE TYPE candle_interval_enum AS ENUM ('1m', '3m', '5m', '10m', '15m', '30m', '1h', '1d');
```

| Value | Description |
|---|---|
| `1m` | 1-minute candles -- primary storage resolution |
| `3m` | 3-minute candles |
| `5m` | 5-minute candles |
| `10m` | 10-minute candles |
| `15m` | 15-minute candles |
| `30m` | 30-minute candles |
| `1h` | 1-hour candles |
| `1d` | 1-day (daily) candles |

**Usage**: `candles.interval`, `data_fetch_jobs.interval`, `backtests.candle_interval`.

**Implementation note**: The primary data source stores 1-minute candles. Higher intervals (3m, 5m, 15m, etc.) are derived on-the-fly or via TimescaleDB continuous aggregates. The `1d` interval stores daily candles directly from the exchange for pre-2018 data where 1m is unavailable.

---

## 3. Tables

### 3.1 instruments

**Purpose**: Master list of all tradeable instruments, sourced from the Zerodha instrument dump that is downloaded daily. This table is the canonical reference for instrument metadata across the entire application. Every other table that refers to an instrument does so via `instrument_token` (the Zerodha numeric token) or by `(exchange, tradingsymbol)` pair.

**Row lifecycle**: Rows are inserted/updated daily when the instrument master file is downloaded. Expired F&O contracts remain in the table with `is_active = false` for historical reference. Rows are never deleted.

**Estimated row count**: ~100,000 instruments across NSE/NFO/BSE (refreshed daily; F&O expiries add/remove ~5,000 rows monthly).

```sql
CREATE TABLE instruments (
  id SERIAL PRIMARY KEY,
  instrument_token INTEGER UNIQUE NOT NULL,
  exchange_token INTEGER,
  tradingsymbol VARCHAR(100) NOT NULL,
  name VARCHAR(200),
  exchange exchange_enum NOT NULL,
  segment segment_enum NOT NULL,
  instrument_type instrument_type_enum NOT NULL,
  lot_size INTEGER DEFAULT 1,
  tick_size DECIMAL(10,4) DEFAULT 0.05,
  expiry DATE,
  strike DECIMAL(12,2),

  -- Flattrade mapping
  flattrade_tsym VARCHAR(100),
  flattrade_token VARCHAR(50),

  -- Admin controls
  is_active BOOLEAN DEFAULT true,
  fetch_historical BOOLEAN DEFAULT false,
  fetch_from DATE,
  fetch_to DATE,
  last_fetched_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Internal surrogate primary key. Used for foreign key references from `strategies`. |
| `instrument_token` | `INTEGER` | NO | -- | Zerodha's unique numeric identifier for this instrument. Globally unique across all exchanges. Used as the join key in `candles`, `watchlist_items`, `positions`, and `data_fetch_jobs`. Indexed with a `UNIQUE` constraint. |
| `exchange_token` | `INTEGER` | YES | `NULL` | Exchange-assigned token number. Different from `instrument_token`. Used internally by some broker APIs. May be `NULL` for index instruments. |
| `tradingsymbol` | `VARCHAR(100)` | NO | -- | Human-readable trading symbol as used by Zerodha. Examples: `"INFY"`, `"RELIANCE"`, `"NIFTY23JUN24000CE"`, `"NIFTY23JUNFUT"`. The combination of `(exchange, tradingsymbol)` is unique (enforced by index). |
| `name` | `VARCHAR(200)` | YES | `NULL` | Full descriptive name of the instrument. For equities: company name (e.g., `"Infosys Limited"`). For F&O: may be `NULL` or contain the underlying name. |
| `exchange` | `exchange_enum` | NO | -- | Exchange where this instrument is listed. See enum definition in Section 2.1. |
| `segment` | `segment_enum` | NO | -- | Market segment classification. See enum definition in Section 2.2. Derived from exchange and instrument type during import. |
| `instrument_type` | `instrument_type_enum` | NO | -- | Specific instrument classification. See enum definition in Section 2.3. |
| `lot_size` | `INTEGER` | YES | `1` | Minimum trading lot size. For equities: always `1`. For futures/options: exchange-defined (e.g., NIFTY = 50, BANKNIFTY = 15). Critical for order quantity validation. |
| `tick_size` | `DECIMAL(10,4)` | YES | `0.05` | Minimum price increment allowed by the exchange. Most NSE equities: `0.05`. Some instruments: `0.01`. Used for order price validation and rounding. |
| `expiry` | `DATE` | YES | `NULL` | Contract expiry date for futures and options. `NULL` for equities and indices. Format: `YYYY-MM-DD`. Used for filtering active F&O contracts and for option chain display. Partial index exists on this column for non-NULL values. |
| `strike` | `DECIMAL(12,2)` | YES | `NULL` | Strike price for option contracts. `NULL` for equities, indices, and futures. Used for option chain construction and strike-based filtering. |
| `flattrade_tsym` | `VARCHAR(100)` | YES | `NULL` | Flattrade's trading symbol for this instrument. Flattrade uses a different symbol format than Zerodha (e.g., `"NIFTY29FEB24C24000"` vs `"NIFTY24FEB24000CE"`). Populated by the symbol mapping logic. Required for placing orders through Flattrade. |
| `flattrade_token` | `VARCHAR(50)` | YES | `NULL` | Flattrade's internal token if it differs from `instrument_token`. Used for Flattrade WebSocket subscription and order placement. |
| `is_active` | `BOOLEAN` | YES | `true` | Whether this instrument is currently present in the latest instrument master file. Set to `false` when an instrument expires or is delisted. Inactive instruments are hidden from search/selection but retained for historical reference. |
| `fetch_historical` | `BOOLEAN` | YES | `false` | Admin flag indicating this instrument should have historical candle data downloaded. Set to `true` via the Historical Data Manager UI for instruments the user wants to backtest against. |
| `fetch_from` | `DATE` | YES | `NULL` | Start date for historical data fetching. When `fetch_historical` is `true`, the data fetcher downloads candles from this date. If `NULL`, uses a system default (e.g., 2 years ago). |
| `fetch_to` | `DATE` | YES | `NULL` | End date for historical data fetching. If `NULL`, fetches up to the current date. Typically left `NULL` so the fetcher always catches up to today. |
| `last_fetched_at` | `TIMESTAMPTZ` | YES | `NULL` | Timestamp of the last successful historical data download for this instrument. Used to determine the starting point for incremental fetches (fetch from `last_fetched_at` to now). |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | Row creation timestamp. |
| `updated_at` | `TIMESTAMPTZ` | YES | `NOW()` | Last modification timestamp. Updated by application code on every change (daily refresh, admin toggle, etc.). |

#### Indexes

```sql
-- Fast lookup by exchange for filtering instrument lists
CREATE INDEX idx_instruments_exchange ON instruments(exchange);

-- Fast lookup by segment for filtering (equity vs F&O)
CREATE INDEX idx_instruments_segment ON instruments(segment);

-- Text search on trading symbol (used by instrument search bar)
CREATE INDEX idx_instruments_tradingsymbol ON instruments(tradingsymbol);

-- Lookup by Zerodha token (used by candle joins and WebSocket mapping)
CREATE INDEX idx_instruments_token ON instruments(instrument_token);

-- Partial index on expiry for F&O instruments only (excludes NULLs)
-- Used for finding active/expired contracts
CREATE INDEX idx_instruments_expiry ON instruments(expiry) WHERE expiry IS NOT NULL;

-- Unique composite: no two instruments share (exchange, tradingsymbol) at any time
CREATE UNIQUE INDEX idx_instruments_exchange_symbol ON instruments(exchange, tradingsymbol);
```

#### Constraints and Validation Rules

- `instrument_token` must be globally unique (enforced by `UNIQUE` constraint).
- `(exchange, tradingsymbol)` must be unique (enforced by unique index).
- `lot_size` must be >= 1 (enforced by application layer).
- `tick_size` must be > 0 (enforced by application layer).
- `fetch_from` must be <= `fetch_to` when both are set (enforced by application layer).
- `strike` should only be non-NULL when `instrument_type` is `CE` or `PE` (enforced by application layer).
- `expiry` should only be non-NULL when `instrument_type` is `FUT`, `CE`, or `PE` (enforced by application layer).

#### Daily Refresh Process

1. Download Zerodha instrument master CSV (via Kite Connect API).
2. For each instrument in the CSV: UPSERT into `instruments` table (match on `instrument_token`).
3. Mark instruments NOT in the CSV as `is_active = false`.
4. Cross-reference with Flattrade's scrip master to populate `flattrade_tsym` and `flattrade_token`.

---

### 3.2 candles (TimescaleDB Hypertable)

**Purpose**: Historical and real-time OHLCV (Open, High, Low, Close, Volume) candle data. This is the largest table in the database by far, storing minute-level price data for every instrument the user has selected for backtesting or monitoring. It is the foundation for all charting, technical analysis, and backtest simulations.

**Row lifecycle**: Rows are inserted by the historical data fetcher (bulk inserts) and by the real-time candle aggregator (from WebSocket tick data). Rows are never updated or deleted. TimescaleDB compression reduces storage for older chunks.

**Estimated row count**: For a single instrument with 1-minute candles over 5 years: ~375 trading days/year x 375 minutes/day x 5 years = ~703,125 rows. With 50 instruments: ~35 million rows. With 200 instruments: ~140 million rows.

**Hypertable configuration**: Partitioned by `timestamp` with a chunk interval of 1 week. Each chunk covers 7 calendar days of data across all instruments and intervals.

```sql
CREATE TABLE candles (
  timestamp TIMESTAMPTZ NOT NULL,
  instrument_token INTEGER NOT NULL,
  interval candle_interval_enum NOT NULL DEFAULT '1m',
  open DECIMAL(12,2) NOT NULL,
  high DECIMAL(12,2) NOT NULL,
  low DECIMAL(12,2) NOT NULL,
  close DECIMAL(12,2) NOT NULL,
  volume BIGINT DEFAULT 0,
  oi INTEGER DEFAULT 0,

  PRIMARY KEY (timestamp, instrument_token, interval)
);

-- Convert to TimescaleDB hypertable
SELECT create_hypertable('candles', 'timestamp', chunk_time_interval => INTERVAL '1 week');
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `timestamp` | `TIMESTAMPTZ` | NO | -- | Candle open time in UTC. For a 1-minute candle at 09:15 IST, this stores `2024-01-15T03:45:00Z`. The candle represents data from this timestamp up to (but not including) the next interval boundary. Part of the composite primary key. |
| `instrument_token` | `INTEGER` | NO | -- | Zerodha instrument token identifying which instrument this candle belongs to. References `instruments.instrument_token` logically (no foreign key constraint on hypertables for performance). Part of the composite primary key. |
| `interval` | `candle_interval_enum` | NO | `'1m'` | Candle time interval. Primary storage is `1m`. Higher intervals may be stored directly when sourced from exchange data (e.g., daily candles for pre-2018 data). Part of the composite primary key. |
| `open` | `DECIMAL(12,2)` | NO | -- | Opening price of the candle (first tick price in the interval). |
| `high` | `DECIMAL(12,2)` | NO | -- | Highest price reached during the candle interval. Must be >= `open`, `low`, and `close`. |
| `low` | `DECIMAL(12,2)` | NO | -- | Lowest price reached during the candle interval. Must be <= `open`, `high`, and `close`. |
| `close` | `DECIMAL(12,2)` | NO | -- | Closing price of the candle (last tick price in the interval). |
| `volume` | `BIGINT` | YES | `0` | Total number of shares/contracts traded during this candle interval. `BIGINT` to accommodate high-volume instruments. `0` for index candles (indices have no volume). |
| `oi` | `INTEGER` | YES | `0` | Open Interest at the close of this candle. Only meaningful for futures and options instruments. `0` for equity instruments. Used for OI-based analysis and strategy signals. |

#### Indexes

```sql
-- Primary access pattern: "get candles for instrument X from time A to B"
-- Orders by timestamp DESC for efficient "latest N candles" queries
CREATE INDEX idx_candles_token_time ON candles(instrument_token, timestamp DESC);

-- Access pattern: "get all 5m candles for instrument X from time A to B"
-- Used when a specific interval is requested
CREATE INDEX idx_candles_interval ON candles(interval, instrument_token, timestamp DESC);
```

#### Hypertable Configuration

```sql
-- Create the hypertable with 1-week chunks
-- Each chunk is an independent PostgreSQL table, enabling fast DROP of old data
-- 1-week chunks balance between too-many-chunks overhead and chunk-scan speed
SELECT create_hypertable('candles', 'timestamp', chunk_time_interval => INTERVAL '1 week');
```

#### Compression Policy

```sql
-- Enable compression on candles older than 30 days
-- Compression reduces storage by 10-20x for OHLCV data
-- Compressed chunks are read-only but still queryable transparently
ALTER TABLE candles SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'instrument_token,interval',
  timescaledb.compress_orderby = 'timestamp DESC'
);

-- Automatically compress chunks older than 30 days
SELECT add_compression_policy('candles', INTERVAL '30 days');
```

**Why segment by `instrument_token` and `interval`**: Compression groups data by these columns, meaning queries filtering on a specific instrument and interval only decompress the relevant segments. This is the dominant query pattern.

#### Continuous Aggregates (Optional Performance Optimization)

For frequently queried higher intervals, continuous aggregates can pre-compute rollups:

```sql
-- Example: Continuous aggregate for 5-minute candles from 1-minute data
CREATE MATERIALIZED VIEW candles_5m
WITH (timescaledb.continuous) AS
SELECT
  time_bucket('5 minutes', timestamp) AS timestamp,
  instrument_token,
  '5m'::candle_interval_enum AS interval,
  first(open, timestamp) AS open,
  max(high) AS high,
  min(low) AS low,
  last(close, timestamp) AS close,
  sum(volume) AS volume,
  last(oi, timestamp) AS oi
FROM candles
WHERE interval = '1m'
GROUP BY time_bucket('5 minutes', timestamp), instrument_token;
```

#### Constraints and Validation Rules

- The composite `(timestamp, instrument_token, interval)` is the primary key -- no duplicate candles.
- `high >= low` (enforced by application layer during insert).
- `high >= open AND high >= close` (enforced by application layer).
- `low <= open AND low <= close` (enforced by application layer).
- `volume >= 0` (enforced by application layer).
- `oi >= 0` (enforced by application layer).
- No foreign key to `instruments` table (hypertables do not support foreign keys for performance reasons; referential integrity is maintained by application logic).

#### Upsert Strategy

Historical data fetches use `ON CONFLICT DO NOTHING` or `ON CONFLICT DO UPDATE` to handle re-fetching overlapping date ranges:

```sql
INSERT INTO candles (timestamp, instrument_token, interval, open, high, low, close, volume, oi)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
ON CONFLICT (timestamp, instrument_token, interval) DO NOTHING;
```

---

### 3.3 strategies

**Purpose**: Core strategy definitions. Each row represents a single trading strategy created by the user. A strategy encapsulates the trading logic (code or visual), instrument binding, risk parameters, and runtime state. Strategies are the central entity that connects to backtests, trades, orders, and positions.

**Row lifecycle**: Created when a user creates a new strategy. Updated frequently (code changes, parameter tweaks, status transitions). Strategies are retained indefinitely for historical analysis; deletion cascades to versions and backtests.

**Estimated row count**: Tens to low hundreds per user.

```sql
CREATE TABLE strategies (
  id SERIAL PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  description TEXT,
  type strategy_type_enum NOT NULL DEFAULT 'code',
  code TEXT,
  visual_definition JSONB,
  parameters_schema JSONB,
  parameters_values JSONB,

  -- Instrument binding
  instrument_token INTEGER REFERENCES instruments(id),
  exchange exchange_enum,
  tradingsymbol VARCHAR(100),

  -- Organization
  folder VARCHAR(200) DEFAULT 'default',
  tags TEXT[],

  -- Status
  status strategy_status_enum DEFAULT 'draft',
  is_enabled BOOLEAN DEFAULT false,

  -- Trading config
  capital_allocated DECIMAL(14,2),
  max_positions INTEGER DEFAULT 1,
  product_type product_type_enum DEFAULT 'MIS',

  -- Paper/Live mode
  current_mode trade_mode_enum,

  -- Metadata
  version INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Primary key. Referenced by `strategy_versions`, `backtests`, `trades`, `orders`, `positions`, and `portfolio_snapshots`. |
| `name` | `VARCHAR(200)` | NO | -- | User-given name for the strategy. Displayed in the strategy list, breadcrumbs, and trade attribution. Examples: `"NIFTY Mean Reversion"`, `"BANKNIFTY Straddle Seller"`. Does not need to be unique. |
| `description` | `TEXT` | YES | `NULL` | Optional free-text description of the strategy's logic, rationale, or notes. Displayed in the strategy detail view. |
| `type` | `strategy_type_enum` | NO | `'code'` | How the strategy was created. Determines which editor is shown. `visual` = node-based drag-and-drop builder, `code` = TypeScript code editor, `ai` = generated by AI assistant. |
| `code` | `TEXT` | YES | `NULL` | The TypeScript source code of the strategy. Present when `type` is `code` or `ai`. Contains the full strategy implementation including entry/exit logic, indicator calculations, and position management. `NULL` for `visual` type. |
| `visual_definition` | `JSONB` | YES | `NULL` | The node graph definition for visual strategies. JSON structure representing nodes, edges, positions, and configurations from the visual builder. `NULL` for `code` and `ai` types. Schema: `{ nodes: [...], edges: [...], viewport: {...} }`. |
| `parameters_schema` | `JSONB` | YES | `NULL` | Defines the tunable parameters exposed by the strategy. Array of parameter definitions. Example: `[{ "name": "fast_ma", "type": "number", "default": 9, "min": 2, "max": 200, "step": 1, "label": "Fast MA Period" }]`. Used to render the parameter editor UI and for backtest parameter optimization. |
| `parameters_values` | `JSONB` | YES | `NULL` | Current values of the strategy parameters. Key-value map matching `parameters_schema`. Example: `{ "fast_ma": 9, "slow_ma": 21, "stop_loss_pct": 1.5 }`. These values are passed to the strategy engine at runtime. |
| `instrument_token` | `INTEGER` | YES | `NULL` | Foreign key to `instruments.id`. The primary instrument this strategy trades. A strategy is bound to one instrument (or `NULL` if not yet configured). The foreign key references `instruments.id` (the surrogate key), not `instruments.instrument_token`. |
| `exchange` | `exchange_enum` | YES | `NULL` | Exchange of the bound instrument. Denormalized from `instruments` for quick display without joins. |
| `tradingsymbol` | `VARCHAR(100)` | YES | `NULL` | Trading symbol of the bound instrument. Denormalized from `instruments` for quick display. |
| `folder` | `VARCHAR(200)` | YES | `'default'` | Virtual folder for organizing strategies. The UI displays strategies grouped by folder. Example values: `"default"`, `"Momentum"`, `"Options Selling"`, `"Experimental"`. |
| `tags` | `TEXT[]` | YES | `NULL` | Array of user-defined tags for filtering and categorization. Example: `['intraday', 'mean-reversion', 'nifty']`. Stored as a PostgreSQL text array. |
| `status` | `strategy_status_enum` | YES | `'draft'` | Current lifecycle status. See enum definition in Section 2.10. Transitions: `draft -> ready` (on validation), `ready -> running` (on deploy), `running -> stopped` (on stop), `running -> error` (on runtime failure), `stopped -> ready` (on re-enable). |
| `is_enabled` | `BOOLEAN` | YES | `false` | Whether this strategy is eligible for auto-start when the application launches. If `true` and the strategy was previously `running`, the system will attempt to restart it. |
| `capital_allocated` | `DECIMAL(14,2)` | YES | `NULL` | Maximum capital in INR that this strategy is allowed to deploy. Used for position sizing calculations and risk management. `NULL` means unlimited (constrained only by global limits). |
| `max_positions` | `INTEGER` | YES | `1` | Maximum number of simultaneous open positions allowed for this strategy. Prevents the strategy from opening more positions than this limit. |
| `product_type` | `product_type_enum` | YES | `'MIS'` | Default order product type used by this strategy. Can be overridden per-order by the strategy logic. |
| `current_mode` | `trade_mode_enum` | YES | `NULL` | The mode in which this strategy is currently executing. `NULL` when the strategy is not running. Set to `paper` or `live` when deployed. `backtest` is not used here (backtests are separate entities). |
| `version` | `INTEGER` | YES | `1` | Current version number. Incremented each time the strategy code or visual definition is saved. Corresponds to the latest entry in `strategy_versions`. |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | Row creation timestamp. |
| `updated_at` | `TIMESTAMPTZ` | YES | `NOW()` | Last modification timestamp. |

#### Indexes

```sql
-- Filter strategies by status (running, stopped, etc.)
CREATE INDEX idx_strategies_status ON strategies(status);

-- Group strategies by folder in the UI
CREATE INDEX idx_strategies_folder ON strategies(folder);
```

#### Constraints and Validation Rules

- `name` is required and must be non-empty (enforced by `NOT NULL`).
- `capital_allocated` must be > 0 when set (enforced by application layer).
- `max_positions` must be >= 1 (enforced by application layer).
- Either `code` or `visual_definition` should be populated based on `type` (enforced by application layer).
- `instrument_token` references `instruments.id` (not `instruments.instrument_token`); FK constraint with default restrict behavior.
- When `status` is `running`, `current_mode` must not be `NULL` (enforced by application layer).

---

### 3.4 strategy_versions

**Purpose**: Version history for strategies. Every time a user saves changes to a strategy's code, visual definition, or parameters, a new version row is created. This enables undo/rollback, diff viewing between versions, and ensures backtests can be linked to the exact strategy version that was tested.

**Row lifecycle**: Created on every strategy save. Never updated or deleted independently. Cascade-deleted when the parent strategy is deleted.

**Estimated row count**: Proportional to strategy edit frequency -- typically 10-100 versions per strategy.

```sql
CREATE TABLE strategy_versions (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  code TEXT,
  visual_definition JSONB,
  parameters_schema JSONB,
  parameters_values JSONB,
  change_description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),

  UNIQUE(strategy_id, version)
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Surrogate primary key. |
| `strategy_id` | `INTEGER` | NO | -- | Foreign key to `strategies.id`. Identifies which strategy this version belongs to. Cascades on delete: when a strategy is deleted, all its versions are deleted. |
| `version` | `INTEGER` | NO | -- | Sequential version number within the strategy. Starts at 1 and increments by 1 on each save. Combined with `strategy_id` forms a unique constraint. |
| `code` | `TEXT` | YES | `NULL` | Snapshot of the strategy code at this version. `NULL` for visual strategies. |
| `visual_definition` | `JSONB` | YES | `NULL` | Snapshot of the visual node graph at this version. `NULL` for code strategies. |
| `parameters_schema` | `JSONB` | YES | `NULL` | Snapshot of the parameter definitions at this version. |
| `parameters_values` | `JSONB` | YES | `NULL` | Snapshot of the parameter values at this version. |
| `change_description` | `TEXT` | YES | `NULL` | Optional user-provided or auto-generated description of what changed. Example: `"Increased stop-loss from 1% to 1.5%"`, `"Added RSI filter"`. |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | When this version was saved. |

#### Indexes

```sql
-- Primary access pattern: "get versions for strategy X, newest first"
CREATE INDEX idx_strategy_versions_sid ON strategy_versions(strategy_id, version DESC);
```

#### Constraints and Validation Rules

- `(strategy_id, version)` must be unique (enforced by `UNIQUE` constraint).
- `strategy_id` must reference a valid `strategies.id` (enforced by FK constraint).
- `version` must be >= 1 (enforced by application layer).
- On strategy deletion, all associated versions are cascade-deleted.

---

### 3.5 backtests

**Purpose**: Records of backtest runs against a strategy. Each row represents one backtest execution with its configuration (date range, capital, slippage) and results (metrics, equity curve). Backtests are immutable after completion -- they serve as a historical record of how a strategy performed on historical data.

**Row lifecycle**: Created when a user initiates a backtest. Updated during execution (status, progress). Updated once on completion (results, metrics). Never modified after completion. Cascade-deleted when the parent strategy is deleted.

**Estimated row count**: Tens to hundreds per strategy over time.

```sql
CREATE TABLE backtests (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
  strategy_version INTEGER,

  -- Configuration
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  initial_capital DECIMAL(14,2) NOT NULL DEFAULT 100000,
  candle_interval candle_interval_enum DEFAULT '1m',
  slippage_bps DECIMAL(6,2) DEFAULT 5,
  commission_model JSONB,

  -- Results
  results JSONB,
  equity_curve JSONB,

  -- Execution
  status fetch_status_enum DEFAULT 'pending',
  progress INTEGER DEFAULT 0,
  error_message TEXT,
  total_trades INTEGER,

  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Primary key. Referenced by `trades.backtest_id`. |
| `strategy_id` | `INTEGER` | NO | -- | Foreign key to `strategies.id`. The strategy being backtested. Cascades on delete. |
| `strategy_version` | `INTEGER` | YES | `NULL` | The version number of the strategy at the time this backtest was initiated. Links logically to `strategy_versions(strategy_id, version)`. Stored as a plain integer (not FK) because the important thing is recording which version was tested, even if versions are later deleted. |
| `start_date` | `DATE` | NO | -- | First date of the backtest period (inclusive). The backtest engine loads candles starting from this date. |
| `end_date` | `DATE` | NO | -- | Last date of the backtest period (inclusive). The backtest engine processes candles up to market close on this date. |
| `initial_capital` | `DECIMAL(14,2)` | NO | `100000` | Starting capital in INR for the backtest simulation. The equity curve begins at this value. Default is 1 lakh (100,000 INR). |
| `candle_interval` | `candle_interval_enum` | YES | `'1m'` | Time resolution for the backtest. The engine feeds candles at this interval to the strategy. `1m` provides the most realistic simulation; higher intervals execute faster but may miss intrabar signals. |
| `slippage_bps` | `DECIMAL(6,2)` | YES | `5` | Simulated slippage in basis points (1 bps = 0.01%). Applied to entry and exit prices. 5 bps means a BUY order fills 0.05% above the candle close, and a SELL fills 0.05% below. Realistic slippage for liquid instruments. |
| `commission_model` | `JSONB` | YES | `NULL` | Fee structure configuration for the backtest. If `NULL`, uses the global default from `settings`. Structure: `{ "brokerage_per_order": 20, "stt_delivery_pct": 0.1, "stt_intraday_pct": 0.025, "exchange_pct": 0.00325, "sebi_pct": 0.0001, "stamp_duty_pct": 0.003, "gst_pct": 18 }`. |
| `results` | `JSONB` | YES | `NULL` | Comprehensive backtest metrics computed after the run completes. `NULL` while running or if failed. Structure: `{ "total_return_pct": 45.2, "cagr_pct": 22.1, "sharpe_ratio": 1.8, "sortino_ratio": 2.3, "max_drawdown_pct": 12.5, "max_drawdown_duration_days": 34, "total_trades": 156, "winning_trades": 98, "losing_trades": 58, "win_rate_pct": 62.8, "avg_win_pct": 1.2, "avg_loss_pct": 0.8, "profit_factor": 2.1, "avg_trade_duration_minutes": 45, "final_equity": 145200, ... }`. |
| `equity_curve` | `JSONB` | YES | `NULL` | Array of equity snapshots for charting the equity curve. `NULL` while running or if failed. Structure: `[{ "timestamp": "2024-01-15T09:15:00Z", "equity": 100000 }, { "timestamp": "2024-01-15T09:45:00Z", "equity": 100150 }, ...]`. Sampled at reasonable intervals (not every candle) to keep size manageable. |
| `status` | `fetch_status_enum` | YES | `'pending'` | Current execution status. `pending` = queued, `running` = actively processing candles, `completed` = finished successfully, `failed` = errored out. |
| `progress` | `INTEGER` | YES | `0` | Execution progress as a percentage (0-100). Updated periodically during the run to drive the progress bar UI. Calculated as: `(candles_processed / total_candles) * 100`. |
| `error_message` | `TEXT` | YES | `NULL` | Error description if the backtest failed. Contains the error message and stack trace for debugging. `NULL` if status is not `failed`. |
| `total_trades` | `INTEGER` | YES | `NULL` | Total number of trades generated by the backtest. Quick reference without parsing `results` JSONB. Set on completion. |
| `started_at` | `TIMESTAMPTZ` | YES | `NULL` | When the backtest engine began processing. `NULL` if still pending. |
| `completed_at` | `TIMESTAMPTZ` | YES | `NULL` | When the backtest finished (success or failure). Used to calculate execution duration. |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | When the backtest was queued/created. |

#### Indexes

```sql
-- Primary access pattern: "get backtests for strategy X, newest first"
CREATE INDEX idx_backtests_strategy ON backtests(strategy_id, created_at DESC);
```

#### Constraints and Validation Rules

- `strategy_id` must reference a valid `strategies.id` (enforced by FK constraint with CASCADE delete).
- `start_date < end_date` (enforced by application layer).
- `initial_capital > 0` (enforced by application layer).
- `slippage_bps >= 0` (enforced by application layer).
- `progress` must be between 0 and 100 (enforced by application layer).
- On strategy deletion, all associated backtests are cascade-deleted.
- Backtest trades in the `trades` table reference this table via `backtest_id`.

---

### 3.6 trades

**Purpose**: Unified trade ledger for all trade modes: backtest, paper, and live. Each row represents a single trade (entry to exit). This is the primary table for P&L reporting, trade journal, and performance analytics. Backtest trades link to a specific `backtest_id`; paper and live trades link only to a strategy.

**Row lifecycle**: Created when a position is opened (entry). Updated when the position is closed (exit price, P&L, fees). Status transitions: `open` -> `closed` or `open` -> `cancelled`. Trades are never deleted.

**Estimated row count**: Can grow to millions for heavy backtesting users. Tens to hundreds for paper/live trading per day.

```sql
CREATE TABLE trades (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER REFERENCES strategies(id),
  backtest_id INTEGER REFERENCES backtests(id),
  mode trade_mode_enum NOT NULL,

  -- Instrument
  instrument_token INTEGER,
  exchange exchange_enum NOT NULL,
  tradingsymbol VARCHAR(100) NOT NULL,

  -- Trade details
  side order_side_enum NOT NULL,
  quantity INTEGER NOT NULL,
  entry_price DECIMAL(12,2) NOT NULL,
  exit_price DECIMAL(12,2),
  entry_time TIMESTAMPTZ NOT NULL,
  exit_time TIMESTAMPTZ,

  -- P&L
  pnl DECIMAL(12,2),
  pnl_percentage DECIMAL(8,4),
  gross_pnl DECIMAL(12,2),
  fees DECIMAL(12,2) DEFAULT 0,
  fees_breakdown JSONB,

  -- Order info
  entry_order_type order_type_enum,
  exit_order_type order_type_enum,
  product_type product_type_enum,

  -- Status
  status VARCHAR(20) DEFAULT 'open',
  exit_reason VARCHAR(50),

  -- Notes
  notes TEXT,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Primary key. Referenced by `orders.trade_id`. |
| `strategy_id` | `INTEGER` | YES | `NULL` | Foreign key to `strategies.id`. The strategy that generated this trade. `NULL` for manual trades not associated with any strategy. No cascade on delete (trades persist even if strategy is deleted, for P&L history). |
| `backtest_id` | `INTEGER` | YES | `NULL` | Foreign key to `backtests.id`. Non-NULL only for backtest trades. Links the trade to the specific backtest run. `NULL` for paper and live trades. |
| `mode` | `trade_mode_enum` | NO | -- | Whether this trade was generated in backtest, paper, or live mode. Critical for filtering -- users must always clearly see which trades are real vs simulated. |
| `instrument_token` | `INTEGER` | YES | `NULL` | Zerodha instrument token. Stored for quick joins to `candles` and `instruments`. Not a foreign key (for flexibility and performance). |
| `exchange` | `exchange_enum` | NO | -- | Exchange on which the trade occurred. |
| `tradingsymbol` | `VARCHAR(100)` | NO | -- | Trading symbol of the traded instrument. Denormalized for display without joins. |
| `side` | `order_side_enum` | NO | -- | Trade direction. `BUY` = long trade (buy to open, sell to close). `SELL` = short trade (sell to open, buy to close). |
| `quantity` | `INTEGER` | NO | -- | Number of shares/lots traded. Must be positive and a multiple of the instrument's `lot_size`. |
| `entry_price` | `DECIMAL(12,2)` | NO | -- | Price at which the position was opened. For backtests, this includes slippage. For live, this is the actual fill price. |
| `exit_price` | `DECIMAL(12,2)` | YES | `NULL` | Price at which the position was closed. `NULL` while the trade is still open. Set when the exit order fills. |
| `entry_time` | `TIMESTAMPTZ` | NO | -- | Timestamp of position entry. For backtests, this is the candle timestamp. For live, this is the order fill time. |
| `exit_time` | `TIMESTAMPTZ` | YES | `NULL` | Timestamp of position exit. `NULL` while the trade is still open. |
| `pnl` | `DECIMAL(12,2)` | YES | `NULL` | Net profit/loss after fees (in INR). Calculated as `gross_pnl - fees`. `NULL` while trade is open. Positive = profit, negative = loss. |
| `pnl_percentage` | `DECIMAL(8,4)` | YES | `NULL` | P&L as a percentage of entry value. Calculated as `(pnl / (entry_price * quantity)) * 100`. `NULL` while trade is open. |
| `gross_pnl` | `DECIMAL(12,2)` | YES | `NULL` | Profit/loss before fees. For BUY trades: `(exit_price - entry_price) * quantity`. For SELL trades: `(entry_price - exit_price) * quantity`. `NULL` while open. |
| `fees` | `DECIMAL(12,2)` | YES | `0` | Total transaction costs (brokerage + taxes + charges). Sum of all components in `fees_breakdown`. |
| `fees_breakdown` | `JSONB` | YES | `NULL` | Itemized fee breakdown. Structure: `{ "brokerage": 40, "stt": 25.50, "stamp_duty": 3.75, "exchange_txn": 4.80, "sebi_charges": 0.15, "gst": 7.20 }`. Populated based on the commission model. |
| `entry_order_type` | `order_type_enum` | YES | `NULL` | The order type used for entry (MARKET, LIMIT, etc.). |
| `exit_order_type` | `order_type_enum` | YES | `NULL` | The order type used for exit. `NULL` while trade is open. |
| `product_type` | `product_type_enum` | YES | `NULL` | The product type under which this trade was placed (MIS, CNC, NRML, etc.). |
| `status` | `VARCHAR(20)` | YES | `'open'` | Current trade status. Values: `open` (position active), `closed` (position exited), `cancelled` (entry was reversed/cancelled before exit). Not an enum for flexibility. |
| `exit_reason` | `VARCHAR(50)` | YES | `NULL` | Why the trade was exited. Values: `target` (take-profit hit), `stoploss` (stop-loss triggered), `signal` (strategy generated exit signal), `manual` (user manually closed), `timeout` (end-of-day auto-square-off), `error` (system error forced close). `NULL` while open. |
| `notes` | `TEXT` | YES | `NULL` | User-added trade journal notes. Supports free-text annotation of individual trades for review. |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | Row creation timestamp. |
| `updated_at` | `TIMESTAMPTZ` | YES | `NOW()` | Last modification timestamp. Updated when trade is closed or notes are edited. |

#### Indexes

```sql
-- Primary access: "get trades for strategy X, newest first"
CREATE INDEX idx_trades_strategy ON trades(strategy_id, entry_time DESC);

-- Filter by mode: "show all live trades" or "show all paper trades"
CREATE INDEX idx_trades_mode ON trades(mode, entry_time DESC);

-- Join backtest trades to their backtest run (only for backtest trades)
CREATE INDEX idx_trades_backtest ON trades(backtest_id) WHERE backtest_id IS NOT NULL;

-- Find currently open trades quickly
CREATE INDEX idx_trades_status ON trades(status) WHERE status = 'open';
```

#### Constraints and Validation Rules

- `mode` is required.
- `quantity > 0` (enforced by application layer).
- `entry_price > 0` (enforced by application layer).
- When `status = 'closed'`, `exit_price`, `exit_time`, `pnl`, `gross_pnl` must all be non-NULL (enforced by application layer).
- When `mode = 'backtest'`, `backtest_id` must be non-NULL (enforced by application layer).
- When `mode IN ('paper', 'live')`, `backtest_id` must be NULL (enforced by application layer).
- `strategy_id` FK does not cascade on delete -- trades are preserved as orphans if a strategy is deleted.
- `backtest_id` FK does not cascade on delete at the DB level; application handles cleanup.

---

### 3.7 orders

**Purpose**: Record of all orders placed through the system in paper and live modes. Each row represents a single order sent to the broker (or simulated in paper mode). Orders are the bridge between strategy signals and actual trades. This table provides the full order audit trail needed for debugging, compliance, and trade reconstruction.

**Row lifecycle**: Created when the strategy engine or user places an order. Updated as the broker sends status callbacks (OPEN -> PARTIAL -> COMPLETE, or OPEN -> CANCELLED, etc.). Orders are never deleted.

**Estimated row count**: 2-10 orders per trade (entry + exit + possible modifications). Hundreds per day for active live trading.

```sql
CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER REFERENCES strategies(id),
  trade_id INTEGER REFERENCES trades(id),
  mode trade_mode_enum NOT NULL,

  -- Instrument
  exchange exchange_enum NOT NULL,
  tradingsymbol VARCHAR(100) NOT NULL,

  -- Order details
  side order_side_enum NOT NULL,
  order_type order_type_enum NOT NULL,
  product_type product_type_enum NOT NULL,
  quantity INTEGER NOT NULL,
  filled_quantity INTEGER DEFAULT 0,
  price DECIMAL(12,2),
  trigger_price DECIMAL(12,2),
  average_price DECIMAL(12,2),

  -- BO/CO specific
  target_price DECIMAL(12,2),
  stoploss_price DECIMAL(12,2),
  trailing_stoploss DECIMAL(12,2),

  -- Status
  status order_status_enum DEFAULT 'PENDING',
  rejection_reason TEXT,

  -- Broker reference
  broker_order_id VARCHAR(100),
  broker_response JSONB,

  -- Timing
  placed_at TIMESTAMPTZ DEFAULT NOW(),
  filled_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Primary key. |
| `strategy_id` | `INTEGER` | YES | `NULL` | Foreign key to `strategies.id`. The strategy that generated this order. `NULL` for manual orders placed from the trading terminal. |
| `trade_id` | `INTEGER` | YES | `NULL` | Foreign key to `trades.id`. Links this order to the trade it belongs to. An entry order creates the trade; the exit order references the same trade. `NULL` if the order has not yet been matched to a trade. |
| `mode` | `trade_mode_enum` | NO | -- | Whether this order is paper or live. Backtest mode does not create order records (backtest trades are direct). |
| `exchange` | `exchange_enum` | NO | -- | Exchange on which the order is placed. |
| `tradingsymbol` | `VARCHAR(100)` | NO | -- | Trading symbol. |
| `side` | `order_side_enum` | NO | -- | `BUY` or `SELL`. |
| `order_type` | `order_type_enum` | NO | -- | `MARKET`, `LIMIT`, `SL-LIMIT`, or `SL-MARKET`. Determines which price fields are relevant. |
| `product_type` | `product_type_enum` | NO | -- | `CNC`, `MIS`, `NRML`, `BO`, or `CO`. Determines margin requirements and auto-square-off behavior. |
| `quantity` | `INTEGER` | NO | -- | Number of shares/lots to buy/sell. Must be a multiple of the instrument's lot size. |
| `filled_quantity` | `INTEGER` | YES | `0` | Number of shares/lots actually filled so far. Updated as partial fills arrive. When `filled_quantity = quantity`, the order is fully filled. |
| `price` | `DECIMAL(12,2)` | YES | `NULL` | Limit price for `LIMIT` and `SL-LIMIT` orders. `NULL` for `MARKET` and `SL-MARKET` orders. Must be a valid multiple of the instrument's `tick_size`. |
| `trigger_price` | `DECIMAL(12,2)` | YES | `NULL` | Trigger price for `SL-LIMIT` and `SL-MARKET` orders. When the market price crosses this level, the order becomes active. `NULL` for `MARKET` and `LIMIT` orders. |
| `average_price` | `DECIMAL(12,2)` | YES | `NULL` | Weighted average fill price. Calculated by the broker across all partial fills. Set when the order is (partially or fully) filled. Used as the actual entry/exit price for the trade. |
| `target_price` | `DECIMAL(12,2)` | YES | `NULL` | Target profit price for Bracket Orders (`BO`). Maps to Flattrade's `bpprc` parameter. `NULL` for non-BO orders. |
| `stoploss_price` | `DECIMAL(12,2)` | YES | `NULL` | Stop-loss price for Bracket Orders (`BO`) and Cover Orders (`CO`). Maps to Flattrade's `blprc` parameter. `NULL` for regular orders. |
| `trailing_stoploss` | `DECIMAL(12,2)` | YES | `NULL` | Trailing stop-loss value for Bracket Orders. The stop-loss price moves by this amount as the market moves favorably. Maps to Flattrade's `trailprc` parameter. `NULL` for non-BO orders. |
| `status` | `order_status_enum` | YES | `'PENDING'` | Current order status. See enum definition in Section 2.7. Updated by broker callbacks or paper trading engine. |
| `rejection_reason` | `TEXT` | YES | `NULL` | If the order was rejected by the broker/exchange, this contains the rejection reason. Example: `"RMS:Rule: Check margin"`, `"Invalid price tick"`. `NULL` unless status is `REJECTED`. |
| `broker_order_id` | `VARCHAR(100)` | YES | `NULL` | The order ID returned by the broker. For Flattrade: the `norenordno`. Used to track order updates via WebSocket and to modify/cancel orders. `NULL` for paper mode orders. |
| `broker_response` | `JSONB` | YES | `NULL` | Full JSON response from the broker's order placement API. Stored for debugging and audit purposes. Contains all fields returned by the broker. `NULL` for paper mode. |
| `placed_at` | `TIMESTAMPTZ` | YES | `NOW()` | When the order was sent to the broker (or created in paper mode). |
| `filled_at` | `TIMESTAMPTZ` | YES | `NULL` | When the order was fully filled. `NULL` if not yet complete. |
| `cancelled_at` | `TIMESTAMPTZ` | YES | `NULL` | When the order was cancelled. `NULL` if not cancelled. |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | Row creation timestamp. |
| `updated_at` | `TIMESTAMPTZ` | YES | `NOW()` | Last modification timestamp. Updated on every status change. |

#### Indexes

```sql
-- Primary access: "get orders for strategy X, newest first"
CREATE INDEX idx_orders_strategy ON orders(strategy_id, placed_at DESC);

-- Find active orders that need monitoring (partial index for performance)
CREATE INDEX idx_orders_status ON orders(status) WHERE status IN ('PENDING', 'OPEN', 'TRIGGER_PENDING');

-- Look up order by broker ID for WebSocket update matching (partial index)
CREATE INDEX idx_orders_broker ON orders(broker_order_id) WHERE broker_order_id IS NOT NULL;
```

#### Constraints and Validation Rules

- `quantity > 0` (enforced by application layer).
- `filled_quantity >= 0 AND filled_quantity <= quantity` (enforced by application layer).
- For `LIMIT` orders: `price` must be non-NULL (enforced by application layer).
- For `SL-LIMIT` orders: both `price` and `trigger_price` must be non-NULL (enforced by application layer).
- For `SL-MARKET` orders: `trigger_price` must be non-NULL, `price` must be NULL (enforced by application layer).
- For `MARKET` orders: both `price` and `trigger_price` must be NULL (enforced by application layer).
- For `BO` product type: `target_price` and `stoploss_price` must be non-NULL (enforced by application layer).
- For `CO` product type: `stoploss_price` must be non-NULL (enforced by application layer).
- `strategy_id` FK does not cascade on delete.
- `trade_id` FK does not cascade on delete.

---

### 3.8 positions

**Purpose**: Currently open positions across all modes. This is a real-time state table that represents what the system believes are the currently held positions. Positions are created when an entry order fills and removed when the exit order fills. The table is updated frequently via WebSocket price feeds (for `current_price` and `unrealized_pnl`).

**Row lifecycle**: Created when an entry order fills. Updated continuously with real-time price data. Deleted when the position is fully exited (the corresponding trade row transitions to `closed`). This table is always small -- only open positions exist here.

**Estimated row count**: Typically 0-20 rows at any time.

```sql
CREATE TABLE positions (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER REFERENCES strategies(id),
  mode trade_mode_enum NOT NULL,

  -- Instrument
  exchange exchange_enum NOT NULL,
  tradingsymbol VARCHAR(100) NOT NULL,
  instrument_token INTEGER,

  -- Position details
  side order_side_enum NOT NULL,
  quantity INTEGER NOT NULL,
  average_entry_price DECIMAL(12,2) NOT NULL,
  product_type product_type_enum NOT NULL,

  -- Real-time
  current_price DECIMAL(12,2),
  unrealized_pnl DECIMAL(12,2),

  opened_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Primary key. |
| `strategy_id` | `INTEGER` | YES | `NULL` | Foreign key to `strategies.id`. Which strategy owns this position. `NULL` for manual positions. |
| `mode` | `trade_mode_enum` | NO | -- | `paper` or `live`. Determines whether this position is simulated or real. Backtest mode does not use positions (backtests process candles synchronously). |
| `exchange` | `exchange_enum` | NO | -- | Exchange of the instrument. |
| `tradingsymbol` | `VARCHAR(100)` | NO | -- | Trading symbol. |
| `instrument_token` | `INTEGER` | YES | `NULL` | Zerodha instrument token. Used for matching WebSocket tick updates to the correct position for real-time P&L. |
| `side` | `order_side_enum` | NO | -- | Position direction. `BUY` = long position, `SELL` = short position. |
| `quantity` | `INTEGER` | NO | -- | Number of shares/lots currently held. Decreases if partially exited. When it reaches 0, the position row is deleted. |
| `average_entry_price` | `DECIMAL(12,2)` | NO | -- | Weighted average entry price. If a position is scaled into (multiple entries), this is recalculated. |
| `product_type` | `product_type_enum` | NO | -- | Product type under which this position is held. |
| `current_price` | `DECIMAL(12,2)` | YES | `NULL` | Latest market price from WebSocket feed. Updated on every tick. `NULL` if no price received yet (e.g., pre-market). |
| `unrealized_pnl` | `DECIMAL(12,2)` | YES | `NULL` | Current unrealized profit/loss. Calculated as: for BUY: `(current_price - average_entry_price) * quantity`, for SELL: `(average_entry_price - current_price) * quantity`. Updated on every tick. |
| `opened_at` | `TIMESTAMPTZ` | YES | `NOW()` | When the position was first opened. |
| `updated_at` | `TIMESTAMPTZ` | YES | `NOW()` | Last update timestamp (price update or quantity change). |

#### Indexes

```sql
-- Look up positions by strategy
CREATE INDEX idx_positions_strategy ON positions(strategy_id);

-- Filter positions by mode (paper vs live)
CREATE INDEX idx_positions_mode ON positions(mode);
```

#### Constraints and Validation Rules

- `quantity > 0` while the position exists (enforced by application layer; position is deleted at 0).
- `average_entry_price > 0` (enforced by application layer).
- Only `paper` and `live` modes are valid for positions (enforced by application layer).
- `strategy_id` FK does not cascade on delete (application must close/clean positions before strategy deletion or handle orphans).

---

### 3.9 watchlists and watchlist_items

**Purpose**: User-created watchlists for monitoring groups of instruments. The watchlist system allows users to organize instruments into named lists, with custom sort ordering. Watchlists appear in the sidebar and market data panels.

**Row lifecycle**: Watchlists are created/deleted by the user. Watchlist items are added/removed as the user adds/removes instruments. Sort order is updated via drag-and-drop reordering.

**Estimated row count**: 5-20 watchlists, 10-50 items per watchlist.

#### watchlists Table

```sql
CREATE TABLE watchlists (
  id SERIAL PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Primary key. Referenced by `watchlist_items.watchlist_id`. |
| `name` | `VARCHAR(200)` | NO | -- | User-given name for the watchlist. Examples: `"NIFTY 50"`, `"Bank Stocks"`, `"F&O Actives"`. |
| `sort_order` | `INTEGER` | YES | `0` | Display order in the watchlist sidebar. Lower numbers appear first. Updated when user reorders watchlists via drag-and-drop. |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | Row creation timestamp. |
| `updated_at` | `TIMESTAMPTZ` | YES | `NOW()` | Last modification timestamp. |

#### watchlist_items Table

```sql
CREATE TABLE watchlist_items (
  id SERIAL PRIMARY KEY,
  watchlist_id INTEGER NOT NULL REFERENCES watchlists(id) ON DELETE CASCADE,
  instrument_token INTEGER NOT NULL,
  exchange exchange_enum NOT NULL,
  tradingsymbol VARCHAR(100) NOT NULL,
  sort_order INTEGER DEFAULT 0,
  added_at TIMESTAMPTZ DEFAULT NOW(),

  UNIQUE(watchlist_id, instrument_token)
);
```

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Primary key. |
| `watchlist_id` | `INTEGER` | NO | -- | Foreign key to `watchlists.id`. Cascades on delete: when a watchlist is deleted, all its items are removed. |
| `instrument_token` | `INTEGER` | NO | -- | Zerodha instrument token. Used for WebSocket subscription and joining to `instruments`. |
| `exchange` | `exchange_enum` | NO | -- | Exchange of the instrument. Denormalized for display. |
| `tradingsymbol` | `VARCHAR(100)` | NO | -- | Trading symbol. Denormalized for display without joins. |
| `sort_order` | `INTEGER` | YES | `0` | Display order within the watchlist. Lower numbers appear first. Updated on drag-and-drop reorder. |
| `added_at` | `TIMESTAMPTZ` | YES | `NOW()` | When the instrument was added to this watchlist. |

#### Constraints and Validation Rules

- `(watchlist_id, instrument_token)` must be unique -- an instrument cannot appear twice in the same watchlist (enforced by `UNIQUE` constraint).
- Watchlist deletion cascades to items.
- `name` is required and must be non-empty.

---

### 3.10 portfolio_snapshots (TimescaleDB Hypertable)

**Purpose**: Periodic snapshots of portfolio value for equity curve visualization and performance tracking. Snapshots are taken at regular intervals (e.g., every 5 minutes during market hours) and at end-of-day. They capture the total portfolio value, cash balance, position value, and P&L metrics. This data powers the dashboard equity curve chart and the P&L analytics module.

**Row lifecycle**: Created periodically by a background job. Never updated or deleted. TimescaleDB compression reduces storage for older data.

**Estimated row count**: ~75 snapshots/day (every 5 min for 6.25 hours) x ~250 trading days/year = ~18,750 rows/year for overall portfolio. With per-strategy snapshots, multiply by number of active strategies.

**Hypertable configuration**: Partitioned by `timestamp` with a chunk interval of 1 month.

```sql
CREATE TABLE portfolio_snapshots (
  timestamp TIMESTAMPTZ NOT NULL,
  mode trade_mode_enum NOT NULL,
  strategy_id INTEGER,
  total_value DECIMAL(14,2) NOT NULL,
  cash DECIMAL(14,2),
  positions_value DECIMAL(14,2),
  day_pnl DECIMAL(12,2),
  unrealized_pnl DECIMAL(12,2),
  realized_pnl DECIMAL(12,2),

  PRIMARY KEY (timestamp, mode, COALESCE(strategy_id, 0))
);

SELECT create_hypertable('portfolio_snapshots', 'timestamp', chunk_time_interval => INTERVAL '1 month');
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `timestamp` | `TIMESTAMPTZ` | NO | -- | Snapshot time in UTC. Part of composite primary key. |
| `mode` | `trade_mode_enum` | NO | -- | `paper` or `live`. Snapshots are taken separately for each mode. Part of composite primary key. |
| `strategy_id` | `INTEGER` | YES | `NULL` | If non-NULL, this snapshot is for a specific strategy. If `NULL`, this is the overall portfolio snapshot (sum of all strategies). Part of composite primary key via `COALESCE(strategy_id, 0)`. |
| `total_value` | `DECIMAL(14,2)` | NO | -- | Total portfolio value = cash + positions_value. This is the Y-axis value on the equity curve chart. |
| `cash` | `DECIMAL(14,2)` | YES | `NULL` | Available cash balance. Decreases when positions are opened, increases when closed. |
| `positions_value` | `DECIMAL(14,2)` | YES | `NULL` | Market value of all open positions at the snapshot time. Calculated as sum of (current_price * quantity) for each position. |
| `day_pnl` | `DECIMAL(12,2)` | YES | `NULL` | Net P&L for the current trading day. Resets at start of each trading session. |
| `unrealized_pnl` | `DECIMAL(12,2)` | YES | `NULL` | Total unrealized P&L across all open positions at snapshot time. |
| `realized_pnl` | `DECIMAL(12,2)` | YES | `NULL` | Total realized P&L from closed trades during the current day. |

#### Compression Policy

```sql
ALTER TABLE portfolio_snapshots SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'mode,strategy_id',
  timescaledb.compress_orderby = 'timestamp DESC'
);

-- Compress chunks older than 90 days
SELECT add_compression_policy('portfolio_snapshots', INTERVAL '90 days');
```

#### Constraints and Validation Rules

- The composite primary key `(timestamp, mode, COALESCE(strategy_id, 0))` ensures no duplicate snapshots for the same moment, mode, and strategy.
- `total_value` is required and must be >= 0 (enforced by application layer).
- No foreign key on `strategy_id` (hypertable limitation and for performance).

---

### 3.11 auth_tokens

**Purpose**: Securely store broker authentication tokens. Tokens are encrypted at rest using AES-256-GCM encryption with a key derived from an application secret. This table handles the short-lived session tokens obtained after broker OAuth flows. Since Flattrade tokens expire daily and Zerodha tokens expire at the end of the trading day, this table is refreshed frequently.

**Row lifecycle**: Created after successful broker authentication. Marked `is_valid = false` when expired or invalidated. Old tokens are retained for audit but ignored by the application.

**Estimated row count**: 1-5 rows (one active token per broker, plus expired historical tokens).

```sql
CREATE TABLE auth_tokens (
  id SERIAL PRIMARY KEY,
  broker broker_enum NOT NULL,
  token_encrypted TEXT NOT NULL,
  token_metadata JSONB,
  is_valid BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Primary key. |
| `broker` | `broker_enum` | NO | -- | Which broker this token is for. `zerodha` or `flattrade`. |
| `token_encrypted` | `TEXT` | NO | -- | AES-256-GCM encrypted token string. The application decrypts this at runtime using the `APP_ENCRYPTION_KEY` environment variable. Never logged or exposed in API responses. For Flattrade: contains the `susertoken`. For Zerodha: contains the `access_token`. |
| `token_metadata` | `JSONB` | YES | `NULL` | Non-sensitive metadata about the token. Structure: `{ "user_id": "AB1234", "login_time": "2024-01-15T09:00:00Z", "exchange_segments": ["NSE", "NFO"] }`. Does NOT contain the token itself. |
| `is_valid` | `BOOLEAN` | YES | `true` | Whether this token is currently usable. Set to `false` when the token expires, is explicitly invalidated, or when a new token replaces it. The application only uses tokens where `is_valid = true`. |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | When the token was obtained. |
| `expires_at` | `TIMESTAMPTZ` | YES | `NULL` | Expected expiration time. For Flattrade: end of trading day (~3:30 PM IST). For Zerodha: end of day (~6:00 AM next day). The application proactively invalidates tokens past this time. |
| `last_used_at` | `TIMESTAMPTZ` | YES | `NULL` | Last time this token was used for an API call. Updated periodically (not on every single call, to reduce write load). |

#### Indexes

```sql
-- Look up valid token for a specific broker
CREATE INDEX idx_auth_tokens_broker ON auth_tokens(broker, is_valid);
```

#### Constraints and Validation Rules

- `token_encrypted` must be non-empty (enforced by `NOT NULL`).
- At most one token per broker should have `is_valid = true` at any time (enforced by application layer; when a new token is created, previous tokens for the same broker are marked `is_valid = false`).
- The encryption key is never stored in the database.

#### Security Considerations

- Tokens are encrypted at the application layer before insertion.
- The `APP_ENCRYPTION_KEY` must be set as an environment variable; the application refuses to start without it.
- Decrypted tokens are held in memory only for the duration of the API call.
- Database backups contain only encrypted tokens.
- The `token_metadata` field must NEVER contain the raw token or any derivative of it.

---

### 3.12 settings

**Purpose**: Key-value store for all application configuration settings. Provides a simple, flexible way to store and retrieve application preferences, trading defaults, risk limits, and UI configuration without dedicated tables for each setting category.

**Row lifecycle**: Seeded on first application startup with default values. Updated when the user changes settings in the Settings UI. Never deleted (settings persist across reinstalls if the database is retained).

**Estimated row count**: 15-30 rows.

```sql
CREATE TABLE settings (
  key VARCHAR(200) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `key` | `VARCHAR(200)` | NO | -- | Unique setting key using dot-notation namespacing. Examples: `"trading.default_exchange"`, `"risk.max_daily_loss"`, `"theme.mode"`. The primary key. |
| `value` | `JSONB` | NO | -- | Setting value as JSON. Can be any JSON type: string, number, boolean, object, or array. The application layer knows the expected type for each key. Examples: `"NSE"` (string), `5000` (number), `true` (boolean), `{ "brokerage": 20, "stt_delivery": 0.001 }` (object). |
| `updated_at` | `TIMESTAMPTZ` | YES | `NOW()` | Last time this setting was modified. |

#### Default Seed Data

The following settings are seeded on first application startup:

| Key | Default Value | Description |
|---|---|---|
| `trading.default_exchange` | `"NSE"` | Default exchange for new strategies and orders |
| `trading.default_product` | `"MIS"` | Default product type for new orders |
| `trading.commission_model` | `{ "brokerage_per_order": 20, "stt_delivery_pct": 0.1, "stt_intraday_pct": 0.025, "stt_futures_pct": 0.02, "stt_options_sell_pct": 0.125, "exchange_txn_pct": 0.00325, "sebi_charges_pct": 0.0001, "stamp_duty_buy_pct": 0.003, "gst_pct": 18 }` | Indian market fee structure for P&L calculations. Values in percentage unless noted. GST is applied on brokerage + exchange charges. |
| `trading.slippage_bps` | `5` | Default slippage assumption in basis points for backtests |
| `risk.max_daily_loss` | `5000` | Maximum allowed daily loss in INR. System pauses all strategies if this is breached. |
| `risk.max_capital_per_trade` | `50000` | Maximum capital deployed per single trade in INR |
| `risk.max_open_positions` | `5` | Maximum number of simultaneous open positions across all strategies |
| `notifications.sound_enabled` | `true` | Play sound on order fills, alerts |
| `notifications.desktop_enabled` | `true` | Show desktop notifications for trade events |
| `theme.mode` | `"dark"` | UI theme: `"dark"` or `"light"` |
| `zerodha.user_id` | `""` | Zerodha Kite Connect user ID |
| `flattrade.client_id` | `""` | Flattrade client ID |
| `flattrade.api_key` | `""` | Flattrade API key (non-secret; the secret is stored encrypted in auth_tokens) |

#### Constraints and Validation Rules

- `key` is the primary key, must be unique.
- `value` must be valid JSON (enforced by PostgreSQL's `JSONB` type).
- Application layer validates value types and ranges when settings are updated via the API.
- Sensitive values (API secrets, passwords) must NOT be stored in this table; use `auth_tokens` for encrypted secrets.

---

### 3.13 data_fetch_jobs

**Purpose**: Track and manage historical data download jobs. When a user requests historical candle data for an instrument (via the Historical Data Manager), a job row is created to track the download progress. The data fetch service picks up pending jobs, downloads candle data from the broker API in date-range chunks, and inserts into the `candles` table.

**Row lifecycle**: Created when a fetch is requested. Updated during download (status, progress, counts). Marked completed or failed when done. Old completed jobs are retained for reference.

**Estimated row count**: Tens to hundreds, depending on how many instruments have been fetched.

```sql
CREATE TABLE data_fetch_jobs (
  id SERIAL PRIMARY KEY,
  instrument_token INTEGER NOT NULL,
  tradingsymbol VARCHAR(100),
  exchange exchange_enum NOT NULL,

  from_date DATE NOT NULL,
  to_date DATE NOT NULL,
  interval candle_interval_enum DEFAULT '1m',

  status fetch_status_enum DEFAULT 'pending',
  progress INTEGER DEFAULT 0,
  total_candles INTEGER,
  fetched_candles INTEGER DEFAULT 0,
  error_message TEXT,

  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Primary key. |
| `instrument_token` | `INTEGER` | NO | -- | Zerodha instrument token for the instrument being fetched. Not a foreign key (the instrument_token is the Zerodha token, not the instruments table PK). |
| `tradingsymbol` | `VARCHAR(100)` | YES | `NULL` | Trading symbol. Stored for display in the job queue UI. |
| `exchange` | `exchange_enum` | NO | -- | Exchange of the instrument. Required by the Kite Historical Data API. |
| `from_date` | `DATE` | NO | -- | Start date of the data range to fetch (inclusive). |
| `to_date` | `DATE` | NO | -- | End date of the data range to fetch (inclusive). |
| `interval` | `candle_interval_enum` | YES | `'1m'` | Candle interval to fetch. Usually `1m` for backtesting purposes. `1d` for daily data. |
| `status` | `fetch_status_enum` | YES | `'pending'` | Current job status. See enum definition in Section 2.12. |
| `progress` | `INTEGER` | YES | `0` | Download progress as percentage (0-100). Calculated as: `(fetched_candles / total_candles) * 100` or `(days_fetched / total_days) * 100`. Drives the progress bar in the UI. |
| `total_candles` | `INTEGER` | YES | `NULL` | Estimated total candle count for the job. May be calculated upfront or updated as fetching progresses. |
| `fetched_candles` | `INTEGER` | YES | `0` | Number of candles actually inserted so far. Updated periodically during the fetch. |
| `error_message` | `TEXT` | YES | `NULL` | Error description if the job failed. Example: `"Rate limit exceeded"`, `"No data available for date range"`, `"Network timeout"`. |
| `started_at` | `TIMESTAMPTZ` | YES | `NULL` | When the fetch service began processing this job. |
| `completed_at` | `TIMESTAMPTZ` | YES | `NULL` | When the job finished (success or failure). |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | When the job was queued. |

#### Indexes

```sql
-- Find pending/running jobs for the fetch service
CREATE INDEX idx_fetch_jobs_status ON data_fetch_jobs(status);

-- Find jobs for a specific instrument
CREATE INDEX idx_fetch_jobs_token ON data_fetch_jobs(instrument_token);
```

#### Constraints and Validation Rules

- `from_date <= to_date` (enforced by application layer).
- `progress` between 0 and 100 (enforced by application layer).
- `fetched_candles >= 0` (enforced by application layer).
- The fetch service processes one job at a time (concurrency managed by application layer).
- Duplicate jobs for the same instrument and overlapping date ranges are prevented by the application layer (not by DB constraints).

---

### 3.14 ai_conversations

**Purpose**: Persist Claude AI assistant chat history. Each row represents a conversation thread. Conversations can be general (no context) or contextual (attached to a specific strategy, backtest, or market analysis). Storing conversations allows users to resume previous chats and maintains context across sessions.

**Row lifecycle**: Created when a new conversation is started. Updated on every message (the `messages` JSONB array grows). Never deleted automatically; user can delete conversations manually.

**Estimated row count**: Tens to hundreds over time.

```sql
CREATE TABLE ai_conversations (
  id SERIAL PRIMARY KEY,
  title VARCHAR(500),
  context_type VARCHAR(50),
  context_id INTEGER,
  messages JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `SERIAL` | NO | auto-increment | Primary key. |
| `title` | `VARCHAR(500)` | YES | `NULL` | Conversation title. Auto-generated from the first message or set by the user. Example: `"Help with RSI strategy"`, `"Analyze NIFTY backtest results"`. |
| `context_type` | `VARCHAR(50)` | YES | `NULL` | Type of context this conversation is attached to. Values: `"general"` (no specific context), `"strategy_review"` (reviewing strategy code), `"backtest_analysis"` (analyzing backtest results), `"market_analysis"` (discussing market conditions). `NULL` treated as `"general"`. |
| `context_id` | `INTEGER` | YES | `NULL` | ID of the related entity. If `context_type = "strategy_review"`, this is a `strategies.id`. If `context_type = "backtest_analysis"`, this is a `backtests.id`. `NULL` for general conversations. Not a foreign key (generic reference). |
| `messages` | `JSONB` | NO | `'[]'` | Array of conversation messages in chronological order. Each message: `{ "role": "user" | "assistant" | "system", "content": "message text", "timestamp": "2024-01-15T09:30:00Z" }`. The array grows with each exchange. |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | When the conversation was started. |
| `updated_at` | `TIMESTAMPTZ` | YES | `NOW()` | Last time a message was added to the conversation. |

#### Constraints and Validation Rules

- `messages` must be a valid JSON array (enforced by PostgreSQL JSONB).
- Each message object in the array must have `role` and `content` fields (enforced by application layer).
- `context_id` should reference a valid entity when `context_type` is set (enforced by application layer, not by FK).

---

### 3.15 audit_log

**Purpose**: System-wide audit trail for debugging, operational monitoring, and post-mortem analysis. Records significant events across all subsystems: order placements, strategy state changes, authentication events, errors, and system lifecycle events. This is a write-heavy, append-only table optimized for time-range queries.

**Row lifecycle**: Created whenever a significant event occurs. Never updated. Retained for 1 year, then archived or deleted by a cleanup job.

**Estimated row count**: Hundreds to thousands per day, depending on trading activity. Could reach millions per year.

```sql
CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  category VARCHAR(50) NOT NULL,
  action VARCHAR(100) NOT NULL,
  details JSONB,
  severity VARCHAR(20) DEFAULT 'info'
);
```

#### Column Details

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `BIGSERIAL` | NO | auto-increment | Primary key. `BIGSERIAL` (8-byte integer) to accommodate potentially millions of rows over the application's lifetime. |
| `timestamp` | `TIMESTAMPTZ` | YES | `NOW()` | When the event occurred. The primary query dimension. |
| `category` | `VARCHAR(50)` | NO | -- | Event category for filtering. Standard values: `"order"` (order lifecycle events), `"strategy"` (strategy state changes), `"auth"` (broker authentication), `"system"` (application startup/shutdown, config changes), `"error"` (unhandled errors, failures), `"data"` (data fetch events), `"trade"` (trade open/close). |
| `action` | `VARCHAR(100)` | NO | -- | Specific action within the category using dot notation. Examples: `"order.placed"`, `"order.filled"`, `"order.rejected"`, `"strategy.started"`, `"strategy.stopped"`, `"strategy.error"`, `"auth.login"`, `"auth.token_expired"`, `"system.startup"`, `"system.shutdown"`, `"data.fetch_started"`, `"data.fetch_completed"`, `"trade.opened"`, `"trade.closed"`. |
| `details` | `JSONB` | YES | `NULL` | Context-specific event details. Structure varies by action. Examples: For `order.placed`: `{ "order_id": 123, "strategy_id": 5, "tradingsymbol": "NIFTY24JAN24000CE", "side": "BUY", "quantity": 50 }`. For `strategy.error`: `{ "strategy_id": 5, "error": "TypeError: cannot read property...", "stack": "..." }`. For `auth.login`: `{ "broker": "flattrade", "user_id": "AB1234" }`. |
| `severity` | `VARCHAR(20)` | YES | `'info'` | Log severity level. Values: `"info"` (normal operations), `"warn"` (unusual but non-critical events), `"error"` (failures requiring attention). Used for filtering and alerting. |

#### Indexes

```sql
-- Time-range queries: "show all events from last hour"
CREATE INDEX idx_audit_log_time ON audit_log(timestamp DESC);

-- Category + time filter: "show all order events from today"
CREATE INDEX idx_audit_log_category ON audit_log(category, timestamp DESC);
```

#### Constraints and Validation Rules

- `category` and `action` are required (enforced by `NOT NULL`).
- `severity` should be one of `info`, `warn`, `error` (enforced by application layer).
- No foreign keys (the audit log is intentionally decoupled from other tables for performance and resilience).
- Write-optimized: no unnecessary indexes beyond the two above.

#### Data Retention

- Rows older than 1 year are eligible for deletion or archival.
- A periodic cleanup job (daily cron or TimescaleDB policy) removes or archives old rows.
- Archival strategy: export to compressed JSON files before deletion, or move to a separate `audit_log_archive` table.

---

## 4. Relationships Diagram

```
                                    ┌──────────────────┐
                                    │   instruments     │
                                    │   (master list)   │
                                    └────────┬─────────┘
                                             │
                            ┌────────────────┼────────────────────┐
                            │ FK (id)        │ logical ref        │ logical ref
                            │                │ (instrument_token)  │ (instrument_token)
                            ▼                ▼                    ▼
                    ┌───────────────┐ ┌─────────────┐    ┌───────────────────┐
                    │  strategies   │ │   candles    │    │ data_fetch_jobs   │
                    │ (definitions) │ │ (hypertable) │    │ (download queue)  │
                    └───┬───┬───┬──┘ └─────────────┘    └───────────────────┘
                        │   │   │
            ┌───────────┘   │   └───────────┐
            │ FK            │ FK            │ FK
            ▼               ▼               ▼
    ┌──────────────┐ ┌───────────┐ ┌────────────┐
    │  strategy_   │ │ backtests │ │ positions  │
    │  versions    │ │ (runs)    │ │ (current)  │
    │ (history)    │ └─────┬─────┘ └────────────┘
    └──────────────┘       │
                           │ FK
                           ▼
                    ┌─────────────┐
                    │   trades    │◄──── strategy_id FK
                    │ (all modes) │
                    └──────┬──────┘
                           │
                           │ FK (trade_id)
                           ▼
                    ┌─────────────┐
                    │   orders    │◄──── strategy_id FK
                    │ (paper/live)│
                    └─────────────┘


    ┌──────────────┐     ┌────────────────────┐
    │  watchlists  │────►│  watchlist_items    │
    │              │ FK  │  (instrument refs)  │
    └──────────────┘     └────────────────────┘

    ┌──────────────────────┐   ┌──────────────┐   ┌──────────────┐
    │ portfolio_snapshots  │   │  auth_tokens  │   │   settings   │
    │ (hypertable)         │   │  (encrypted)  │   │  (key-value) │
    └──────────────────────┘   └──────────────┘   └──────────────┘

    ┌──────────────────────┐   ┌──────────────┐
    │  ai_conversations    │   │  audit_log   │
    │  (chat history)      │   │  (events)    │
    └──────────────────────┘   └──────────────┘
```

### Key Foreign Key Relationships

| From Table | Column | To Table | Column | On Delete | Description |
|---|---|---|---|---|---|
| `strategies` | `instrument_token` | `instruments` | `id` | RESTRICT | Binds a strategy to its primary trading instrument |
| `strategy_versions` | `strategy_id` | `strategies` | `id` | CASCADE | Version history belongs to a strategy; deleted with it |
| `backtests` | `strategy_id` | `strategies` | `id` | CASCADE | Backtest runs belong to a strategy; deleted with it |
| `trades` | `strategy_id` | `strategies` | `id` | SET NULL / RESTRICT | Trades reference their originating strategy; preserved if strategy deleted |
| `trades` | `backtest_id` | `backtests` | `id` | SET NULL / RESTRICT | Backtest trades link to their run |
| `orders` | `strategy_id` | `strategies` | `id` | SET NULL / RESTRICT | Orders reference their originating strategy |
| `orders` | `trade_id` | `trades` | `id` | SET NULL / RESTRICT | Orders link to their parent trade |
| `positions` | `strategy_id` | `strategies` | `id` | SET NULL / RESTRICT | Open positions reference their strategy |
| `watchlist_items` | `watchlist_id` | `watchlists` | `id` | CASCADE | Items deleted when watchlist is deleted |

### Logical (Non-FK) References

| From Table | Column | To Table | Column | Description |
|---|---|---|---|---|
| `candles` | `instrument_token` | `instruments` | `instrument_token` | No FK on hypertables; enforced by app logic |
| `portfolio_snapshots` | `strategy_id` | `strategies` | `id` | No FK on hypertables; enforced by app logic |
| `data_fetch_jobs` | `instrument_token` | `instruments` | `instrument_token` | Logical reference for job-to-instrument mapping |
| `watchlist_items` | `instrument_token` | `instruments` | `instrument_token` | Logical reference for display and WebSocket subscriptions |
| `positions` | `instrument_token` | `instruments` | `instrument_token` | Logical reference for tick matching |
| `trades` | `instrument_token` | `instruments` | `instrument_token` | Logical reference for instrument metadata |
| `ai_conversations` | `context_id` | `strategies` / `backtests` | `id` | Polymorphic reference based on `context_type` |
| `backtests` | `strategy_version` | `strategy_versions` | `(strategy_id, version)` | Records which version was backtested |

---

## 5. Migration Strategy

### 5.1 Tooling

- **Drizzle Kit** (`drizzle-kit`) generates SQL migration files from schema changes.
- Schema source of truth: TypeScript files in `src/db/schema/` using Drizzle's `pgTable`, `pgEnum`, and related functions.
- Migration output directory: `db/migrations/`.

### 5.2 Migration File Format

Each migration is a timestamped SQL file:

```
db/migrations/
  0000_initial_schema.sql
  0001_add_strategy_tags.sql
  0002_add_candles_compression.sql
  ...
```

Drizzle Kit generates these automatically when running:

```bash
npx drizzle-kit generate
```

### 5.3 Migration Execution

- **Development**: Migrations run automatically on application startup via `drizzle-orm/node-postgres` migrate function. This ensures the database schema is always up to date during development.
- **Production**: Migrations are run explicitly before deployment via `npx drizzle-kit migrate` or as part of a deployment script.

### 5.4 Initial Migration

The initial migration creates:
1. All enum types (Section 2).
2. All tables with columns, constraints, and defaults (Section 3).
3. All indexes.
4. TimescaleDB hypertable conversions for `candles` and `portfolio_snapshots`.
5. TimescaleDB compression policies.
6. Seed data for `settings` table (default settings from Section 3.12).
7. An initial "Default" watchlist.

### 5.5 TimescaleDB-Specific DDL

Since Drizzle ORM does not natively support TimescaleDB functions, the following are executed as raw SQL in migrations:

```sql
-- Hypertable creation
SELECT create_hypertable('candles', 'timestamp', chunk_time_interval => INTERVAL '1 week');
SELECT create_hypertable('portfolio_snapshots', 'timestamp', chunk_time_interval => INTERVAL '1 month');

-- Compression policies
ALTER TABLE candles SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'instrument_token,interval',
  timescaledb.compress_orderby = 'timestamp DESC'
);
SELECT add_compression_policy('candles', INTERVAL '30 days');

ALTER TABLE portfolio_snapshots SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'mode,strategy_id',
  timescaledb.compress_orderby = 'timestamp DESC'
);
SELECT add_compression_policy('portfolio_snapshots', INTERVAL '90 days');
```

### 5.6 Seed Data

Run after the initial migration:

```sql
-- Default settings
INSERT INTO settings (key, value) VALUES
  ('trading.default_exchange', '"NSE"'),
  ('trading.default_product', '"MIS"'),
  ('trading.commission_model', '{"brokerage_per_order":20,"stt_delivery_pct":0.1,"stt_intraday_pct":0.025,"stt_futures_pct":0.02,"stt_options_sell_pct":0.125,"exchange_txn_pct":0.00325,"sebi_charges_pct":0.0001,"stamp_duty_buy_pct":0.003,"gst_pct":18}'),
  ('trading.slippage_bps', '5'),
  ('risk.max_daily_loss', '5000'),
  ('risk.max_capital_per_trade', '50000'),
  ('risk.max_open_positions', '5'),
  ('notifications.sound_enabled', 'true'),
  ('notifications.desktop_enabled', 'true'),
  ('theme.mode', '"dark"'),
  ('zerodha.user_id', '""'),
  ('flattrade.client_id', '""'),
  ('flattrade.api_key', '""')
ON CONFLICT (key) DO NOTHING;

-- Default watchlist
INSERT INTO watchlists (name, sort_order) VALUES ('Default', 0)
ON CONFLICT DO NOTHING;
```

### 5.7 Rolling Back Migrations

- Drizzle Kit does not auto-generate down migrations. For rollback scenarios:
  - Write manual rollback SQL if needed.
  - In development, it is acceptable to drop and recreate the database.
  - In production-like environments, always test migrations on a copy of the database first.

---

## 6. Data Retention Policies

### 6.1 Candles (1-minute)

- **Retention**: Indefinite. All historical candle data is retained permanently.
- **Compression**: Chunks older than 30 days are automatically compressed by TimescaleDB. Compression ratio is typically 10-20x for OHLCV data.
- **Decompression**: Transparent to queries. No application code changes needed to read compressed data.
- **Estimated storage**: ~140 million rows (200 instruments, 5 years) = ~15 GB uncompressed, ~1.5 GB compressed.

### 6.2 Trades

- **Retention**: Indefinite. All trade records (backtest, paper, live) are retained permanently.
- **Rationale**: Trades are essential for P&L reporting, tax calculations, and performance analysis. They represent a relatively small data volume.
- **Estimated storage**: < 1 GB even with millions of backtest trades.

### 6.3 Orders

- **Retention**: Indefinite. All order records are retained permanently.
- **Rationale**: Orders provide the full audit trail for trade reconstruction and broker dispute resolution.
- **Estimated storage**: < 500 MB.

### 6.4 Portfolio Snapshots

- **Retention**: Indefinite. All snapshots are retained permanently.
- **Compression**: Chunks older than 90 days are automatically compressed.
- **Estimated storage**: ~20,000 rows/year uncompressed = negligible.

### 6.5 Audit Log

- **Retention**: 1 year.
- **Cleanup**: A scheduled job runs weekly to delete audit_log entries older than 1 year.
- **Archive option**: Before deletion, rows can be exported to compressed JSON files in a designated archive directory.
- **Implementation**:

```sql
-- Weekly cleanup (run by application cron or pg_cron)
DELETE FROM audit_log WHERE timestamp < NOW() - INTERVAL '1 year';
```

### 6.6 AI Conversations

- **Retention**: Indefinite. Users may manually delete conversations.
- **Estimated storage**: < 100 MB even with extensive usage.

### 6.7 Strategy Versions

- **Retention**: Indefinite, cascade-deleted with their parent strategy.
- **Rationale**: Version history is small and essential for diffing and rollback.

### 6.8 Data Fetch Jobs

- **Retention**: Indefinite. Completed and failed jobs are retained for reference.
- **Estimated storage**: Negligible (tens to hundreds of rows).

### 6.9 Auth Tokens

- **Retention**: Indefinite. Expired tokens are marked `is_valid = false` but retained.
- **Optional cleanup**: Tokens older than 90 days with `is_valid = false` can be pruned.

---

## 7. Performance Considerations

### 7.1 Candles Table

The `candles` table is the performance-critical table. Key optimizations:

- **Hypertable partitioning** by time ensures queries only scan relevant weekly chunks.
- **Compression** dramatically reduces I/O for historical queries.
- **Segment-by compression** on `(instrument_token, interval)` ensures decompression is targeted.
- **Covering indexes** on `(instrument_token, timestamp DESC)` and `(interval, instrument_token, timestamp DESC)` avoid table lookups for common query patterns.
- **Bulk inserts** use `COPY` or multi-value `INSERT` for historical data loading.
- **Connection pooling** via the application (Drizzle + node-postgres pool) prevents connection exhaustion.

### 7.2 Concurrent Access

- Real-time price updates to `positions` use optimistic locking (no explicit row locks).
- Portfolio snapshot writes do not conflict with reads (append-only hypertable).
- Backtest trades are bulk-inserted after the run completes, avoiding row-level contention.

### 7.3 Index Strategy

- Partial indexes (e.g., `WHERE status = 'open'`, `WHERE broker_order_id IS NOT NULL`) keep index size small for high-selectivity queries.
- No over-indexing on write-heavy tables (`audit_log` has only 2 indexes).
- JSONB columns are not indexed (queries on JSONB fields are infrequent and scan small result sets).

---

## 8. Drizzle Schema File Organization

The Drizzle schema TypeScript files are organized as follows:

```
src/db/
  schema/
    enums.ts              -- All PostgreSQL enum type definitions
    instruments.ts        -- instruments table
    candles.ts            -- candles table (with raw SQL for hypertable)
    strategies.ts         -- strategies table
    strategy-versions.ts  -- strategy_versions table
    backtests.ts          -- backtests table
    trades.ts             -- trades table
    orders.ts             -- orders table
    positions.ts          -- positions table
    watchlists.ts         -- watchlists and watchlist_items tables
    portfolio-snapshots.ts -- portfolio_snapshots table (with raw SQL for hypertable)
    auth-tokens.ts        -- auth_tokens table
    settings.ts           -- settings table
    data-fetch-jobs.ts    -- data_fetch_jobs table
    ai-conversations.ts   -- ai_conversations table
    audit-log.ts          -- audit_log table
    index.ts              -- Re-exports all tables and enums
  migrations/
    ... (generated SQL files)
  migrate.ts              -- Migration runner
  client.ts               -- Database connection setup (pg Pool + Drizzle)
  seed.ts                 -- Seed data script
```

Each schema file exports the Drizzle table definition and any related TypeScript types (insert/select types). The `index.ts` barrel file re-exports everything for convenient imports throughout the application.
