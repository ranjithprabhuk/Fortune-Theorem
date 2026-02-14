# TimescaleDB Hypertable Configuration

> Fortune Theorem - AI-Powered Algorithmic Trading Platform for Indian Markets (NSE Equity & F&O)

This document defines the complete TimescaleDB configuration: hypertable setup, continuous aggregates, compression policies, indexing strategy, performance targets, connection pooling, backup procedures, and Docker configuration.

---

## Table of Contents

- [1. Hypertable Configuration](#1-hypertable-configuration)
  - [1.1 Candles Table](#11-candles-table)
  - [1.2 Portfolio Snapshots Table](#12-portfolio-snapshots-table)
- [2. Continuous Aggregates](#2-continuous-aggregates)
  - [2.1 Aggregate Definitions](#21-aggregate-definitions)
  - [2.2 Refresh Policies](#22-refresh-policies)
- [3. Compression Policies](#3-compression-policies)
  - [3.1 Candles Compression](#31-candles-compression)
  - [3.2 Portfolio Snapshots Compression](#32-portfolio-snapshots-compression)
- [4. Index Strategy](#4-index-strategy)
- [5. Performance Requirements](#5-performance-requirements)
- [6. Connection Pooling](#6-connection-pooling)
- [7. Backup Strategy](#7-backup-strategy)
- [8. Docker Configuration](#8-docker-configuration)

---

## 1. Hypertable Configuration

TimescaleDB hypertables transparently partition data into time-based chunks. Each hypertable is a regular PostgreSQL table with automatic time-based partitioning managed by the TimescaleDB extension. Fortune Theorem uses two hypertables: `candles` for market OHLCV data and `portfolio_snapshots` for periodic equity and P&L snapshots.

### 1.1 Candles Table

**FR-TSB-001**: The `candles` table stores 1-minute OHLCV (Open, High, Low, Close, Volume) data plus Open Interest for all subscribed instruments.

**Table Schema:**

```sql
CREATE TABLE candles (
  timestamp        TIMESTAMPTZ    NOT NULL,
  instrument_token INTEGER        NOT NULL,
  interval         VARCHAR(5)     NOT NULL DEFAULT '1m',  -- '1m', '5m', '15m', '1h', '1d'
  open             NUMERIC(12,2)  NOT NULL,
  high             NUMERIC(12,2)  NOT NULL,
  low              NUMERIC(12,2)  NOT NULL,
  close            NUMERIC(12,2)  NOT NULL,
  volume           BIGINT         NOT NULL DEFAULT 0,
  oi               BIGINT                  DEFAULT 0,     -- Open Interest (NULL for equity)

  PRIMARY KEY (instrument_token, timestamp, interval)
);

-- Convert to hypertable with 1-week chunk interval
SELECT create_hypertable('candles', 'timestamp', chunk_time_interval => INTERVAL '1 week');
```

**Chunk Interval Rationale:**

| Parameter | Value | Justification |
|---|---|---|
| **Chunk time interval** | 1 week | 1-minute candles for ~500 instruments = ~195,000 rows/day (375 trading minutes x 500 instruments). At ~1.36 million rows per week, weekly chunks keep individual chunk sizes manageable (~100-150 MB uncompressed) while providing good query performance through chunk exclusion. |
| **Rows per day** | ~195,000 | 375 trading minutes (9:15 AM - 3:30 PM IST) x ~500 actively tracked instruments |
| **Rows per week** | ~1,365,000 | 7 calendar days but only ~5 trading days = ~975,000 actual data rows; with gaps/holidays the average is ~1M-1.36M |
| **Rows per year** | ~49,000,000 | ~252 trading days x ~195,000 rows/day for the 1-minute interval alone |

**Retention Policy:**

- FR-TSB-002: **No automatic deletion**. Retain all historical candle data indefinitely.
- Rationale: Historical data is the foundation of backtesting. Deleting old candles would permanently reduce the trader's ability to test strategies over longer periods. Storage is managed via compression (see Section 3).

**Compression Configuration:**

- FR-TSB-003: Enable compression on chunks older than 30 days.
- Compressed columns: `open`, `high`, `low`, `close`, `volume`, `oi`
- Segment by: `instrument_token` (groups all candles for the same instrument within a chunk for efficient querying)
- Order by: `timestamp DESC` (most recent data accessed first within a segment)
- Expected compression ratio: 90-95% (columnar compression on numeric data with high locality)

### 1.2 Portfolio Snapshots Table

**FR-TSB-004**: The `portfolio_snapshots` table stores periodic snapshots of portfolio state, including total equity, unrealized P&L, realized P&L, and margin utilization, for both paper trading and live trading modes.

**Table Schema:**

```sql
CREATE TABLE portfolio_snapshots (
  timestamp       TIMESTAMPTZ    NOT NULL,
  mode            VARCHAR(10)    NOT NULL,   -- 'live' | 'paper'
  strategy_id     INTEGER,                    -- NULL for aggregate portfolio snapshot
  total_equity    NUMERIC(14,2)  NOT NULL,
  realized_pnl    NUMERIC(14,2)  NOT NULL DEFAULT 0,
  unrealized_pnl  NUMERIC(14,2)  NOT NULL DEFAULT 0,
  margin_used     NUMERIC(14,2)  DEFAULT 0,
  margin_available NUMERIC(14,2) DEFAULT 0,
  open_positions  INTEGER        DEFAULT 0,
  drawdown        NUMERIC(8,4)   DEFAULT 0,   -- current drawdown as decimal (0.05 = 5%)
  peak_equity     NUMERIC(14,2)  DEFAULT 0,

  PRIMARY KEY (mode, strategy_id, timestamp)
);

-- Convert to hypertable with 1-month chunk interval
SELECT create_hypertable('portfolio_snapshots', 'timestamp', chunk_time_interval => INTERVAL '1 month');
```

**Chunk Interval Rationale:**

| Parameter | Value | Justification |
|---|---|---|
| **Chunk time interval** | 1 month | Snapshots are taken every 5 minutes during market hours = ~75 snapshots per day per mode/strategy combination. With a modest number of strategies (5-10), this generates ~375-750 rows/day, ~8,000-16,000 rows/month. Monthly chunks keep chunk counts low while maintaining efficient time-range queries for equity curve visualization. |
| **Snapshots per day** | ~75 | 375 trading minutes / 5-minute interval = 75 snapshots |
| **Rows per day (10 strategies, 2 modes)** | ~1,575 | 75 snapshots x (10 strategies + 1 aggregate) x 2 modes (live + paper) |

**Retention Policy:**

- FR-TSB-005: Retain portfolio snapshots indefinitely.
- Rationale: Equity curves and P&L history are essential for long-term performance analysis and strategy comparison. The data volume is small enough that retention is not a concern.

**Compression Configuration:**

- FR-TSB-006: Enable compression on chunks older than 90 days.
- Segment by: `mode`, `strategy_id`
- Order by: `timestamp DESC`
- Rationale: 90-day compression lag keeps recent equity curve data uncompressed for fast dashboard queries, while historical equity curves (used less frequently for long-term analysis) benefit from compression.

---

## 2. Continuous Aggregates

### 2.1 Aggregate Definitions

**FR-TSB-007**: Create continuous aggregates that automatically derive higher timeframe candles from the base 1-minute candle data. This eliminates the need to store redundant timeframe data and ensures consistency between timeframes.

The following continuous aggregates are materialized views maintained by TimescaleDB:

#### 5-Minute Candles (`candles_5m`)

```sql
CREATE MATERIALIZED VIEW candles_5m
WITH (timescaledb.continuous) AS
SELECT
  instrument_token,
  time_bucket('5 minutes', timestamp) AS timestamp,
  first(open, timestamp)              AS open,
  max(high)                           AS high,
  min(low)                            AS low,
  last(close, timestamp)              AS close,
  sum(volume)                         AS volume,
  last(oi, timestamp)                 AS oi
FROM candles
WHERE interval = '1m'
GROUP BY instrument_token, time_bucket('5 minutes', timestamp)
WITH NO DATA;
```

#### 15-Minute Candles (`candles_15m`)

```sql
CREATE MATERIALIZED VIEW candles_15m
WITH (timescaledb.continuous) AS
SELECT
  instrument_token,
  time_bucket('15 minutes', timestamp) AS timestamp,
  first(open, timestamp)               AS open,
  max(high)                            AS high,
  min(low)                             AS low,
  last(close, timestamp)               AS close,
  sum(volume)                          AS volume,
  last(oi, timestamp)                  AS oi
FROM candles
WHERE interval = '1m'
GROUP BY instrument_token, time_bucket('15 minutes', timestamp)
WITH NO DATA;
```

#### 1-Hour Candles (`candles_1h`)

```sql
CREATE MATERIALIZED VIEW candles_1h
WITH (timescaledb.continuous) AS
SELECT
  instrument_token,
  time_bucket('1 hour', timestamp) AS timestamp,
  first(open, timestamp)           AS open,
  max(high)                        AS high,
  min(low)                         AS low,
  last(close, timestamp)           AS close,
  sum(volume)                      AS volume,
  last(oi, timestamp)              AS oi
FROM candles
WHERE interval = '1m'
GROUP BY instrument_token, time_bucket('1 hour', timestamp)
WITH NO DATA;
```

#### Daily Candles (`candles_1d`)

```sql
CREATE MATERIALIZED VIEW candles_1d
WITH (timescaledb.continuous) AS
SELECT
  instrument_token,
  time_bucket('1 day', timestamp) AS timestamp,
  first(open, timestamp)          AS open,
  max(high)                       AS high,
  min(low)                        AS low,
  last(close, timestamp)          AS close,
  sum(volume)                     AS volume,
  last(oi, timestamp)             AS oi
FROM candles
WHERE interval = '1m'
GROUP BY instrument_token, time_bucket('1 day', timestamp)
WITH NO DATA;
```

**Aggregate Column Semantics:**

| Column | Aggregation Function | Rationale |
|---|---|---|
| `open` | `first(open, timestamp)` | The open price of the aggregated candle is the open price of the first constituent 1-minute candle |
| `high` | `max(high)` | The highest price across all constituent candles |
| `low` | `min(low)` | The lowest price across all constituent candles |
| `close` | `last(close, timestamp)` | The close price of the aggregated candle is the close price of the last constituent 1-minute candle |
| `volume` | `sum(volume)` | Total volume across all constituent candles |
| `oi` | `last(oi, timestamp)` | Open Interest is a snapshot value, not additive -- use the latest value |

### 2.2 Refresh Policies

**FR-TSB-008**: Configure refresh policies to keep continuous aggregates current during market hours.

```sql
-- Refresh 5-minute aggregates every 1 minute, covering the last 10 minutes of data
SELECT add_continuous_aggregate_policy('candles_5m',
  start_offset    => INTERVAL '10 minutes',
  end_offset      => INTERVAL '1 minute',
  schedule_interval => INTERVAL '1 minute'
);

-- Refresh 15-minute aggregates every 5 minutes, covering the last 30 minutes
SELECT add_continuous_aggregate_policy('candles_15m',
  start_offset    => INTERVAL '30 minutes',
  end_offset      => INTERVAL '1 minute',
  schedule_interval => INTERVAL '5 minutes'
);

-- Refresh 1-hour aggregates every 15 minutes, covering the last 2 hours
SELECT add_continuous_aggregate_policy('candles_1h',
  start_offset    => INTERVAL '2 hours',
  end_offset      => INTERVAL '1 minute',
  schedule_interval => INTERVAL '15 minutes'
);

-- Refresh daily aggregates every 1 hour, covering the last 2 days
SELECT add_continuous_aggregate_policy('candles_1d',
  start_offset    => INTERVAL '2 days',
  end_offset      => INTERVAL '1 hour',
  schedule_interval => INTERVAL '1 hour'
);
```

**Refresh Policy Design:**

| Aggregate | Schedule Interval | Start Offset | End Offset | Rationale |
|---|---|---|---|---|
| `candles_5m` | 1 minute | 10 minutes | 1 minute | Near real-time: refreshes every minute to keep 5m candles current. The 10-minute start offset covers 2 full 5m candle periods to handle any late-arriving data. |
| `candles_15m` | 5 minutes | 30 minutes | 1 minute | Refreshes every 5 minutes. The 30-minute window covers 2 full 15m periods. |
| `candles_1h` | 15 minutes | 2 hours | 1 minute | Refreshes every 15 minutes. Less urgency for hourly candles; the 2-hour window covers 2 full hourly periods. |
| `candles_1d` | 1 hour | 2 days | 1 hour | Refreshes every hour. Daily candles are primarily needed at end-of-day. The 2-day window handles any overnight data corrections. |

**FR-TSB-009**: For real-time aggregate queries during live trading (e.g., a 5-minute chart that needs to show the current incomplete candle), the application layer supplements continuous aggregates with a query that unions the materialized data with any unmaterialized 1-minute candles since the last refresh:

```sql
-- Example: Get the latest 5m candle including incomplete current period
WITH materialized AS (
  SELECT * FROM candles_5m
  WHERE instrument_token = $1
  ORDER BY timestamp DESC LIMIT 1
),
live AS (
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
  WHERE instrument_token = $1
    AND interval = '1m'
    AND timestamp >= time_bucket('5 minutes', NOW())
  GROUP BY instrument_token, time_bucket('5 minutes', timestamp)
)
SELECT * FROM materialized
UNION ALL
SELECT * FROM live
WHERE live.timestamp > (SELECT timestamp FROM materialized)
ORDER BY timestamp DESC;
```

---

## 3. Compression Policies

TimescaleDB native compression converts row-oriented chunk data into a columnar format, achieving 90-95% compression ratios on numeric time-series data. Compressed chunks remain fully queryable without manual decompression.

### 3.1 Candles Compression

**FR-TSB-020**: Enable compression on the `candles` hypertable for chunks older than 30 days.

```sql
-- Enable compression on the candles table
ALTER TABLE candles SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'instrument_token, interval',
  timescaledb.compress_orderby = 'timestamp DESC'
);

-- Automatically compress chunks older than 30 days
SELECT add_compression_policy('candles', INTERVAL '30 days');
```

**Compression Parameters Explained:**

| Parameter | Value | Rationale |
|---|---|---|
| `compress_segmentby` | `instrument_token, interval` | Groups data by instrument and interval within each compressed chunk. This means a query for "all candles of NIFTY 50 in the last year" reads only the NIFTY 50 segment, skipping all other instruments' data within the chunk. |
| `compress_orderby` | `timestamp DESC` | Orders data within each segment by timestamp descending. Most queries access recent data first (e.g., "last 200 candles"), so descending order minimizes the number of rows scanned. |
| **Compression lag** | 30 days | Keeps the most recent 30 days of candle data uncompressed for fast inserts (real-time candle building) and low-latency reads (recent chart data). Data older than 30 days is rarely written to (only gap fills) and is read less frequently (backtesting). |

**Expected Compression Impact:**

```
Uncompressed candle data (1 year, 500 instruments):
  ~49M rows x ~80 bytes/row = ~3.9 GB

After compression (90% ratio):
  ~390 MB for all compressed chunks
  + ~325 MB for the most recent 30 days (uncompressed)
  = ~715 MB total for 1 year of data

After 3 years:
  ~1.2 GB compressed + ~325 MB recent = ~1.5 GB total
```

### 3.2 Portfolio Snapshots Compression

**FR-TSB-021**: Enable compression on the `portfolio_snapshots` hypertable for chunks older than 90 days.

```sql
-- Enable compression on the portfolio_snapshots table
ALTER TABLE portfolio_snapshots SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'mode, strategy_id',
  timescaledb.compress_orderby = 'timestamp DESC'
);

-- Automatically compress chunks older than 90 days
SELECT add_compression_policy('portfolio_snapshots', INTERVAL '90 days');
```

**Compression Parameters Explained:**

| Parameter | Value | Rationale |
|---|---|---|
| `compress_segmentby` | `mode, strategy_id` | Groups data by trading mode (live/paper) and strategy. Equity curve queries always filter by mode and strategy, so segmenting by these columns enables efficient segment-level pruning. |
| `compress_orderby` | `timestamp DESC` | Most equity curve queries show recent-to-historical data. Descending order optimizes sequential reads for the most common access pattern. |
| **Compression lag** | 90 days | Dashboard equity curves typically show the last 30-90 days in detail. Keeping 90 days uncompressed ensures the primary dashboard view is always served from fast uncompressed data. |

### 3.3 Manual Compression Operations

**FR-TSB-022**: Provide utility functions for manual compression management when needed (e.g., after a large historical data import).

```sql
-- Manually compress all chunks older than a specific date
SELECT compress_chunk(c.chunk_name)
FROM timescaledb_information.chunks c
WHERE c.hypertable_name = 'candles'
  AND c.range_end < NOW() - INTERVAL '30 days'
  AND NOT c.is_compressed;

-- Decompress a specific chunk (needed before inserting into compressed chunks, e.g., gap fill)
SELECT decompress_chunk('_timescaledb_internal._hyper_1_42_chunk');

-- View compression statistics
SELECT
  hypertable_name,
  chunk_name,
  before_compression_total_bytes,
  after_compression_total_bytes,
  (1 - after_compression_total_bytes::float / before_compression_total_bytes::float) * 100 AS compression_ratio_pct
FROM timescaledb_information.compressed_chunk_stats
ORDER BY hypertable_name, chunk_name;
```

---

## 4. Index Strategy

Indexes on hypertables are automatically partitioned per chunk by TimescaleDB. Each chunk gets its own local index, keeping index sizes small and scans fast.

### 4.1 Candles Table Indexes

**FR-TSB-030**: Primary composite index on `(instrument_token, timestamp DESC)` for fast lookups of a specific instrument's candle history.

```sql
-- This is automatically created by the PRIMARY KEY definition
-- PRIMARY KEY (instrument_token, timestamp, interval)
-- TimescaleDB creates per-chunk indexes automatically

-- Additional index for interval-filtered queries (e.g., "get all 1m candles for NIFTY")
CREATE INDEX idx_candles_interval_token_time
ON candles (interval, instrument_token, timestamp DESC);
```

**Index Usage Patterns:**

| Query Pattern | Index Used | Example |
|---|---|---|
| Get candles for one instrument, one interval, time range | `PRIMARY KEY (instrument_token, timestamp, interval)` | `WHERE instrument_token = 256265 AND interval = '1m' AND timestamp BETWEEN '2025-01-01' AND '2025-12-31'` |
| Get candles for one instrument, all intervals | `PRIMARY KEY` with partial match | `WHERE instrument_token = 256265 AND timestamp > '2025-01-01'` |
| Get candles for one interval across all instruments | `idx_candles_interval_token_time` | `WHERE interval = '1d' AND timestamp = '2025-12-31'` (e.g., for market-wide EOD scan) |

### 4.2 Portfolio Snapshots Indexes

**FR-TSB-031**: Primary composite index on `(mode, strategy_id, timestamp DESC)` for strategy-specific equity curve queries.

```sql
-- This is automatically created by the PRIMARY KEY definition
-- PRIMARY KEY (mode, strategy_id, timestamp)

-- Additional index for aggregate portfolio queries (all strategies, one mode)
CREATE INDEX idx_portfolio_snapshots_mode_time
ON portfolio_snapshots (mode, timestamp DESC)
WHERE strategy_id IS NULL;
```

**Index Usage Patterns:**

| Query Pattern | Index Used | Example |
|---|---|---|
| Equity curve for one strategy in one mode | `PRIMARY KEY (mode, strategy_id, timestamp)` | `WHERE mode = 'live' AND strategy_id = 1 ORDER BY timestamp DESC LIMIT 1000` |
| Aggregate portfolio equity curve | `idx_portfolio_snapshots_mode_time` | `WHERE mode = 'live' AND strategy_id IS NULL ORDER BY timestamp DESC LIMIT 1000` |
| Compare strategies at a point in time | `PRIMARY KEY` | `WHERE mode = 'paper' AND timestamp = '2025-12-31 15:30:00+05:30'` |

### 4.3 Continuous Aggregate Indexes

**FR-TSB-032**: Continuous aggregate views automatically inherit an index on their grouping columns. No additional indexes are needed.

```sql
-- TimescaleDB automatically creates these indexes on continuous aggregates:
-- candles_5m:  (instrument_token, timestamp)
-- candles_15m: (instrument_token, timestamp)
-- candles_1h:  (instrument_token, timestamp)
-- candles_1d:  (instrument_token, timestamp)
```

### 4.4 Index Maintenance

**FR-TSB-033**: TimescaleDB manages per-chunk indexes automatically:
- When a new chunk is created (e.g., at the start of a new week for `candles`), indexes are automatically created on the new chunk.
- When chunks are compressed, indexes are converted to compressed format.
- When chunks are dropped (if retention policies are ever added), the corresponding indexes are dropped automatically.
- No manual `REINDEX` or `VACUUM` is required for hypertable indexes under normal operations.

---

## 5. Performance Requirements

### 5.1 Query Performance Targets

These targets assume the database is running on a modern machine with SSD storage, at least 4 GB RAM allocated to PostgreSQL, and the indexes described in Section 4 are in place.

| Requirement | Query Description | Target Latency | Data Volume | Notes |
|---|---|---|---|---|
| **FR-TSB-010** | 1 year of daily candles for 1 instrument | < 50 ms | ~252 rows | Served from `candles_1d` continuous aggregate. Minimal data, single chunk scan. |
| **FR-TSB-011** | 1 month of 1-minute candles for 1 instrument | < 200 ms | ~8,250 rows (22 trading days x 375 min) | Spans ~4 weekly chunks. Chunk exclusion skips all irrelevant chunks. Index seek within each matching chunk. |
| **FR-TSB-012** | Insert batch of 500 candles (1 per instrument, 1 minute) | < 100 ms | 500 rows | Single batch INSERT statement. All rows land in the same chunk (same timestamp week). |
| **FR-TSB-014** | 1 year of 5-minute candles for 1 instrument | < 100 ms | ~18,900 rows | Served from `candles_5m` continuous aggregate. |
| **FR-TSB-015** | Last 30 days of portfolio snapshots for 1 strategy | < 50 ms | ~1,575 rows (75/day x 21 trading days) | Single-mode, single-strategy filter on uncompressed data (within 30-day window). |
| **FR-TSB-016** | Full portfolio snapshot history for 1 strategy (1 year) | < 200 ms | ~18,900 rows | Mix of compressed and uncompressed chunks. Compression segmentby on `(mode, strategy_id)` ensures only relevant segments are scanned. |

### 5.2 Chunk Exclusion

**FR-TSB-013**: Leverage TimescaleDB's automatic chunk exclusion to minimize data scanned for time-range queries.

Chunk exclusion works when the query's `WHERE` clause includes a condition on the hypertable's time dimension (`timestamp`). TimescaleDB's query planner automatically identifies which chunks overlap with the requested time range and skips all others.

**Example:**

```sql
-- This query only scans ~4 chunks (4 weeks) out of potentially hundreds
SELECT * FROM candles
WHERE instrument_token = 256265
  AND interval = '1m'
  AND timestamp >= '2025-12-01'
  AND timestamp < '2026-01-01'
ORDER BY timestamp DESC;
```

**Chunk exclusion requirements:**
- Always include `timestamp` in `WHERE` clauses when querying hypertables
- Use explicit `>=` and `<` bounds rather than functions like `date_trunc()` on the timestamp column (functions can prevent chunk exclusion)
- The application layer (Drizzle ORM queries) must always pass timestamp bounds to leverage this optimization

### 5.3 Write Performance

**FR-TSB-017**: Optimize batch insert throughput for historical data downloads and real-time candle writing.

```sql
-- Batch insert pattern for real-time candle writes (every minute during market hours)
INSERT INTO candles (timestamp, instrument_token, interval, open, high, low, close, volume, oi)
VALUES
  ($1, $2, '1m', $3, $4, $5, $6, $7, $8),
  ($9, $10, '1m', $11, $12, $13, $14, $15, $16),
  -- ... up to 500 rows per batch
ON CONFLICT (instrument_token, timestamp, interval)
DO UPDATE SET
  open = EXCLUDED.open,
  high = EXCLUDED.high,
  low = EXCLUDED.low,
  close = EXCLUDED.close,
  volume = EXCLUDED.volume,
  oi = EXCLUDED.oi;
```

**FR-TSB-018**: For large historical data imports (initial download of years of data), use `COPY` for maximum throughput:

```sql
-- Historical data bulk import via COPY (order of magnitude faster than INSERT)
COPY candles (timestamp, instrument_token, interval, open, high, low, close, volume, oi)
FROM '/tmp/candles_export.csv'
WITH (FORMAT csv, HEADER true);
```

**FR-TSB-019**: Write performance targets for historical data import:
- Bulk import rate: > 50,000 rows/second via `COPY`
- Batch insert rate: > 5,000 rows/second via `INSERT ... ON CONFLICT`
- Real-time insert (500 candles/minute batch): < 100ms per batch

---

## 6. Connection Pooling

### 6.1 Configuration

**FR-TSB-040**: Use Drizzle ORM's built-in connection pooling via the `postgres` (postgres.js) driver.

```typescript
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

const connectionString = process.env.DATABASE_URL
  || 'postgresql://postgres:postgres@localhost:5432/fortune_theorem';

// Connection pool configuration
const sql = postgres(connectionString, {
  max: 10,                    // Maximum 10 connections in the pool
  idle_timeout: 30,           // Close idle connections after 30 seconds
  connect_timeout: 10,        // Timeout connecting to the database after 10 seconds
  max_lifetime: 60 * 30,     // Max connection lifetime: 30 minutes
  prepare: true,              // Use prepared statements for repeated queries
  transform: {
    undefined: null,           // Transform undefined to null
  },
});

const db = drizzle(sql);
```

### 6.2 Pool Sizing Rationale

| Parameter | Value | Rationale |
|---|---|---|
| **max** | 10 | Fortune Theorem is a single-user application. 10 connections accommodate concurrent operations: real-time candle writes, strategy queries, UI data fetches, background jobs (compression, aggregate refresh), and a few spare connections. No need for a larger pool. |
| **idle_timeout** | 30 seconds | Release connections back to PostgreSQL quickly when not in use. Market hours have bursty access patterns (high during trading, low after hours). |
| **connect_timeout** | 10 seconds | Fail fast if the database is unreachable (Docker container not started, network issue). |
| **max_lifetime** | 30 minutes | Recycle connections periodically to prevent stale state accumulation. |

### 6.3 Connection String

**FR-TSB-041**: The database connection string is provided via the `DATABASE_URL` environment variable.

```bash
# .env file
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/fortune_theorem
```

**FR-TSB-042**: The application must validate the database connection on startup:
1. Attempt to connect using the `DATABASE_URL`.
2. Run `SELECT 1` to verify connectivity.
3. Run `SELECT extname FROM pg_extension WHERE extname = 'timescaledb'` to verify TimescaleDB is installed.
4. If either check fails, log a clear error message and exit with a non-zero code.
5. Allow up to 30 seconds for the database to become available (for Docker startup scenarios).

---

## 7. Backup Strategy

### 7.1 Backup Schedule

**FR-TSB-050**: Automated daily backups after market close.

| Parameter | Value |
|---|---|
| **Schedule** | Daily at 4:00 PM IST (16:00), after market close at 3:30 PM IST |
| **Tool** | `pg_dump` with TimescaleDB-compatible flags |
| **Storage location** | `data/backups/` directory in the project root |
| **Retention** | Last 7 daily backups (older backups are automatically deleted) |
| **Format** | Custom PostgreSQL format (`.dump`) for efficient storage and selective restore |

### 7.2 Backup Command

**FR-TSB-051**: Use `pg_dump` with flags that preserve TimescaleDB extension objects.

```bash
#!/bin/bash
# backup.sh - Daily database backup script

BACKUP_DIR="./data/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/fortune_theorem_${TIMESTAMP}.dump"

# Create backup directory if it doesn't exist
mkdir -p "$BACKUP_DIR"

# Perform the backup
pg_dump \
  --dbname="$DATABASE_URL" \
  --format=custom \
  --compress=9 \
  --verbose \
  --file="$BACKUP_FILE"

# Verify backup was created
if [ -f "$BACKUP_FILE" ]; then
  echo "Backup created: $BACKUP_FILE ($(du -h "$BACKUP_FILE" | cut -f1))"
else
  echo "ERROR: Backup failed!"
  exit 1
fi

# Retain only the last 7 backups
ls -t "${BACKUP_DIR}"/fortune_theorem_*.dump | tail -n +8 | xargs -r rm -f
echo "Old backups cleaned. Retaining last 7."
```

### 7.3 Restore Procedure

**FR-TSB-052**: Restore from a backup file.

```bash
#!/bin/bash
# restore.sh - Restore database from backup

BACKUP_FILE="$1"

if [ -z "$BACKUP_FILE" ]; then
  echo "Usage: ./restore.sh <backup_file>"
  echo "Available backups:"
  ls -lt ./data/backups/fortune_theorem_*.dump
  exit 1
fi

# Drop and recreate the database
psql -U postgres -c "DROP DATABASE IF EXISTS fortune_theorem;"
psql -U postgres -c "CREATE DATABASE fortune_theorem;"
psql -U postgres -d fortune_theorem -c "CREATE EXTENSION IF NOT EXISTS timescaledb;"

# Restore from backup
pg_restore \
  --dbname="postgresql://postgres:postgres@localhost:5432/fortune_theorem" \
  --verbose \
  --clean \
  --if-exists \
  "$BACKUP_FILE"

echo "Restore complete from: $BACKUP_FILE"
```

### 7.4 Backup Monitoring

**FR-TSB-053**: The application should track backup status:
- Store last backup timestamp and file size in the `settings` table or a dedicated `system_status` key-value store.
- Display backup status in the Settings page (last backup time, size, success/failure).
- If no backup has been taken in the last 48 hours, show a warning notification on the Dashboard.

---

## 8. Docker Configuration

### 8.1 Docker Compose Service

**FR-TSB-060**: TimescaleDB runs as a Docker container using the official `timescale/timescaledb` image.

```yaml
# docker-compose.yml
version: '3.8'

services:
  timescaledb:
    image: timescale/timescaledb:latest-pg16
    container_name: fortune_theorem_db
    ports:
      - "5432:5432"
    environment:
      POSTGRES_DB: fortune_theorem
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    volumes:
      - timescaledb_data:/var/lib/postgresql/data
      - ./data/backups:/backups    # Mount backup directory into container
    restart: unless-stopped
    shm_size: '256mb'              # Shared memory for PostgreSQL (needed for large sorts)
    command: >
      postgres
        -c shared_preload_libraries='timescaledb'
        -c max_connections=50
        -c shared_buffers=1GB
        -c effective_cache_size=2GB
        -c work_mem=64MB
        -c maintenance_work_mem=256MB
        -c timescaledb.max_background_workers=4
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d fortune_theorem"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s

volumes:
  timescaledb_data:
    driver: local
```

### 8.2 PostgreSQL Tuning Parameters

| Parameter | Value | Rationale |
|---|---|---|
| `shared_buffers` | 1 GB | Cache frequently accessed data (recent candle chunks, indexes). Rule of thumb: 25% of available RAM, capped at a reasonable level for a single-user app. |
| `effective_cache_size` | 2 GB | Tells the query planner how much memory is available for caching (OS page cache + shared buffers). Influences whether to use index scans vs sequential scans. |
| `work_mem` | 64 MB | Memory per sort/hash operation. Backtest queries with large ORDER BY or GROUP BY benefit from higher work_mem. |
| `maintenance_work_mem` | 256 MB | Memory for maintenance operations (VACUUM, CREATE INDEX, compression). Higher values speed up compression jobs and index creation. |
| `max_connections` | 50 | Allows headroom above the pool size of 10 for admin connections, backup processes, and TimescaleDB background workers. |
| `timescaledb.max_background_workers` | 4 | Background workers for continuous aggregate refresh, compression policies, and other scheduled jobs. 4 workers is sufficient for Fortune Theorem's workload. |

### 8.3 Initialization Script

**FR-TSB-061**: On first run, the database requires TimescaleDB extension creation and initial schema setup.

```sql
-- init.sql (mounted or run on first startup)

-- Enable TimescaleDB extension
CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;

-- Verify TimescaleDB is active
SELECT extversion FROM pg_extension WHERE extname = 'timescaledb';
```

**FR-TSB-062**: Schema migrations (table creation, hypertable conversion, index creation, compression policies, continuous aggregate definitions) are managed by Drizzle Kit migrations. The initialization script only handles the extension installation. All subsequent schema changes go through the migration system:

```bash
# Run Drizzle migrations to create/update all tables
bunx drizzle-kit migrate
```

### 8.4 Docker Management Commands

```bash
# Start the database
docker compose up -d timescaledb

# Stop the database
docker compose down

# View logs
docker compose logs -f timescaledb

# Connect to psql inside the container
docker exec -it fortune_theorem_db psql -U postgres -d fortune_theorem

# Restart the database (e.g., after config changes)
docker compose restart timescaledb

# Remove the database and all data (DESTRUCTIVE)
docker compose down -v
```

---

## Summary

| Component | Configuration | Key Detail |
|---|---|---|
| **Candles hypertable** | 1-week chunks | ~195K rows/day, ~49M rows/year for 500 instruments |
| **Portfolio snapshots hypertable** | 1-month chunks | ~1,575 rows/day for 10 strategies + aggregate |
| **Continuous aggregates** | 5m, 15m, 1h, 1d | Auto-derived from 1m candles with scheduled refresh |
| **Candles compression** | After 30 days | 90-95% ratio, segmented by instrument_token + interval |
| **Snapshots compression** | After 90 days | Segmented by mode + strategy_id |
| **Connection pool** | 10 connections | Drizzle + postgres.js, 30s idle timeout |
| **Backups** | Daily at 4:00 PM IST | pg_dump, retain last 7, stored in `data/backups/` |
| **Docker** | timescale/timescaledb:latest-pg16 | 1 GB shared_buffers, 2 GB effective_cache_size |

---

> **Related documents:**
> - [01-product-vision.md](../00-OVERVIEW/01-product-vision.md) -- Platform overview and data constraints
> - [02-tech-stack-architecture.md](../00-OVERVIEW/02-tech-stack-architecture.md) -- TimescaleDB selection rationale and database layer description
> - [01-websocket-infrastructure.md](../17-WEBSOCKET-REALTIME/01-websocket-infrastructure.md) -- Real-time data pipeline that feeds into candle storage
