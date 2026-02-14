-- Fortune Theorem - Initial Schema Migration
-- Database: TimescaleDB (PostgreSQL 16 + TimescaleDB 2.x)

-- ============================================================================
-- 1. Enable TimescaleDB Extension
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;

-- ============================================================================
-- 2. Enum Types
-- ============================================================================
CREATE TYPE exchange_enum AS ENUM ('NSE', 'NFO', 'BSE', 'MCX', 'CDS');
CREATE TYPE segment_enum AS ENUM ('equity', 'futures', 'options');
CREATE TYPE instrument_type_enum AS ENUM ('EQ', 'FUT', 'CE', 'PE', 'IDX');
CREATE TYPE order_side_enum AS ENUM ('BUY', 'SELL');
CREATE TYPE order_type_enum AS ENUM ('MARKET', 'LIMIT', 'SL-LIMIT', 'SL-MARKET');
CREATE TYPE product_type_enum AS ENUM ('CNC', 'MIS', 'NRML', 'BO', 'CO');
CREATE TYPE order_status_enum AS ENUM ('PENDING', 'OPEN', 'COMPLETE', 'CANCELLED', 'REJECTED', 'TRIGGER_PENDING', 'PARTIAL');
CREATE TYPE trade_mode_enum AS ENUM ('backtest', 'paper', 'live');
CREATE TYPE strategy_type_enum AS ENUM ('visual', 'code', 'ai');
CREATE TYPE strategy_status_enum AS ENUM ('draft', 'ready', 'running', 'stopped', 'error');
CREATE TYPE broker_enum AS ENUM ('zerodha', 'flattrade');
CREATE TYPE fetch_status_enum AS ENUM ('pending', 'running', 'completed', 'failed');
CREATE TYPE candle_interval_enum AS ENUM ('1m', '3m', '5m', '10m', '15m', '30m', '1h', '1d');

-- ============================================================================
-- 3. Tables
-- ============================================================================

-- 3.1 instruments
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
  flattrade_tsym VARCHAR(100),
  flattrade_token VARCHAR(50),
  is_active BOOLEAN DEFAULT true,
  fetch_historical BOOLEAN DEFAULT false,
  fetch_from DATE,
  fetch_to DATE,
  last_fetched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_instruments_exchange ON instruments(exchange);
CREATE INDEX idx_instruments_segment ON instruments(segment);
CREATE INDEX idx_instruments_tradingsymbol ON instruments(tradingsymbol);
CREATE INDEX idx_instruments_token ON instruments(instrument_token);
CREATE INDEX idx_instruments_expiry ON instruments(expiry) WHERE expiry IS NOT NULL;
CREATE UNIQUE INDEX idx_instruments_exchange_symbol ON instruments(exchange, tradingsymbol);

-- 3.2 candles (hypertable)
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

SELECT create_hypertable('candles', 'timestamp', chunk_time_interval => INTERVAL '1 week');

CREATE INDEX idx_candles_token_time ON candles(instrument_token, timestamp DESC);
CREATE INDEX idx_candles_interval ON candles(interval, instrument_token, timestamp DESC);

-- 3.3 strategies
CREATE TABLE strategies (
  id SERIAL PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  description TEXT,
  type strategy_type_enum NOT NULL DEFAULT 'code',
  code TEXT,
  visual_definition JSONB,
  parameters_schema JSONB,
  parameters_values JSONB,
  instrument_token INTEGER REFERENCES instruments(id),
  exchange exchange_enum,
  tradingsymbol VARCHAR(100),
  folder VARCHAR(200) DEFAULT 'default',
  tags TEXT[],
  status strategy_status_enum DEFAULT 'draft',
  is_enabled BOOLEAN DEFAULT false,
  capital_allocated DECIMAL(14,2),
  max_positions INTEGER DEFAULT 1,
  product_type product_type_enum DEFAULT 'MIS',
  current_mode trade_mode_enum,
  version INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_strategies_status ON strategies(status);
CREATE INDEX idx_strategies_folder ON strategies(folder);

-- 3.4 strategy_versions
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

CREATE INDEX idx_strategy_versions_sid ON strategy_versions(strategy_id, version DESC);

-- 3.5 backtests
CREATE TABLE backtests (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
  strategy_version INTEGER,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  initial_capital DECIMAL(14,2) NOT NULL DEFAULT 100000,
  candle_interval candle_interval_enum DEFAULT '1m',
  slippage_bps DECIMAL(6,2) DEFAULT 5,
  commission_model JSONB,
  results JSONB,
  equity_curve JSONB,
  status fetch_status_enum DEFAULT 'pending',
  progress INTEGER DEFAULT 0,
  error_message TEXT,
  total_trades INTEGER,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_backtests_strategy ON backtests(strategy_id, created_at DESC);

-- 3.6 trades
CREATE TABLE trades (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER REFERENCES strategies(id),
  backtest_id INTEGER REFERENCES backtests(id),
  mode trade_mode_enum NOT NULL,
  instrument_token INTEGER,
  exchange exchange_enum NOT NULL,
  tradingsymbol VARCHAR(100) NOT NULL,
  side order_side_enum NOT NULL,
  quantity INTEGER NOT NULL,
  entry_price DECIMAL(12,2) NOT NULL,
  exit_price DECIMAL(12,2),
  entry_time TIMESTAMPTZ NOT NULL,
  exit_time TIMESTAMPTZ,
  pnl DECIMAL(12,2),
  pnl_percentage DECIMAL(8,4),
  gross_pnl DECIMAL(12,2),
  fees DECIMAL(12,2) DEFAULT 0,
  fees_breakdown JSONB,
  entry_order_type order_type_enum,
  exit_order_type order_type_enum,
  product_type product_type_enum,
  status VARCHAR(20) DEFAULT 'open',
  exit_reason VARCHAR(50),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_trades_strategy ON trades(strategy_id, entry_time DESC);
CREATE INDEX idx_trades_mode ON trades(mode, entry_time DESC);
CREATE INDEX idx_trades_backtest ON trades(backtest_id) WHERE backtest_id IS NOT NULL;
CREATE INDEX idx_trades_status ON trades(status) WHERE status = 'open';

-- 3.7 orders
CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER REFERENCES strategies(id),
  trade_id INTEGER REFERENCES trades(id),
  mode trade_mode_enum NOT NULL,
  exchange exchange_enum NOT NULL,
  tradingsymbol VARCHAR(100) NOT NULL,
  side order_side_enum NOT NULL,
  order_type order_type_enum NOT NULL,
  product_type product_type_enum NOT NULL,
  quantity INTEGER NOT NULL,
  filled_quantity INTEGER DEFAULT 0,
  price DECIMAL(12,2),
  trigger_price DECIMAL(12,2),
  average_price DECIMAL(12,2),
  target_price DECIMAL(12,2),
  stoploss_price DECIMAL(12,2),
  trailing_stoploss DECIMAL(12,2),
  status order_status_enum DEFAULT 'PENDING',
  rejection_reason TEXT,
  broker_order_id VARCHAR(100),
  broker_response JSONB,
  placed_at TIMESTAMPTZ DEFAULT NOW(),
  filled_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_orders_strategy ON orders(strategy_id, placed_at DESC);
CREATE INDEX idx_orders_status ON orders(status) WHERE status IN ('PENDING', 'OPEN', 'TRIGGER_PENDING');
CREATE INDEX idx_orders_broker ON orders(broker_order_id) WHERE broker_order_id IS NOT NULL;

-- 3.8 positions
CREATE TABLE positions (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER REFERENCES strategies(id),
  mode trade_mode_enum NOT NULL,
  exchange exchange_enum NOT NULL,
  tradingsymbol VARCHAR(100) NOT NULL,
  instrument_token INTEGER,
  side order_side_enum NOT NULL,
  quantity INTEGER NOT NULL,
  average_entry_price DECIMAL(12,2) NOT NULL,
  product_type product_type_enum NOT NULL,
  current_price DECIMAL(12,2),
  unrealized_pnl DECIMAL(12,2),
  opened_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_positions_strategy ON positions(strategy_id);
CREATE INDEX idx_positions_mode ON positions(mode);

-- 3.9 watchlists
CREATE TABLE watchlists (
  id SERIAL PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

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

-- 3.10 portfolio_snapshots (hypertable)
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
  PRIMARY KEY (timestamp, mode)
);

SELECT create_hypertable('portfolio_snapshots', 'timestamp', chunk_time_interval => INTERVAL '1 month');

CREATE UNIQUE INDEX idx_portfolio_snapshots_unique
  ON portfolio_snapshots (timestamp, mode, COALESCE(strategy_id, 0));

-- 3.11 auth_tokens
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

CREATE INDEX idx_auth_tokens_broker ON auth_tokens(broker, is_valid);

-- 3.12 settings
CREATE TABLE settings (
  key VARCHAR(200) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3.13 data_fetch_jobs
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

CREATE INDEX idx_fetch_jobs_status ON data_fetch_jobs(status);
CREATE INDEX idx_fetch_jobs_token ON data_fetch_jobs(instrument_token);

-- 3.14 ai_conversations
CREATE TABLE ai_conversations (
  id SERIAL PRIMARY KEY,
  title VARCHAR(500),
  context_type VARCHAR(50),
  context_id INTEGER,
  messages JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3.15 audit_log
CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  category VARCHAR(50) NOT NULL,
  action VARCHAR(100) NOT NULL,
  details JSONB,
  severity VARCHAR(20) DEFAULT 'info'
);

CREATE INDEX idx_audit_log_time ON audit_log(timestamp DESC);
CREATE INDEX idx_audit_log_category ON audit_log(category, timestamp DESC);

-- ============================================================================
-- 4. Compression Policies
-- ============================================================================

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

-- ============================================================================
-- 5. Continuous Aggregates
-- ============================================================================

-- 5-minute candles
CREATE MATERIALIZED VIEW candles_5m
WITH (timescaledb.continuous) AS
SELECT
  instrument_token,
  time_bucket('5 minutes', timestamp) AS timestamp,
  first(open, timestamp) AS open,
  max(high) AS high,
  min(low) AS low,
  last(close, timestamp) AS close,
  sum(volume) AS volume,
  last(oi, timestamp) AS oi
FROM candles
WHERE interval = '1m'
GROUP BY instrument_token, time_bucket('5 minutes', timestamp)
WITH NO DATA;

-- 15-minute candles
CREATE MATERIALIZED VIEW candles_15m
WITH (timescaledb.continuous) AS
SELECT
  instrument_token,
  time_bucket('15 minutes', timestamp) AS timestamp,
  first(open, timestamp) AS open,
  max(high) AS high,
  min(low) AS low,
  last(close, timestamp) AS close,
  sum(volume) AS volume,
  last(oi, timestamp) AS oi
FROM candles
WHERE interval = '1m'
GROUP BY instrument_token, time_bucket('15 minutes', timestamp)
WITH NO DATA;

-- 1-hour candles
CREATE MATERIALIZED VIEW candles_1h
WITH (timescaledb.continuous) AS
SELECT
  instrument_token,
  time_bucket('1 hour', timestamp) AS timestamp,
  first(open, timestamp) AS open,
  max(high) AS high,
  min(low) AS low,
  last(close, timestamp) AS close,
  sum(volume) AS volume,
  last(oi, timestamp) AS oi
FROM candles
WHERE interval = '1m'
GROUP BY instrument_token, time_bucket('1 hour', timestamp)
WITH NO DATA;

-- Daily candles
CREATE MATERIALIZED VIEW candles_1d
WITH (timescaledb.continuous) AS
SELECT
  instrument_token,
  time_bucket('1 day', timestamp) AS timestamp,
  first(open, timestamp) AS open,
  max(high) AS high,
  min(low) AS low,
  last(close, timestamp) AS close,
  sum(volume) AS volume,
  last(oi, timestamp) AS oi
FROM candles
WHERE interval = '1m'
GROUP BY instrument_token, time_bucket('1 day', timestamp)
WITH NO DATA;

-- ============================================================================
-- 6. Continuous Aggregate Refresh Policies
-- ============================================================================

SELECT add_continuous_aggregate_policy('candles_5m',
  start_offset => INTERVAL '1 day',
  end_offset => INTERVAL '5 minutes',
  schedule_interval => INTERVAL '5 minutes'
);

SELECT add_continuous_aggregate_policy('candles_15m',
  start_offset => INTERVAL '2 days',
  end_offset => INTERVAL '15 minutes',
  schedule_interval => INTERVAL '15 minutes'
);

SELECT add_continuous_aggregate_policy('candles_1h',
  start_offset => INTERVAL '3 days',
  end_offset => INTERVAL '1 hour',
  schedule_interval => INTERVAL '1 hour'
);

SELECT add_continuous_aggregate_policy('candles_1d',
  start_offset => INTERVAL '7 days',
  end_offset => INTERVAL '1 day',
  schedule_interval => INTERVAL '1 day'
);
