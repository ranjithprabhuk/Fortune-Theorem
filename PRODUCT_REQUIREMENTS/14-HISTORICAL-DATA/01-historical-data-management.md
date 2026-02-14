# Historical Data Management

> Fortune Theorem — Feature Requirements Document
>
> **Feature**: Historical Data Management
> **Category**: Data & Infrastructure
> **Dependencies**: Zerodha Broker Integration (enctoken auth), TimescaleDB, Instrument Master
> **Consumers**: Backtesting Engine, Charting (Lightweight Charts), Technical Indicator Calculations, P&L Analytics

---

## Table of Contents

- [1. Purpose](#1-purpose)
- [2. Data Source](#2-data-source)
- [3. Instrument Configuration](#3-instrument-configuration)
- [4. Data Fetch Engine](#4-data-fetch-engine)
- [5. Data Integrity](#5-data-integrity)
- [6. Storage Management UI](#6-storage-management-ui)
- [7. API Endpoints](#7-api-endpoints)
- [8. Database Schema](#8-database-schema)
- [9. TimescaleDB-Specific Configuration](#9-timescaledb-specific-configuration)
- [10. Edge Cases & Special Handling](#10-edge-cases--special-handling)
- [11. Performance Requirements](#11-performance-requirements)
- [12. Acceptance Criteria](#12-acceptance-criteria)

---

## 1. Purpose

Historical 1-minute OHLCV (Open, High, Low, Close, Volume) candle data is the foundational dataset that powers multiple critical features across the Fortune Theorem platform. This feature manages the complete lifecycle of that data — from fetching it via Zerodha's unofficial API, through storage in TimescaleDB, to maintenance and quality assurance.

### 1.1 Primary Objectives

- **Fetch and persist** 1-minute OHLCV candle data from Zerodha into TimescaleDB for all configured instruments
- **Support configurable instruments and date ranges** so the trader can choose exactly which symbols and how much history to maintain
- **Provide an admin UI** for managing data fetch jobs, monitoring progress, detecting gaps, and performing maintenance
- **Ensure data completeness and integrity** through automated gap detection, validation rules, and re-fetch capabilities
- **Power downstream features** including the backtesting engine, charting via TradingView Lightweight Charts, and technical indicator calculations (moving averages, RSI, MACD, Bollinger Bands, etc.)

### 1.2 Why This Feature Exists

Without locally stored historical data, every backtest run or chart render would require live API calls to Zerodha, which is impractical due to:
- Zerodha's 3 requests/second rate limit makes on-demand fetching too slow for backtesting (1 year of 1-minute data for a single instrument requires ~7 API calls, taking ~2.3 seconds; backtesting 50 instruments would take ~2 minutes just for data retrieval)
- Network latency adds unpredictable delays to charting and indicator calculations
- Zerodha API availability is not guaranteed — having local data provides resilience
- TimescaleDB continuous aggregates allow instant derivation of higher timeframes (5m, 15m, 1h, daily) from stored 1-minute base data, eliminating the need to fetch and store multiple timeframes separately

### 1.3 Data Flow Overview

```
Zerodha Historical API
        │
        │  GET /oms/instruments/historical/{token}/{interval}
        │  (authenticated with enctoken)
        │
        ▼
┌─────────────────────────────┐
│   Data Fetch Engine         │
│   - Chunked fetching        │
│   - Rate limiting (3 req/s) │
│   - Retry logic             │
│   - Validation              │
└──────────────┬──────────────┘
               │
               │  Batch INSERT ... ON CONFLICT (upsert)
               │
               ▼
┌─────────────────────────────┐
│   TimescaleDB               │
│   candles hypertable        │
│   (1-minute base data)      │
├─────────────────────────────┤
│   Continuous Aggregates     │
│   - candles_5min            │
│   - candles_15min           │
│   - candles_1hour           │
│   - candles_daily           │
└──────────────┬──────────────┘
               │
               │  Queried by
               │
               ▼
┌─────────────────────────────┐
│   Consumers                 │
│   - Backtesting Engine      │
│   - Lightweight Charts      │
│   - Indicator Calculations  │
│   - P&L Analytics           │
└─────────────────────────────┘
```

---

## 2. Data Source

### 2.1 Zerodha Historical API

The sole data source for historical candle data is Zerodha's unofficial historical API, accessed via the enctoken authentication mechanism (see Broker Integrations documentation for enctoken details).

| Property | Value |
|---|---|
| **Endpoint** | `GET https://kite.zerodha.com/oms/instruments/historical/{instrument_token}/{interval}` |
| **Authentication** | `Authorization: enctoken <token>` header |
| **Rate Limit** | 3 requests/second maximum (enforced globally across all Zerodha API calls) |
| **Date Range Limit (minute)** | 60 calendar days per request for minute-level intervals (1m, 3m, 5m, 10m, 15m, 30m) |
| **Date Range Limit (hourly)** | 400 calendar days per request for 60-minute interval |
| **Date Range Limit (daily)** | 2000 calendar days per request for day interval |
| **Response Format** | JSON with `data.candles` array |

### 2.2 Request Format

```
GET /oms/instruments/historical/{instrument_token}/{interval}?from={from_date}&to={to_date}&oi=1

Query Parameters:
  from     — Start date in YYYY-MM-DD+HH:MM:SS format (e.g., 2025-01-01+09:15:00)
  to       — End date in YYYY-MM-DD+HH:MM:SS format (e.g., 2025-03-01+15:30:00)
  oi       — Include open interest data (1 = yes, 0 = no). Set to 1 for F&O instruments.

Path Parameters:
  instrument_token — Numeric token from the instrument master (e.g., 256265 for NIFTY 50)
  interval         — Candle interval (see table below)
```

### 2.3 Available Intervals

| Interval | String Value | Date Range Limit per Request | Primary Use |
|---|---|---|---|
| 1 minute | `minute` | 60 days | Base data for backtesting and indicator calculation |
| 3 minutes | `3minute` | 60 days | Rarely used directly |
| 5 minutes | `5minute` | 60 days | Derived via continuous aggregate from 1m data |
| 10 minutes | `10minute` | 60 days | Derived via continuous aggregate from 1m data |
| 15 minutes | `15minute` | 60 days | Derived via continuous aggregate from 1m data |
| 30 minutes | `30minute` | 60 days | Derived via continuous aggregate from 1m data |
| 60 minutes | `60minute` | 400 days | Derived via continuous aggregate from 1m data |
| Daily | `day` | 2000 days | Derived via continuous aggregate from 1m data; also fetchable directly for long-term history pre-dating 1m data availability |

**Strategy**: Fetch and store only 1-minute candle data. All higher timeframes are derived automatically by TimescaleDB continuous aggregates. The only exception is daily data for long-term history (e.g., 10+ years) where 1-minute data may not be available from Zerodha.

### 2.4 Response Format

```json
{
  "status": "success",
  "data": {
    "candles": [
      ["2025-01-02T09:15:00+0530", 24150.05, 24168.35, 24137.20, 24152.85, 1234567, 0],
      ["2025-01-02T09:16:00+0530", 24152.85, 24160.00, 24145.50, 24155.30, 987654, 0]
    ]
  }
}
```

Each candle array element: `[timestamp, open, high, low, close, volume, oi]`

| Index | Field | Type | Description |
|---|---|---|---|
| 0 | `timestamp` | string (ISO 8601 with IST offset) | Candle open time |
| 1 | `open` | number | Opening price |
| 2 | `high` | number | Highest price during the candle |
| 3 | `low` | number | Lowest price during the candle |
| 4 | `close` | number | Closing price |
| 5 | `volume` | integer | Total traded volume during the candle |
| 6 | `oi` | integer | Open interest at candle close (F&O instruments only; 0 for equity) |

### 2.5 Error Responses

| HTTP Status | Meaning | Handling |
|---|---|---|
| 200 | Success | Parse and store candles |
| 400 | Bad request (invalid date range, invalid token) | Log error, do not retry, mark job as failed |
| 403 | enctoken expired or invalid | Trigger token refresh flow, then retry |
| 429 | Rate limit exceeded | Wait 1 second, then retry (up to 3 retries) |
| 500/502/503 | Zerodha server error | Retry with exponential backoff |

---

## 3. Instrument Configuration

### 3.1 Instrument Selection UI

The Settings page includes a dedicated "Historical Data" section where the trader configures which instruments should have their historical data fetched and maintained.

- **FR-HD-001**: The Settings page shall contain a "Historical Data" section with a sub-panel for configuring which instruments to fetch historical data for. This section is accessible from the main Settings sidebar navigation under "Data Management > Historical Data".

- **FR-HD-002**: The instrument selection interface shall provide a search/autocomplete input field that allows the trader to find instruments by:
  - Trading symbol (e.g., "RELIANCE", "NIFTY", "BANKNIFTY25JANFUT")
  - Company name (e.g., "Reliance Industries")
  - Instrument token (e.g., "256265")
  - The search shall be debounced (300ms delay) and search against the locally stored instrument master table
  - Results shall display: trading symbol, exchange, segment, instrument type, and lot size (for F&O)
  - Maximum 20 results shown at a time with "Show more" pagination

- **FR-HD-003**: The instrument list shall be filterable by:
  - **Exchange**: NSE, NFO (checkbox toggles, both selected by default)
  - **Segment**: Equity, Futures, Options (checkbox toggles)
  - **Instrument type**: EQ (equity), FUT (futures), CE (call options), PE (put options)
  - **Index**: Filter by underlying index (NIFTY, BANKNIFTY, FINNIFTY) for F&O instruments
  - Filters are combinable (AND logic between categories, OR logic within a category)

- **FR-HD-004**: Bulk selection presets shall be available as quick-action buttons:
  - **"Add all NIFTY 50 stocks"** — adds all 50 constituents of NIFTY 50 index (equity segment)
  - **"Add all active F&O stocks"** — adds all stocks currently in the F&O segment (approximately 180-200 stocks)
  - **"Add NIFTY + BANKNIFTY indices"** — adds NIFTY 50 and BANK NIFTY index instruments
  - **"Add active NIFTY weekly options"** — adds all NIFTY option contracts for the current and next weekly expiry
  - **"Add active BANKNIFTY weekly options"** — adds all BANKNIFTY option contracts for the current and next weekly expiry
  - Each preset shows a confirmation dialog: "This will add X instruments. Continue?"
  - Instruments already configured are skipped (no duplicates)

- **FR-HD-005**: Each configured instrument shall have the following per-instrument settings, editable inline or via a detail panel:
  - **Enable/Disable toggle**: Controls whether the instrument is included in scheduled and manual fetches. Default: enabled.
  - **From date**: The earliest date for which historical data is desired. Date picker input. Default: 1 year ago from today.
  - **To date**: The latest date for which historical data is desired. Can be a specific date or "Today (continuous)" which means the system keeps fetching up to the current date on every scheduled run. Default: "Today (continuous)".
  - **Interval**: The candle interval to fetch. Dropdown: `minute` (default), `day`. Note: only `minute` and `day` are offered as direct fetch options; other timeframes are derived via continuous aggregates from 1-minute data.
  - **Include OI**: Toggle to include open interest data in fetch (relevant only for F&O instruments). Default: auto-detected based on segment (on for NFO, off for NSE equity).

- **FR-HD-006**: The instrument list shall display current data coverage for each configured instrument:
  - **Earliest candle date**: The timestamp of the oldest candle stored for this instrument
  - **Latest candle date**: The timestamp of the most recent candle stored
  - **Total candles**: Count of candles stored
  - **Expected candles**: Estimated number of candles that should exist for the configured date range (based on trading days x 375 candles/day for minute data)
  - **Coverage percentage**: (total candles / expected candles) x 100, displayed as a percentage bar
  - **Gap status**: Icon indicator — green check (no gaps), yellow warning (minor gaps < 1 day), red alert (significant gaps > 1 day)
  - **Last fetched**: Timestamp of the most recent successful fetch operation for this instrument

### 3.2 Instrument Master Sync

The instrument master is a CSV file published by Zerodha containing all tradable instruments across all exchanges. It is the authoritative mapping between human-readable trading symbols and the numeric instrument tokens required by the data API.

- **FR-HD-010**: The system shall download the instrument master CSV from Zerodha daily for both NSE and NFO exchanges:
  - NSE instruments: `GET https://api.kite.trade/instruments/NSE`
  - NFO instruments: `GET https://api.kite.trade/instruments/NFO`
  - The CSV contains columns: `instrument_token`, `exchange_token`, `tradingsymbol`, `name`, `last_price`, `expiry`, `strike`, `tick_size`, `lot_size`, `instrument_type`, `segment`, `exchange`
  - Total rows: approximately 100,000+ (mostly NFO option contracts)

- **FR-HD-011**: The downloaded CSV shall be parsed and upserted into the `instruments` table:
  - **Upsert key**: `instrument_token` (primary identifier)
  - **On conflict (existing instrument)**: Update all fields except `instrument_token`, set `updated_at` to current timestamp, set `is_active` to true
  - **On new instrument**: Insert new row with `is_active = true` and `created_at = NOW()`
  - **Batch processing**: Parse and insert in batches of 5,000 rows to avoid overwhelming the database
  - **Transaction**: Entire upsert runs within a single database transaction; if any batch fails, the entire sync is rolled back

- **FR-HD-012**: Instruments that are present in the database but absent from the latest CSV download shall be handled as follows:
  - Set `is_active = false` and `deactivated_at = NOW()`
  - Do NOT delete the instrument row — historical data references depend on it
  - Common reasons for disappearance: F&O contract expired, stock delisted, stock moved to a different exchange/segment
  - Inactive instruments are visually dimmed in the UI and excluded from search results by default (but a "Show inactive" toggle can reveal them)
  - Historical data for inactive instruments is retained — it remains valid for backtesting

- **FR-HD-013**: Automated daily sync schedule:
  - **Time**: 6:30 AM IST daily (before pre-market session starts at 9:00 AM)
  - **Days**: Every day including weekends and holidays (Zerodha publishes instrument master even on non-trading days; F&O contracts may update over weekends for Monday expiry)
  - **Implementation**: node-cron job: `'0 30 6 * * *'` (IST timezone)
  - **Timeout**: If download does not complete within 5 minutes, abort and retry once after 10 minutes
  - **Failure notification**: If sync fails after retry, log error and display a warning banner in the UI: "Instrument list may be stale — last updated [date]"

- **FR-HD-014**: Manual sync trigger:
  - A "Refresh Instrument List" button in Settings > Data Management
  - Displays a confirmation: "This will download the latest instrument master from Zerodha (~5MB). Continue?"
  - Shows a progress indicator during download and parsing
  - Displays summary on completion: "Synced X instruments. Added: Y new, Updated: Z, Deactivated: W"

---

## 4. Data Fetch Engine

The data fetch engine is the core background service that manages downloading historical candle data from Zerodha, handling rate limits, chunking large date ranges, retrying failures, and persisting data to TimescaleDB.

### 4.1 Fetch Job Management

- **FR-HD-020**: Fetch jobs are created from the instrument configuration. Any instrument in the `instruments` table with `fetch_historical = true` and `fetch_enabled = true` is eligible for job creation. Jobs are created in the following scenarios:
  - **Initial configuration**: When an instrument is first added to the fetch list, a job is created covering the full configured date range (from_date to to_date)
  - **Daily scheduled fetch**: After market close, a job is created for each enabled instrument covering the current trading day
  - **Manual trigger**: User clicks "Fetch Now" for a specific instrument or group of instruments
  - **Gap fill**: A job is created specifically for date ranges identified as having gaps

- **FR-HD-021**: Each fetch job record contains the following parameters:
  - `id`: Auto-generated UUID
  - `instrument_token`: The numeric instrument token
  - `tradingsymbol`: Human-readable symbol (denormalized for display purposes)
  - `exchange`: NSE or NFO
  - `from_date`: Start date of the fetch range (inclusive)
  - `to_date`: End date of the fetch range (inclusive)
  - `interval`: Candle interval (default: `minute`)
  - `include_oi`: Whether to request open interest data
  - `priority`: Job priority (1 = highest, 10 = lowest). Daily auto-fetches get priority 1; historical backfills get priority 5; manual triggers get priority 3.
  - `created_at`: Timestamp when the job was created
  - `started_at`: Timestamp when the job began processing (null if pending)
  - `completed_at`: Timestamp when the job finished (null if not completed)
  - `status`: Current job state (see FR-HD-022)
  - `progress_percent`: Completion percentage (0-100)
  - `total_chunks`: Number of date-range chunks the job is split into
  - `completed_chunks`: Number of chunks successfully fetched
  - `failed_chunks`: Number of chunks that failed after all retries
  - `total_candles_fetched`: Running count of candles inserted
  - `error_message`: Last error message if job failed (null otherwise)
  - `retry_count`: Number of times this job has been retried
  - `triggered_by`: How the job was initiated: `schedule`, `manual`, `gap_fill`, `catch_up`

- **FR-HD-022**: Fetch job states and transitions:

  ```
  pending ──→ queued ──→ running ──→ completed
                │           │
                │           ├──→ partially_completed (some chunks failed)
                │           │
                │           └──→ failed (all retries exhausted or fatal error)
                │
                └──→ cancelled (user cancelled before or during execution)
  ```

  | State | Description |
  |---|---|
  | `pending` | Job created but not yet picked up by the fetch queue |
  | `queued` | Job is in the processing queue, waiting for its turn |
  | `running` | Actively fetching data from Zerodha |
  | `completed` | All chunks fetched and stored successfully |
  | `partially_completed` | Some chunks succeeded, some failed after all retries |
  | `failed` | Job failed entirely (e.g., auth error, instrument not found) |
  | `cancelled` | User cancelled the job |

- **FR-HD-023**: Progress tracking for running jobs:
  - Progress is calculated as: `(completed_chunks / total_chunks) * 100`
  - Progress is updated in the database after each chunk completes
  - Progress is pushed to the frontend via WebSocket: `{ type: "fetch:progress", data: { jobId, percent, currentChunk, totalChunks, candlesFetched } }`
  - The UI displays a progress bar with percentage, estimated time remaining (based on average chunk fetch time), and current chunk details (date range being fetched)

- **FR-HD-024**: Fetch jobs are stored in the `data_fetch_jobs` table (schema defined in Section 8). The table supports:
  - Querying active jobs: `WHERE status IN ('pending', 'queued', 'running')`
  - Querying recent history: `WHERE completed_at > NOW() - INTERVAL '30 days'`
  - Cleanup: jobs older than 90 days in terminal states (`completed`, `failed`, `cancelled`) may be purged

### 4.2 Chunked Fetching

Zerodha limits the date range for minute-level candle data to 60 calendar days per request. The fetch engine must split larger date ranges into chunks that respect this limit.

- **FR-HD-030**: Date range chunking rules:
  - For `minute` interval: maximum 60 calendar days per chunk
  - For `day` interval: maximum 400 calendar days per chunk (2000 days is the API limit, but 400 is used for safety and manageable response sizes)
  - Chunks are calculated at job creation time and stored as part of the job metadata
  - Example: Fetching 1 year (365 days) of minute data produces ceil(365/60) = 7 chunks:
    - Chunk 1: Jan 1 → Mar 1 (60 days)
    - Chunk 2: Mar 2 → Apr 30 (60 days)
    - Chunk 3: May 1 → Jun 29 (60 days)
    - Chunk 4: Jun 30 → Aug 28 (60 days)
    - Chunk 5: Aug 29 → Oct 27 (60 days)
    - Chunk 6: Oct 28 → Dec 26 (60 days)
    - Chunk 7: Dec 27 → Dec 31 (5 days)
  - Chunk boundaries align to calendar days (midnight IST)
  - The `from` time of each chunk is set to `09:15:00` (market open) and `to` time to `15:30:00` (market close) to avoid fetching empty pre/post market periods

- **FR-HD-031**: Chunks within a single job are processed sequentially (one after another, not in parallel):
  - Sequential processing ensures predictable rate limit usage
  - Each chunk must complete (success or final failure) before the next chunk begins
  - Chunk results are committed to the database independently — if chunk 4 fails, chunks 1-3 are already persisted
  - The job can be resumed from the last successful chunk if interrupted (e.g., app restart)

- **FR-HD-032**: Rate limiting is enforced globally across all Zerodha API calls (not just historical data fetches):
  - Maximum 3 requests per second to Zerodha servers
  - Implementation: Token bucket algorithm with capacity 3 and refill rate of 3 tokens/second
  - If a request cannot be made (no tokens available), it waits until a token is available
  - This rate limiter is shared with the Zerodha adapter used by other features (live quotes, instrument master download)
  - A minimum inter-request delay of 350ms is enforced as a safety margin (slightly under the 333ms theoretical minimum at 3 req/s)

- **FR-HD-033**: Request queue management:
  - All fetch requests go through a centralized FIFO (First In, First Out) queue
  - Default concurrency: 1 concurrent fetch operation (only one chunk is being fetched at any time)
  - Configurable concurrency: Setting in Settings > Data Management allows changing to 2 concurrent fetches (not recommended — increases risk of hitting rate limits)
  - Jobs are dequeued in priority order (priority 1 before priority 5), then by `created_at` within the same priority
  - The queue is persisted — pending jobs survive app restarts
  - Queue status is visible in the Fetch Job Monitor UI

- **FR-HD-034**: Retry logic for failed chunks:
  - **Maximum retries**: 3 attempts per chunk
  - **Backoff schedule**: Exponential backoff — 2 seconds after first failure, 4 seconds after second, 8 seconds after third
  - **Retryable errors**: Network timeouts, HTTP 429 (rate limited), HTTP 500/502/503 (server errors), connection reset
  - **Non-retryable errors**: HTTP 400 (bad request — invalid instrument token or date range), HTTP 403 (auth expired — triggers token refresh flow instead of retry)
  - **On HTTP 403**: Pause all fetch jobs, trigger enctoken refresh, resume jobs after successful token refresh
  - **Retry metadata**: Each retry attempt is logged with timestamp, error message, and HTTP status code

- **FR-HD-035**: Persistent failure handling:
  - If a chunk fails after all 3 retry attempts:
    - The chunk is marked as `failed` in the job's chunk tracking
    - The job continues with the next chunk (does not abort the entire job)
    - The job's final status is `partially_completed` if some chunks succeeded and some failed
    - The job's final status is `failed` only if ALL chunks failed
  - Failed chunks are logged with full context: instrument, date range, error details, all retry attempt details
  - A notification is sent to the frontend: `{ type: "fetch:chunk_failed", data: { jobId, chunkIndex, dateRange, error } }`
  - Failed chunks can be individually retried via the UI (creates a new mini-job for just that date range)

### 4.3 Data Storage

- **FR-HD-040**: Fetched candle data is inserted into the `candles` hypertable in TimescaleDB. The table structure stores the base 1-minute data:

  ```sql
  -- Each row represents one candle for one instrument at one timestamp
  -- Primary key: (timestamp, instrument_token, interval)
  -- Hypertable partitioned by timestamp with 1-week chunk intervals
  ```

  All candle data is stored in a single `candles` table regardless of interval. The `interval` column differentiates minute vs daily data.

- **FR-HD-041**: Batch insert optimization:
  - Candles are accumulated in memory during a chunk fetch and inserted in batches
  - Batch size: 1,000 candles per INSERT statement
  - A single 60-day chunk of 1-minute data contains approximately 22,500 candles (60 days x 375 candles/day), requiring ~23 batch inserts
  - Each batch uses a multi-row INSERT with parameterized values to prevent SQL injection
  - Batches are wrapped in a transaction per chunk — if any batch within a chunk fails, the entire chunk is rolled back

- **FR-HD-042**: Upsert behavior on conflict:
  - The unique constraint is on `(timestamp, instrument_token, interval)`
  - On conflict (duplicate key), the existing row is updated with the new values:
    ```sql
    INSERT INTO candles (timestamp, instrument_token, interval, open, high, low, close, volume, oi)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (timestamp, instrument_token, interval)
    DO UPDATE SET
      open = EXCLUDED.open,
      high = EXCLUDED.high,
      low = EXCLUDED.low,
      close = EXCLUDED.close,
      volume = EXCLUDED.volume,
      oi = EXCLUDED.oi,
      updated_at = NOW();
    ```
  - This ensures idempotent fetches — re-fetching the same date range updates existing data without creating duplicates
  - Use case: corporate actions (stock splits) may cause Zerodha to retroactively adjust historical prices; re-fetching captures the adjusted values

- **FR-HD-043**: After a fetch job completes (fully or partially), update the instrument's metadata:
  - `instruments.last_fetched_at = NOW()`
  - `instruments.earliest_candle_date = MIN(timestamp)` from candles table for this instrument
  - `instruments.latest_candle_date = MAX(timestamp)` from candles table for this instrument
  - `instruments.total_candles = COUNT(*)` from candles table for this instrument
  - These metadata fields are denormalized for fast display in the UI without querying the large candles table

- **FR-HD-044**: Higher timeframe candle data is NOT stored separately. Instead, TimescaleDB continuous aggregates automatically derive 5-minute, 15-minute, 1-hour, and daily candles from the 1-minute base data:
  - Continuous aggregates are incrementally refreshed as new 1-minute data is inserted
  - This eliminates data redundancy and ensures timeframe consistency
  - See Section 9 for continuous aggregate definitions
  - The only exception: if the user explicitly fetches `day` interval data for long-term history (e.g., 10+ years), those daily candles are stored directly in the `candles` table with `interval = 'day'`

### 4.4 Scheduling

- **FR-HD-050**: Daily auto-fetch schedule:
  - **Trigger time**: 3:45 PM IST (15 minutes after market close at 3:30 PM)
  - **Implementation**: node-cron job: `'45 15 * * 1-5'` (IST timezone, Monday through Friday)
  - **Behavior**: For each instrument with `fetch_enabled = true` and `to_date = 'continuous'`:
    - Create a fetch job with `from_date = today 09:15:00` and `to_date = today 15:30:00`
    - Priority: 1 (highest, since this is the most time-sensitive fetch)
    - If a fetch job already exists for today (e.g., manual trigger earlier), skip creating a duplicate
  - **Completion target**: All daily fetches for all enabled instruments should complete by 4:00 PM IST (15 minutes after trigger, accounting for rate limiting)
  - **Estimated time**: 50 instruments x 1 API call each (1 day < 60-day limit) = 50 requests at 3/second = ~17 seconds. With overhead, comfortably under 1 minute.

- **FR-HD-051**: Catch-up fetch on startup:
  - When the application starts, check for each enabled instrument:
    - What is the `latest_candle_date` in the database?
    - What is the expected latest date (yesterday if before market close today, or today if after market close)?
    - If there is a gap between `latest_candle_date` and the expected latest date, create a catch-up fetch job
  - Catch-up jobs have priority 2 (lower than daily auto-fetch, higher than historical backfill)
  - This handles scenarios where the app was offline for days/weeks — all missing data is automatically queued for download
  - The catch-up logic runs only once per app startup, not repeatedly

- **FR-HD-052**: Non-trading day detection:
  - The system maintains a `trading_holidays` table containing NSE market holidays for the current and next calendar year
  - Holiday data source: NSE publishes the holiday calendar annually; initially populated manually, with a future enhancement to auto-fetch from NSE website
  - On weekends (Saturday, Sunday) and market holidays, the daily auto-fetch job is skipped entirely
  - Half-trading days (e.g., Muhurat trading during Diwali, typically 6:15 PM to 7:15 PM): the auto-fetch is still triggered but expects fewer candles (~60 instead of 375)
  - Special sessions (e.g., budget day extended hours): handled by letting the fetch run and storing whatever candles Zerodha returns
  - The holiday calendar is editable in Settings > Data Management for manual corrections

- **FR-HD-053**: Background execution:
  - All fetch jobs run in a background worker that does not block the main Elysia HTTP/WebSocket event loop
  - Implementation options (in order of preference):
    1. **Bun Worker** (if supported): Separate worker thread for fetch processing
    2. **setInterval-based queue processor**: A loop that processes one queue item at a time with `await` between operations, yielding to the event loop between each API call
  - Fetch operations never interfere with:
    - Live market data streaming (WebSocket)
    - REST API responsiveness
    - Trading engine operation
    - Backtest execution
  - The only shared resource is the Zerodha rate limiter — historical fetches share the 3 req/s budget with live quote requests

- **FR-HD-054**: Configurable fetch schedule:
  - The daily auto-fetch time (default: 3:45 PM IST) is configurable in Settings > Data Management
  - Time picker input with IST timezone display
  - Valid range: 3:31 PM IST (after market close) to 11:59 PM IST (same day)
  - Changing the schedule takes effect on the next trading day
  - The catch-up behavior (on startup) is always enabled and not configurable

---

## 5. Data Integrity

### 5.1 Gap Detection

After every fetch operation completes, the system analyzes the stored data for completeness gaps.

- **FR-HD-060**: Gap detection runs automatically:
  - After every fetch job transitions to `completed` or `partially_completed`
  - On demand when the user clicks "Check Gaps" for a specific instrument
  - As a scheduled daily task at 4:30 PM IST (after daily auto-fetch should be complete)
  - Results are stored in the `data_gaps` table for display in the UI

- **FR-HD-061**: Expected candle count calculation:
  - A standard trading day on NSE runs from 9:15 AM to 3:30 PM IST = 375 minutes = 375 one-minute candles
  - Expected candles for a date range = number of trading days in range x 375
  - Trading days = calendar days minus weekends minus market holidays
  - The calculation uses the `trading_holidays` table to exclude holidays

- **FR-HD-062**: Gap identification algorithm:
  ```
  For each instrument with fetch_historical = true:
    1. Query the candles table: SELECT DATE(timestamp) as date, COUNT(*) as candle_count
       FROM candles
       WHERE instrument_token = ? AND interval = 'minute'
       GROUP BY DATE(timestamp)
       ORDER BY date

    2. Generate expected trading days list for the configured date range
       (all weekdays minus holidays)

    3. Compare:
       a. Missing days: trading days with zero candles stored → gap type: MISSING_DAY
       b. Partial days: trading days with candle_count < 300 (80% of 375) → gap type: PARTIAL_DAY
       c. Note: some days legitimately have fewer candles (half-trading days, late openings due to circuit breakers)

    4. For each gap found, create/update a record in data_gaps table:
       - instrument_token
       - gap_date
       - gap_type (MISSING_DAY or PARTIAL_DAY)
       - expected_candles (375 or adjusted for half-day)
       - actual_candles (0 for missing, actual count for partial)
       - detected_at
       - resolved (boolean, default false)
  ```

- **FR-HD-063**: Special day handling to avoid false positives:
  - **Market holidays**: Days in the `trading_holidays` table are excluded from gap detection — zero candles on a holiday is expected
  - **Half-trading days** (Muhurat trading, etc.): Flagged in the holidays table with `is_half_day = true` and `expected_candles` override (e.g., 60 candles for a 1-hour session). Gap detection uses this override instead of 375.
  - **Listing date**: For IPO stocks, no candles should be expected before the listing date. The `instruments.listing_date` field (if available) is used to avoid flagging pre-listing dates as gaps.
  - **F&O expiry**: After an F&O contract expires, no new candles are expected. The `instruments.expiry` date is used to avoid flagging post-expiry dates as gaps.
  - **Circuit breaker halts**: If a stock hits an upper/lower circuit and trading is halted for part of the day, fewer candles are legitimate. These are flagged as `PARTIAL_DAY` but with a note "Possible circuit halt" rather than treated as data errors.

- **FR-HD-064**: Gap display in the UI:
  - Per-instrument gap summary: count of missing days, count of partial days, date range of earliest gap to latest gap
  - Expandable detail view: list of all gap dates with type, expected candles, actual candles
  - Calendar heat map view: months displayed as grids where each cell is a day, colored:
    - Green: complete data (375 candles +/- 5%)
    - Yellow: partial data (< 80% of expected)
    - Red: missing data (0 candles on a trading day)
    - Gray: non-trading day (weekend/holiday)
  - Sortable by severity: instruments with the most gaps appear first
  - Filter: show only instruments with gaps (hide clean instruments)

### 5.2 Gap Filling

- **FR-HD-070**: Manual gap fill:
  - In the gap detail view for an instrument, the user can select one or more gap dates and click "Fill Gaps"
  - This creates a fetch job with the selected date range(s) and priority 3
  - Multiple non-contiguous gap dates are consolidated into minimal fetch jobs (e.g., gaps on Jan 5, Jan 6, Jan 7, and Feb 10 produce two jobs: Jan 5-7 and Feb 10)
  - The user can also manually specify a date range to re-fetch via a date range picker, even if no gap was detected (useful for re-fetching after corporate actions)

- **FR-HD-071**: Automatic gap fill:
  - A toggle in Settings > Data Management: "Auto-fill detected gaps" (default: off)
  - When enabled, after gap detection completes, the system automatically creates fetch jobs for all detected gaps
  - Auto gap-fill jobs have priority 5 (lowest) to avoid interfering with daily fetches and manual operations
  - Auto gap-fill runs a maximum of once per day to prevent excessive API usage
  - A maximum of 50 gap-fill jobs are created per auto-fill run (to prevent runaway re-fetching if gap detection has issues)

- **FR-HD-072**: Gap resolution verification:
  - After a gap-fill fetch job completes, the gap detection algorithm re-runs for the specific date range
  - If the gap is resolved (candle count now meets expected threshold), the gap record is updated: `resolved = true`, `resolved_at = NOW()`
  - If the gap persists after re-fetch (e.g., Zerodha genuinely has no data for that date), the gap record is updated: `refetch_attempted = true`, `refetch_count += 1`
  - Gaps that persist after 3 re-fetch attempts are marked as `persistent = true` and excluded from future auto gap-fill runs
  - Persistent gaps are displayed differently in the UI (dimmed/grayed out) with a tooltip: "Data may not be available from Zerodha for this date"

### 5.3 Data Validation

Every candle received from Zerodha is validated before insertion into the database. Invalid candles are rejected to prevent garbage data from corrupting backtests and analytics.

- **FR-HD-080**: Price validation rules:
  - `open` must be a positive number (> 0)
  - `high` must be a positive number (> 0)
  - `low` must be a positive number (> 0)
  - `close` must be a positive number (> 0)
  - `high` must be >= `open` AND `high` must be >= `close` (high is the maximum price in the candle)
  - `low` must be <= `open` AND `low` must be <= `close` (low is the minimum price in the candle)
  - `high` must be >= `low`
  - Prices should be within a reasonable range: not negative, not zero, not absurdly large (> 1,000,000 for equity, may need adjustment for indices). Log a warning for prices outside [0.01, 500000] range but still insert (some instruments have very low or very high prices).

- **FR-HD-081**: Volume validation:
  - `volume` must be a non-negative integer (>= 0)
  - Volume of 0 is valid (can occur for the first/last candle of the day, or during low-activity periods)
  - Volume should not exceed a sanity check limit (e.g., > 1,000,000,000 triggers a warning log but not rejection, as some highly liquid instruments can have very high volumes)

- **FR-HD-082**: Timestamp validation:
  - Timestamp must be a valid date-time string parseable to a JavaScript Date object
  - For minute candles: timestamp must fall within market hours — 9:15 AM IST to 3:30 PM IST (inclusive of 9:15, exclusive of 3:30 — last candle opens at 3:29)
  - For daily candles: timestamp should be 00:00:00 of a trading day
  - Timestamp must not be in the future (beyond current time + 1 day as a safety buffer for timezone issues)
  - Timestamp must be on a weekday (Monday through Friday). Candles with Saturday/Sunday timestamps are rejected.
  - Timestamp must not fall on a known market holiday (if the holiday calendar is populated)

- **FR-HD-083**: Invalid candle handling:
  - Invalid candles are NOT inserted into the `candles` table
  - Each invalid candle is logged to the `data_validation_errors` table:
    - `instrument_token`
    - `timestamp`
    - `interval`
    - `raw_data` (the original candle array as JSON)
    - `validation_errors` (array of strings describing which rules failed, e.g., ["high < open", "timestamp on Saturday"])
    - `detected_at`
    - `fetch_job_id` (which job produced this candle)
  - A summary count of validation errors per fetch job is tracked: `data_fetch_jobs.validation_errors_count`
  - If more than 10% of candles in a single chunk fail validation, the entire chunk is flagged for review and a warning notification is sent to the UI
  - Validation errors are visible in the Fetch Job Monitor detail view

---

## 6. Storage Management UI

The Storage Management UI provides the trader with full visibility into historical data status, active fetch operations, and database maintenance tools.

### 6.1 Data Dashboard

- **FR-HD-090**: The Historical Data overview panel (accessible from Settings > Data Management or from the main sidebar as "Data Management") displays the following aggregate statistics:

  | Metric | Description | Implementation |
  |---|---|---|
  | **Instruments Enabled** | Count of instruments with `fetch_historical = true` AND `fetch_enabled = true` | `SELECT COUNT(*) FROM instruments WHERE fetch_historical = true AND fetch_enabled = true` |
  | **Total Candles Stored** | Total number of 1-minute candle rows in the candles table | Maintained as a counter in the `system_stats` table, updated after each fetch job completes. Direct COUNT(*) on candles table is too expensive for 100M+ rows. |
  | **Database Size** | On-disk size of the TimescaleDB database | `SELECT pg_database_size('fortune_theorem')` — formatted in human-readable units (MB, GB) |
  | **Candles Table Size** | Size of the candles hypertable specifically (data + indexes) | `SELECT hypertable_size('candles')` — TimescaleDB function |
  | **Compressed Size** | Size of compressed chunks vs. total | `SELECT * FROM hypertable_compression_stats('candles')` |
  | **Date Range** | Earliest candle timestamp to latest candle timestamp across all instruments | Denormalized in `system_stats` or computed as `SELECT MIN(timestamp), MAX(timestamp) FROM candles` (using hypertable index, this is fast) |
  | **Active Jobs** | Count of fetch jobs in `pending`, `queued`, or `running` state | Real-time count from `data_fetch_jobs` table |
  | **Gaps Detected** | Total number of unresolved gaps across all instruments | `SELECT COUNT(*) FROM data_gaps WHERE resolved = false` |
  | **Last Sync** | Timestamp of the most recent completed fetch job | `SELECT MAX(completed_at) FROM data_fetch_jobs WHERE status = 'completed'` |

  The dashboard auto-refreshes every 60 seconds or can be manually refreshed via a "Refresh" button.

- **FR-HD-091**: Per-instrument data card in a scrollable list/table view:

  Each configured instrument is displayed as a card or table row with:

  | Field | Description |
  |---|---|
  | **Symbol** | Trading symbol (e.g., "RELIANCE", "NIFTY 50") |
  | **Exchange** | NSE or NFO |
  | **Instrument Type** | EQ, FUT, CE, PE |
  | **Data Range** | First candle date → Last candle date (e.g., "2024-01-01 → 2025-12-31") |
  | **Total Candles** | Number of candles stored (e.g., "94,125") |
  | **Coverage** | Percentage bar showing actual vs. expected candles |
  | **Gap Status** | Icon: green check (clean), yellow warning (minor gaps), red alert (significant gaps) |
  | **Last Fetched** | Relative timestamp (e.g., "2 hours ago", "Yesterday at 3:45 PM") |
  | **Status** | Active badge (green) or Disabled badge (gray) |

  **Actions per instrument** (available as icon buttons or dropdown menu):
  - **Fetch Now**: Immediately create a fetch job for the latest missing data
  - **Fetch Full Range**: Re-fetch the entire configured date range (with confirmation: "This will re-fetch X days of data. Existing data will be updated. Continue?")
  - **View Gaps**: Navigate to the gap analysis view for this instrument
  - **View Candles**: Open a simple data viewer showing raw candle data (paginated table with timestamp, O, H, L, C, V, OI columns)
  - **Configure**: Edit the per-instrument settings (from_date, to_date, enabled, interval)
  - **Delete Data**: Delete all candle data for this instrument (with double-confirmation: "This will permanently delete X candles for SYMBOL. This cannot be undone. Type 'DELETE' to confirm.")
  - **Remove Instrument**: Remove the instrument from the fetch list (does not delete existing candle data; a separate confirmation asks if they want to delete the data too)

  **Sorting**: The list is sortable by any column (symbol, exchange, total candles, coverage, gap status, last fetched)
  **Filtering**: Filter by exchange, gap status, enabled/disabled, search by symbol
  **Pagination**: 25 instruments per page with page navigation

### 6.2 Fetch Job Monitor

- **FR-HD-100**: The Fetch Job Monitor is a dedicated panel showing all fetch jobs, organized into tabs:
  - **Active** tab: Jobs in `pending`, `queued`, or `running` state (sorted by priority, then created_at)
  - **Completed** tab: Jobs in `completed` state (sorted by completed_at descending)
  - **Failed** tab: Jobs in `failed` or `partially_completed` state (sorted by completed_at descending)
  - **All** tab: All jobs regardless of state (sorted by created_at descending)

- **FR-HD-101**: Each job entry displays:
  - **Instrument**: Trading symbol and exchange
  - **Date Range**: from_date → to_date
  - **Interval**: minute or day
  - **Status**: Badge with color (blue=pending, yellow=queued, green spinning=running, green solid=completed, red=failed, orange=partially_completed, gray=cancelled)
  - **Progress**: For running jobs — progress bar with percentage, "Chunk X of Y", estimated time remaining
  - **Candles Fetched**: Running count of candles inserted
  - **Triggered By**: schedule, manual, gap_fill, catch_up (with icon)
  - **Timing**: Created at, Started at, Completed at, Duration
  - **Error**: For failed jobs — expandable error details with full error message and retry history

- **FR-HD-102**: Cancel running jobs:
  - A "Cancel" button is available on jobs in `pending`, `queued`, or `running` state
  - Cancelling a `pending` or `queued` job: immediately moves to `cancelled` state
  - Cancelling a `running` job: signals the fetch worker to stop after the current chunk completes (does not abort mid-request to avoid data corruption). Already-fetched chunks are retained.
  - Confirmation required: "Cancel fetch job for SYMBOL (date range)? Data fetched so far will be retained."
  - A "Cancel All" button cancels all pending and queued jobs at once

- **FR-HD-103**: Retry failed jobs:
  - A "Retry" button is available on jobs in `failed` or `partially_completed` state
  - For `failed` jobs: creates a new job with the same parameters, resetting retry count
  - For `partially_completed` jobs: creates a new job covering only the failed chunks (not the entire date range)
  - The original failed job remains in history for audit purposes
  - A "Retry All Failed" button retries all failed jobs at once

- **FR-HD-104**: Job history cleanup:
  - Automatic: jobs older than 90 days in terminal states (`completed`, `failed`, `cancelled`) are purged by a daily cleanup task
  - Manual: "Clear History" button with options:
    - Clear completed jobs older than 7 / 30 / 90 days
    - Clear all failed jobs
    - Clear all job history (keeps only active jobs)
  - The system retains at least the last 100 jobs regardless of age for audit purposes

### 6.3 Data Maintenance

- **FR-HD-110**: Delete historical data for a specific instrument:
  - Accessible from the per-instrument action menu
  - Confirmation dialog with the instrument symbol and total candle count
  - Requires typing "DELETE" to confirm (prevents accidental deletion)
  - Deletes all rows from `candles` where `instrument_token = ?`
  - Also deletes associated records from `data_gaps` and resets instrument metadata (earliest/latest candle dates, total candles)
  - Deletion runs asynchronously for large datasets; progress is reported to the UI

- **FR-HD-111**: Delete historical data for a date range:
  - A "Delete Date Range" action in the Data Maintenance section
  - Inputs: instrument (select one or "All instruments"), from_date, to_date
  - Confirmation with count of candles to be deleted (pre-counted before deletion)
  - Uses TimescaleDB `drop_chunks()` where possible for efficient deletion of full time chunks, falling back to DELETE for partial chunks
  - Re-runs gap detection after deletion to update gap records

- **FR-HD-112**: TimescaleDB chunk recompression:
  - A "Recompress Chunks" button in Data Maintenance
  - Shows current compression stats: total chunks, compressed chunks, uncompressed chunks, compression ratio
  - Triggers `SELECT compress_chunk(c) FROM show_chunks('candles') c WHERE NOT is_compressed` to compress all uncompressed chunks
  - Useful after large data imports where auto-compression hasn't caught up
  - Runs asynchronously; shows progress (chunks compressed: X of Y)
  - Note: compressed chunks must be decompressed before new data can be inserted. The system handles this automatically during fetch operations.

- **FR-HD-113**: Database vacuum and analyze:
  - A "Vacuum & Analyze" button in Data Maintenance
  - Runs `VACUUM ANALYZE candles` to reclaim storage from deleted rows and update query planner statistics
  - Shows estimated duration warning: "This operation may take several minutes for large tables. The database will remain accessible but may be slower during the operation."
  - Runs asynchronously; a spinner indicates operation is in progress
  - A "Full Vacuum" option (with additional warning about table locking) is available for deep space reclamation

- **FR-HD-114**: Export candle data to CSV:
  - A "Export CSV" action available per-instrument and for custom date ranges
  - Inputs: instrument (required), from_date (optional, defaults to earliest), to_date (optional, defaults to latest), interval (optional, defaults to minute)
  - CSV format: `timestamp,open,high,low,close,volume,oi` with header row
  - Timestamps in ISO 8601 format with IST offset
  - For large exports (> 1M rows), the file is generated asynchronously and a download link is provided when ready
  - Default download location: user's Downloads folder (via browser download dialog)
  - File naming convention: `{symbol}_{exchange}_{interval}_{from}_{to}.csv` (e.g., `RELIANCE_NSE_minute_20240101_20251231.csv`)

---

## 7. API Endpoints

All endpoints are prefixed with `/api/v1/historical`. Authentication is not required (single-user local application). All responses follow the standard Fortune Theorem API response format.

### 7.1 Instrument Configuration Endpoints

#### `GET /api/v1/historical/instruments`

List instruments configured for historical data fetching.

**Query Parameters:**

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `exchange` | string | No | all | Filter by exchange: `NSE`, `NFO` |
| `segment` | string | No | all | Filter by segment: `equity`, `futures`, `options` |
| `enabled` | boolean | No | all | Filter by fetch_enabled status |
| `has_gaps` | boolean | No | all | Filter to instruments with/without data gaps |
| `search` | string | No | — | Search by tradingsymbol or name (substring match) |
| `sort` | string | No | `symbol` | Sort field: `symbol`, `exchange`, `candles`, `coverage`, `last_fetched` |
| `order` | string | No | `asc` | Sort order: `asc`, `desc` |
| `page` | integer | No | 1 | Page number |
| `limit` | integer | No | 25 | Items per page (max 100) |

**Response:**

```json
{
  "success": true,
  "data": {
    "instruments": [
      {
        "id": 1,
        "instrument_token": 256265,
        "tradingsymbol": "NIFTY 50",
        "name": "NIFTY 50",
        "exchange": "NSE",
        "segment": "INDICES",
        "instrument_type": "EQ",
        "fetch_enabled": true,
        "from_date": "2024-01-01",
        "to_date": "continuous",
        "interval": "minute",
        "include_oi": false,
        "earliest_candle_date": "2024-01-01T09:15:00+05:30",
        "latest_candle_date": "2025-12-31T15:29:00+05:30",
        "total_candles": 94125,
        "expected_candles": 94500,
        "coverage_percent": 99.6,
        "gap_count": 2,
        "last_fetched_at": "2025-12-31T15:45:00+05:30"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 25,
      "total": 52,
      "total_pages": 3
    }
  }
}
```

#### `PUT /api/v1/historical/instruments/:id`

Update fetch settings for a single instrument.

**Request Body:**

```json
{
  "fetch_enabled": true,
  "from_date": "2023-01-01",
  "to_date": "continuous",
  "interval": "minute",
  "include_oi": false
}
```

**Response:** Updated instrument object (same shape as list response item).

**Side Effects:** If `fetch_enabled` changed from `false` to `true`, or if `from_date` was extended earlier, a catch-up fetch job is automatically created.

#### `POST /api/v1/historical/instruments/bulk`

Add multiple instruments for historical data fetching in a single request.

**Request Body:**

```json
{
  "instrument_tokens": [256265, 260105, 341249, 408065],
  "settings": {
    "from_date": "2024-01-01",
    "to_date": "continuous",
    "interval": "minute",
    "include_oi": false
  },
  "auto_fetch": true
}
```

- `instrument_tokens`: Array of numeric instrument tokens to add (max 200 per request)
- `settings`: Default settings applied to all instruments (individual instruments can be configured later)
- `auto_fetch`: If `true`, immediately create fetch jobs for all added instruments

**Response:**

```json
{
  "success": true,
  "data": {
    "added": 4,
    "skipped": 0,
    "skipped_tokens": [],
    "jobs_created": 4
  }
}
```

### 7.2 Fetch Job Endpoints

#### `POST /api/v1/historical/fetch`

Trigger a manual fetch for one or more instruments.

**Request Body:**

```json
{
  "instrument_tokens": [256265],
  "from_date": "2025-01-01",
  "to_date": "2025-06-30",
  "interval": "minute",
  "priority": 3
}
```

- If `from_date` and `to_date` are omitted, fetches from the instrument's configured `from_date` to today
- If `instrument_tokens` is omitted, fetches for ALL enabled instruments (requires confirmation header: `X-Confirm: fetch-all`)

**Response:**

```json
{
  "success": true,
  "data": {
    "jobs_created": 1,
    "jobs": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440000",
        "instrument_token": 256265,
        "tradingsymbol": "NIFTY 50",
        "from_date": "2025-01-01",
        "to_date": "2025-06-30",
        "total_chunks": 4,
        "status": "pending"
      }
    ]
  }
}
```

#### `GET /api/v1/historical/jobs`

List fetch jobs with filtering.

**Query Parameters:**

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `status` | string | No | all | Filter by status: `pending`, `queued`, `running`, `completed`, `failed`, `partially_completed`, `cancelled` (comma-separated for multiple) |
| `instrument_token` | integer | No | all | Filter by instrument |
| `triggered_by` | string | No | all | Filter by trigger type: `schedule`, `manual`, `gap_fill`, `catch_up` |
| `from_date` | string | No | 30 days ago | Show jobs created after this date |
| `sort` | string | No | `created_at` | Sort field: `created_at`, `priority`, `status` |
| `order` | string | No | `desc` | Sort order |
| `page` | integer | No | 1 | Page number |
| `limit` | integer | No | 25 | Items per page (max 100) |

**Response:** Paginated list of job objects with full metadata.

#### `POST /api/v1/historical/jobs/:id/cancel`

Cancel a pending, queued, or running fetch job.

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "status": "cancelled",
    "candles_fetched_before_cancel": 12500
  }
}
```

**Error (job not cancellable):**

```json
{
  "success": false,
  "error": {
    "code": "JOB_NOT_CANCELLABLE",
    "message": "Job is already in terminal state: completed"
  }
}
```

#### `POST /api/v1/historical/jobs/:id/retry`

Retry a failed or partially completed job.

**Response:** New job object created from the failed job's parameters (for `partially_completed`, only covering failed chunks).

### 7.3 Data Analysis Endpoints

#### `GET /api/v1/historical/coverage/:token`

Get detailed data coverage information for a specific instrument.

**Path Parameters:** `token` — instrument_token (numeric)

**Response:**

```json
{
  "success": true,
  "data": {
    "instrument_token": 256265,
    "tradingsymbol": "NIFTY 50",
    "coverage": {
      "configured_from": "2024-01-01",
      "configured_to": "continuous",
      "earliest_candle": "2024-01-01T09:15:00+05:30",
      "latest_candle": "2025-12-31T15:29:00+05:30",
      "total_trading_days": 502,
      "days_with_data": 500,
      "days_without_data": 2,
      "total_candles": 187125,
      "expected_candles": 188250,
      "coverage_percent": 99.4,
      "monthly_breakdown": [
        {
          "month": "2024-01",
          "trading_days": 22,
          "days_with_data": 22,
          "candles": 8250,
          "coverage_percent": 100
        }
      ]
    }
  }
}
```

#### `GET /api/v1/historical/gaps/:token`

Get gap analysis for a specific instrument.

**Path Parameters:** `token` — instrument_token (numeric)

**Query Parameters:**

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `from_date` | string | No | configured from_date | Start of analysis range |
| `to_date` | string | No | today | End of analysis range |
| `include_resolved` | boolean | No | false | Include previously resolved gaps |

**Response:**

```json
{
  "success": true,
  "data": {
    "instrument_token": 256265,
    "tradingsymbol": "NIFTY 50",
    "total_gaps": 2,
    "gaps": [
      {
        "date": "2024-03-15",
        "type": "MISSING_DAY",
        "expected_candles": 375,
        "actual_candles": 0,
        "resolved": false,
        "persistent": false,
        "refetch_count": 0
      },
      {
        "date": "2024-07-22",
        "type": "PARTIAL_DAY",
        "expected_candles": 375,
        "actual_candles": 210,
        "resolved": false,
        "persistent": false,
        "refetch_count": 1,
        "note": "Possible circuit halt"
      }
    ]
  }
}
```

#### `GET /api/v1/historical/stats`

Get overall data storage statistics.

**Response:**

```json
{
  "success": true,
  "data": {
    "instruments_enabled": 52,
    "instruments_with_data": 52,
    "total_candles": 9750000,
    "database_size_bytes": 2147483648,
    "database_size_human": "2.0 GB",
    "candles_table_size_bytes": 1932735283,
    "candles_table_size_human": "1.8 GB",
    "compressed_size_bytes": 193273528,
    "compressed_size_human": "184 MB",
    "compression_ratio": 10.0,
    "earliest_candle": "2023-01-01T09:15:00+05:30",
    "latest_candle": "2025-12-31T15:29:00+05:30",
    "active_jobs": 3,
    "pending_jobs": 12,
    "unresolved_gaps": 8,
    "last_sync_at": "2025-12-31T15:45:00+05:30",
    "last_instrument_master_sync": "2025-12-31T06:30:00+05:30"
  }
}
```

#### `DELETE /api/v1/historical/data/:token`

Delete all historical candle data for a specific instrument.

**Path Parameters:** `token` — instrument_token (numeric)

**Headers:** `X-Confirm: delete-data` (required to prevent accidental deletion)

**Query Parameters:**

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `from_date` | string | No | all data | Delete only data from this date |
| `to_date` | string | No | all data | Delete only data up to this date |

**Response:**

```json
{
  "success": true,
  "data": {
    "instrument_token": 256265,
    "candles_deleted": 94125,
    "gaps_cleared": 2
  }
}
```

### 7.4 Export Endpoint

#### `POST /api/v1/historical/export`

Initiate a CSV export of candle data.

**Request Body:**

```json
{
  "instrument_token": 256265,
  "from_date": "2024-01-01",
  "to_date": "2024-12-31",
  "interval": "minute"
}
```

**Response (immediate for small exports, < 100K candles):**

```json
{
  "success": true,
  "data": {
    "download_url": "/api/v1/historical/export/download/abc123",
    "filename": "NIFTY_50_NSE_minute_20240101_20241231.csv",
    "rows": 94125,
    "size_estimate_bytes": 5647500
  }
}
```

**Response (async for large exports, >= 100K candles):**

```json
{
  "success": true,
  "data": {
    "export_id": "abc123",
    "status": "generating",
    "estimated_rows": 470625,
    "estimated_size_bytes": 28237500,
    "message": "Export is being generated. You will be notified when ready."
  }
}
```

---

## 8. Database Schema

### 8.1 Instruments Table

The instruments table is an extension of the instrument master with additional fields for historical data management.

```sql
CREATE TABLE instruments (
  id                    SERIAL PRIMARY KEY,
  instrument_token      INTEGER NOT NULL UNIQUE,
  exchange_token        INTEGER,
  tradingsymbol         VARCHAR(100) NOT NULL,
  name                  VARCHAR(200),
  exchange              VARCHAR(10) NOT NULL,         -- NSE, NFO
  segment               VARCHAR(20),                  -- NSE, NFO-FUT, NFO-OPT
  instrument_type       VARCHAR(10),                  -- EQ, FUT, CE, PE
  strike                DECIMAL(12, 2),               -- strike price for options
  expiry                DATE,                         -- expiry date for F&O
  tick_size             DECIMAL(8, 4),
  lot_size              INTEGER,
  last_price            DECIMAL(12, 2),

  -- Historical data management fields
  fetch_historical      BOOLEAN DEFAULT false,        -- whether this instrument is configured for historical fetch
  fetch_enabled         BOOLEAN DEFAULT true,         -- enable/disable toggle (within fetch_historical=true instruments)
  fetch_from_date       DATE,                         -- desired start date for historical data
  fetch_to_date         DATE,                         -- desired end date (NULL means "continuous" / today)
  fetch_interval        VARCHAR(10) DEFAULT 'minute', -- minute or day
  include_oi            BOOLEAN DEFAULT false,        -- include open interest in fetch

  -- Data coverage metadata (denormalized for fast UI display)
  earliest_candle_date  TIMESTAMPTZ,
  latest_candle_date    TIMESTAMPTZ,
  total_candles         BIGINT DEFAULT 0,
  last_fetched_at       TIMESTAMPTZ,

  -- Lifecycle
  is_active             BOOLEAN DEFAULT true,
  listing_date          DATE,                         -- IPO listing date if known
  deactivated_at        TIMESTAMPTZ,
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  updated_at            TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_instruments_token ON instruments(instrument_token);
CREATE INDEX idx_instruments_symbol ON instruments(tradingsymbol);
CREATE INDEX idx_instruments_exchange ON instruments(exchange);
CREATE INDEX idx_instruments_fetch ON instruments(fetch_historical, fetch_enabled) WHERE fetch_historical = true;
CREATE INDEX idx_instruments_active ON instruments(is_active) WHERE is_active = true;
```

### 8.2 Candles Hypertable

```sql
CREATE TABLE candles (
  timestamp           TIMESTAMPTZ NOT NULL,
  instrument_token    INTEGER NOT NULL,
  interval            VARCHAR(10) NOT NULL DEFAULT 'minute',  -- minute, day
  open                DECIMAL(12, 2) NOT NULL,
  high                DECIMAL(12, 2) NOT NULL,
  low                 DECIMAL(12, 2) NOT NULL,
  close               DECIMAL(12, 2) NOT NULL,
  volume              BIGINT NOT NULL DEFAULT 0,
  oi                  BIGINT NOT NULL DEFAULT 0,
  updated_at          TIMESTAMPTZ DEFAULT NOW(),

  -- Unique constraint for upsert
  UNIQUE (timestamp, instrument_token, interval)
);

-- Convert to TimescaleDB hypertable with 1-week chunks
SELECT create_hypertable('candles', 'timestamp',
  chunk_time_interval => INTERVAL '1 week',
  if_not_exists => TRUE
);

-- Indexes for common query patterns
CREATE INDEX idx_candles_token_time ON candles (instrument_token, timestamp DESC);
CREATE INDEX idx_candles_interval ON candles (interval, instrument_token, timestamp DESC);
```

### 8.3 Data Fetch Jobs Table

```sql
CREATE TABLE data_fetch_jobs (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instrument_token        INTEGER NOT NULL REFERENCES instruments(instrument_token),
  tradingsymbol           VARCHAR(100),                -- denormalized for display
  exchange                VARCHAR(10),                 -- denormalized for display
  from_date               TIMESTAMPTZ NOT NULL,
  to_date                 TIMESTAMPTZ NOT NULL,
  interval                VARCHAR(10) NOT NULL DEFAULT 'minute',
  include_oi              BOOLEAN DEFAULT false,
  priority                INTEGER DEFAULT 5,           -- 1 = highest, 10 = lowest
  status                  VARCHAR(30) NOT NULL DEFAULT 'pending',
  progress_percent        INTEGER DEFAULT 0,
  total_chunks            INTEGER DEFAULT 0,
  completed_chunks        INTEGER DEFAULT 0,
  failed_chunks           INTEGER DEFAULT 0,
  total_candles_fetched   BIGINT DEFAULT 0,
  validation_errors_count INTEGER DEFAULT 0,
  error_message           TEXT,
  retry_count             INTEGER DEFAULT 0,
  triggered_by            VARCHAR(20) NOT NULL,        -- schedule, manual, gap_fill, catch_up
  chunk_details           JSONB,                       -- Array of chunk metadata: [{from, to, status, retries, error}]
  created_at              TIMESTAMPTZ DEFAULT NOW(),
  started_at              TIMESTAMPTZ,
  completed_at            TIMESTAMPTZ,

  CONSTRAINT valid_status CHECK (status IN ('pending', 'queued', 'running', 'completed', 'partially_completed', 'failed', 'cancelled')),
  CONSTRAINT valid_priority CHECK (priority BETWEEN 1 AND 10)
);

-- Indexes
CREATE INDEX idx_fetch_jobs_status ON data_fetch_jobs(status);
CREATE INDEX idx_fetch_jobs_instrument ON data_fetch_jobs(instrument_token);
CREATE INDEX idx_fetch_jobs_created ON data_fetch_jobs(created_at DESC);
CREATE INDEX idx_fetch_jobs_active ON data_fetch_jobs(priority, created_at)
  WHERE status IN ('pending', 'queued');
```

### 8.4 Data Gaps Table

```sql
CREATE TABLE data_gaps (
  id                  SERIAL PRIMARY KEY,
  instrument_token    INTEGER NOT NULL REFERENCES instruments(instrument_token),
  gap_date            DATE NOT NULL,
  gap_type            VARCHAR(20) NOT NULL,         -- MISSING_DAY, PARTIAL_DAY
  expected_candles    INTEGER NOT NULL DEFAULT 375,
  actual_candles      INTEGER NOT NULL DEFAULT 0,
  resolved            BOOLEAN DEFAULT false,
  persistent          BOOLEAN DEFAULT false,        -- true if gap persists after multiple refetch attempts
  refetch_count       INTEGER DEFAULT 0,
  refetch_attempted   BOOLEAN DEFAULT false,
  note                TEXT,                         -- e.g., "Possible circuit halt"
  detected_at         TIMESTAMPTZ DEFAULT NOW(),
  resolved_at         TIMESTAMPTZ,

  UNIQUE (instrument_token, gap_date)
);

-- Indexes
CREATE INDEX idx_gaps_instrument ON data_gaps(instrument_token);
CREATE INDEX idx_gaps_unresolved ON data_gaps(resolved) WHERE resolved = false;
CREATE INDEX idx_gaps_persistent ON data_gaps(persistent) WHERE persistent = true;
```

### 8.5 Data Validation Errors Table

```sql
CREATE TABLE data_validation_errors (
  id                  SERIAL PRIMARY KEY,
  instrument_token    INTEGER NOT NULL,
  timestamp           TIMESTAMPTZ,
  interval            VARCHAR(10),
  raw_data            JSONB NOT NULL,               -- original candle array as JSON
  validation_errors   TEXT[] NOT NULL,               -- array of error descriptions
  fetch_job_id        UUID REFERENCES data_fetch_jobs(id),
  detected_at         TIMESTAMPTZ DEFAULT NOW()
);

-- Index for querying errors by job
CREATE INDEX idx_validation_errors_job ON data_validation_errors(fetch_job_id);
CREATE INDEX idx_validation_errors_instrument ON data_validation_errors(instrument_token);
```

### 8.6 Trading Holidays Table

```sql
CREATE TABLE trading_holidays (
  id                  SERIAL PRIMARY KEY,
  holiday_date        DATE NOT NULL UNIQUE,
  name                VARCHAR(200) NOT NULL,        -- e.g., "Republic Day", "Diwali (Muhurat Trading)"
  exchange            VARCHAR(10) DEFAULT 'NSE',    -- NSE (applies to both NSE and NFO)
  is_half_day         BOOLEAN DEFAULT false,        -- true for Muhurat trading etc.
  market_open         TIME,                         -- custom market open time for half days
  market_close        TIME,                         -- custom market close time for half days
  expected_candles    INTEGER,                      -- override candle count for half days
  year                INTEGER NOT NULL,
  created_at          TIMESTAMPTZ DEFAULT NOW()
);

-- Index
CREATE INDEX idx_holidays_date ON trading_holidays(holiday_date);
CREATE INDEX idx_holidays_year ON trading_holidays(year);
```

### 8.7 System Stats Table

```sql
CREATE TABLE system_stats (
  key                 VARCHAR(100) PRIMARY KEY,
  value               TEXT NOT NULL,
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

-- Pre-populated keys:
-- total_candles_count, earliest_candle_date, latest_candle_date,
-- last_instrument_master_sync, last_daily_fetch_at
```

---

## 9. TimescaleDB-Specific Configuration

### 9.1 Hypertable Configuration

```sql
-- Candles hypertable with 1-week chunk interval
-- Chosen because:
-- 1. 1 week of 1-min data for 50 instruments ≈ 1.4M rows per chunk (manageable)
-- 2. Compression of chunks older than 2 weeks reduces storage by 90%+
-- 3. Most backtest queries span days to months, so chunk exclusion is effective
SELECT create_hypertable('candles', 'timestamp',
  chunk_time_interval => INTERVAL '1 week',
  if_not_exists => TRUE
);
```

### 9.2 Compression Policy

```sql
-- Enable compression on the candles hypertable
ALTER TABLE candles SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'instrument_token, interval',
  timescaledb.compress_orderby = 'timestamp'
);

-- Automatically compress chunks older than 2 weeks
-- (recent data stays uncompressed for fast inserts and updates)
SELECT add_compression_policy('candles', INTERVAL '2 weeks');
```

**Compression rationale:**
- Segment by `instrument_token` and `interval` because queries almost always filter by these columns
- Order by `timestamp` because queries scan time ranges
- 2-week delay ensures recent data (which may be re-fetched or updated) remains uncompressed
- Expected compression ratio: 10:1 to 15:1 for OHLCV data

### 9.3 Continuous Aggregates

```sql
-- 5-minute candles derived from 1-minute data
CREATE MATERIALIZED VIEW candles_5min
WITH (timescaledb.continuous) AS
SELECT
  time_bucket('5 minutes', timestamp) AS timestamp,
  instrument_token,
  '5minute'::varchar AS interval,
  FIRST(open, timestamp) AS open,
  MAX(high) AS high,
  MIN(low) AS low,
  LAST(close, timestamp) AS close,
  SUM(volume) AS volume,
  LAST(oi, timestamp) AS oi
FROM candles
WHERE interval = 'minute'
GROUP BY time_bucket('5 minutes', timestamp), instrument_token;

-- 15-minute candles
CREATE MATERIALIZED VIEW candles_15min
WITH (timescaledb.continuous) AS
SELECT
  time_bucket('15 minutes', timestamp) AS timestamp,
  instrument_token,
  '15minute'::varchar AS interval,
  FIRST(open, timestamp) AS open,
  MAX(high) AS high,
  MIN(low) AS low,
  LAST(close, timestamp) AS close,
  SUM(volume) AS volume,
  LAST(oi, timestamp) AS oi
FROM candles
WHERE interval = 'minute'
GROUP BY time_bucket('15 minutes', timestamp), instrument_token;

-- 1-hour candles
CREATE MATERIALIZED VIEW candles_1hour
WITH (timescaledb.continuous) AS
SELECT
  time_bucket('1 hour', timestamp) AS timestamp,
  instrument_token,
  '60minute'::varchar AS interval,
  FIRST(open, timestamp) AS open,
  MAX(high) AS high,
  MIN(low) AS low,
  LAST(close, timestamp) AS close,
  SUM(volume) AS volume,
  LAST(oi, timestamp) AS oi
FROM candles
WHERE interval = 'minute'
GROUP BY time_bucket('1 hour', timestamp), instrument_token;

-- Daily candles (derived from 1-minute, NOT from the day-interval direct fetches)
CREATE MATERIALIZED VIEW candles_daily_agg
WITH (timescaledb.continuous) AS
SELECT
  time_bucket('1 day', timestamp) AS timestamp,
  instrument_token,
  'day'::varchar AS interval,
  FIRST(open, timestamp) AS open,
  MAX(high) AS high,
  MIN(low) AS low,
  LAST(close, timestamp) AS close,
  SUM(volume) AS volume,
  LAST(oi, timestamp) AS oi
FROM candles
WHERE interval = 'minute'
GROUP BY time_bucket('1 day', timestamp), instrument_token;

-- Refresh policies for continuous aggregates
-- Refresh covers the last 2 days to catch any late-arriving data
SELECT add_continuous_aggregate_policy('candles_5min',
  start_offset => INTERVAL '2 days',
  end_offset => INTERVAL '1 minute',
  schedule_interval => INTERVAL '5 minutes');

SELECT add_continuous_aggregate_policy('candles_15min',
  start_offset => INTERVAL '2 days',
  end_offset => INTERVAL '1 minute',
  schedule_interval => INTERVAL '15 minutes');

SELECT add_continuous_aggregate_policy('candles_1hour',
  start_offset => INTERVAL '2 days',
  end_offset => INTERVAL '1 minute',
  schedule_interval => INTERVAL '1 hour');

SELECT add_continuous_aggregate_policy('candles_daily_agg',
  start_offset => INTERVAL '3 days',
  end_offset => INTERVAL '1 hour',
  schedule_interval => INTERVAL '1 day');
```

### 9.4 Retention Policy

```sql
-- Retention policy: drop raw 1-minute candle chunks older than 3 years
-- Daily candles (interval = 'day') are retained indefinitely
-- Note: this only drops minute-interval data; day-interval data is in separate chunks
-- since we segment by interval, this needs careful configuration

-- For now, no automatic retention policy is applied.
-- The user can manually delete old data via the Data Maintenance UI.
-- A retention policy can be added later if storage becomes a concern:
-- SELECT add_retention_policy('candles', INTERVAL '3 years');
```

### 9.5 Space Estimation

| Instruments | Duration | Candles (est.) | Uncompressed Size (est.) | Compressed Size (est.) |
|---|---|---|---|---|
| 50 (NIFTY 50 stocks) | 1 year | ~4.7M | ~600 MB | ~60 MB |
| 50 | 3 years | ~14.1M | ~1.8 GB | ~180 MB |
| 200 (all F&O stocks) | 1 year | ~18.8M | ~2.4 GB | ~240 MB |
| 200 | 3 years | ~56.3M | ~7.1 GB | ~710 MB |
| 200 + all NIFTY/BN weekly options | 1 year | ~100M+ | ~12.5 GB | ~1.25 GB |

**Assumptions:**
- 252 trading days per year
- 375 candles per day per instrument
- ~128 bytes per uncompressed candle row (including indexes)
- 10:1 compression ratio

---

## 10. Edge Cases & Special Handling

### 10.1 Corporate Actions

- **Stock splits**: Zerodha provides adjusted historical data after a stock split. If a stock that was trading at Rs.2000 undergoes a 1:10 split, historical candles will show adjusted prices (Rs.200) retroactively.
- **Bonuses**: Similar to splits, historical data may be adjusted for bonus issues.
- **Handling**: After a known corporate action event, trigger a re-fetch of historical data for the affected instrument for the date range prior to the corporate action. This ensures the stored data reflects adjusted prices.
- **Detection**: Corporate actions are not automatically detected. The trader must manually trigger re-fetches when they know a corporate action has occurred. A future enhancement could monitor NSE announcements for auto-detection.
- **Documentation**: All candle data stored in Fortune Theorem uses Zerodha's adjusted prices. This matches Zerodha's default behavior and is the standard for backtesting (adjusted prices prevent false signals from price discontinuities).

### 10.2 New IPO Listings

- Historical data is only available from the listing date forward
- Attempting to fetch data before the listing date returns an empty candle array (not an error)
- The system handles empty responses gracefully — no candles inserted, job marked as completed (not failed)
- If `instruments.listing_date` is known, the system automatically adjusts `from_date` to the listing date to avoid unnecessary API calls

### 10.3 Instrument Token Changes

- In rare cases, Zerodha may change an instrument's token (e.g., after a stock name change or corporate restructuring)
- The instrument master sync (FR-HD-011) handles this: the old token's instrument is deactivated, and a new instrument with the new token is created
- Historical data under the old token remains valid and queryable
- The trader must manually add the new token to the fetch configuration
- A future enhancement could detect token changes by matching tradingsymbol and automatically migrate fetch configuration

### 10.4 F&O Contract Expiry

- F&O contracts have defined expiry dates (weekly or monthly)
- After expiry, no new candle data is generated — the contract ceases to trade
- Historical data for expired contracts remains stored and valid for backtesting
- The instrument master sync marks expired contracts as `is_active = false`
- The daily auto-fetch skips inactive instruments automatically
- Storage consideration: expired option contracts accumulate over time. With weekly expiries, hundreds of option contracts expire every week. The trader should periodically review and optionally delete data for expired contracts they no longer need for backtesting.

### 10.5 Zerodha API Downtime

- If Zerodha's API is unreachable during a scheduled fetch:
  - The fetch job's chunks will fail with network errors and be retried per the retry policy (FR-HD-034)
  - If all retries fail, the job is marked as `failed`
  - The catch-up mechanism (FR-HD-051) ensures the data is fetched on the next successful attempt
- If Zerodha's API returns unexpected responses (HTML error pages, malformed JSON):
  - The response is logged in full for debugging
  - The chunk is treated as a retryable error

### 10.6 Duplicate Data

- The upsert mechanism (FR-HD-042) ensures that re-fetching the same date range never creates duplicate candle rows
- The unique constraint on `(timestamp, instrument_token, interval)` enforces this at the database level
- Re-fetching the same data is safe and idempotent — it simply updates existing rows with the latest values from Zerodha

### 10.7 Timezone Handling

- **Storage timezone**: All timestamps are stored as `TIMESTAMPTZ` (timestamp with time zone) in TimescaleDB
- **Zerodha response timezone**: Zerodha returns timestamps in IST (UTC+05:30), e.g., `"2025-01-02T09:15:00+0530"`
- **Internal processing**: All timestamp comparisons, date range calculations, and market hour checks use IST
- **Display**: The frontend displays all timestamps in IST
- **No UTC conversion**: Since this is an India-only trading platform, all timestamps remain in IST throughout the stack. There is no conversion to UTC.
- **DST**: India does not observe daylight saving time, so IST is a fixed offset (UTC+05:30) year-round. No DST-related edge cases exist.

### 10.8 Large-Scale Backfill

When a trader first sets up the platform and wants to backfill 3+ years of historical data for 50+ instruments:

- **Estimated API calls**: 50 instruments x 365 days/year x 3 years / 60 days per chunk = 50 x 19 chunks = 950 API calls
- **Estimated time at 3 req/s**: ~317 seconds = ~5.3 minutes (API time only, excluding processing)
- **Estimated data volume**: ~14.1M candles, ~1.8 GB uncompressed, ~180 MB compressed
- **Strategy**: Jobs are processed in priority order. The trader can continue using other platform features while the backfill runs in the background. Progress is visible in the Fetch Job Monitor.
- **Recommendation**: The UI should display an estimated completion time for large backfill operations so the trader knows what to expect.

---

## 11. Performance Requirements

### 11.1 Fetch Performance

| Metric | Target | Notes |
|---|---|---|
| Single instrument, 1 day of 1-min data | < 2 seconds | 1 API call + 1 batch insert |
| Single instrument, 1 year of 1-min data | < 10 minutes | 7 API calls (rate-limited) + 7 batch inserts |
| 50 instruments, 1 day each | < 1 minute | 50 API calls at 3/s = ~17 seconds + insert overhead |
| 50 instruments, 1 year each | < 3 hours | 350 API calls at 3/s = ~117 seconds API time + insert overhead |
| Batch insert, 1000 candles | < 100ms | Single INSERT ... ON CONFLICT statement |

### 11.2 Query Performance

| Query | Target | Index Used |
|---|---|---|
| 1 month of 1-min candles for 1 instrument | < 200ms | `idx_candles_token_time` |
| 1 year of 1-min candles for 1 instrument | < 1 second | `idx_candles_token_time` + chunk exclusion |
| 1 day of 5-min candles (continuous aggregate) | < 50ms | Continuous aggregate materialized view |
| Gap detection for 1 instrument, 1 year | < 500ms | `idx_candles_token_time` + GROUP BY date |
| Total candle count across all instruments | < 10ms | Denormalized in `system_stats` |
| Instrument list with coverage metadata | < 100ms | Denormalized fields on `instruments` table |

### 11.3 Storage Efficiency

| Metric | Target |
|---|---|
| Compression ratio | > 10:1 for chunks older than 2 weeks |
| Continuous aggregate refresh lag | < 10 minutes after new data insertion |
| Index bloat | < 20% overhead after vacuum |

---

## 12. Acceptance Criteria

- **AC-1**: Can configure 50+ instruments for historical data fetching through the Settings UI. Instruments can be added individually via search/autocomplete or in bulk via preset buttons. Each instrument can have its date range and interval independently configured.

- **AC-2**: Fetching 1 year (252 trading days) of 1-minute candle data for a single instrument completes within 10 minutes, including all 7 chunk fetches (rate-limited at 3 req/s), data validation, and batch insertion into TimescaleDB. The fetch progress is visible in real-time via the Fetch Job Monitor.

- **AC-3**: Daily auto-fetch, triggered at 3:45 PM IST, captures all market data for all enabled instruments (up to 200) and completes by 4:00 PM IST. The auto-fetch correctly skips weekends and market holidays. Catch-up fetch on app startup correctly identifies and fills any missing dates.

- **AC-4**: Gap detection correctly identifies missing trading days (zero candles) and partial days (< 80% of expected candles). It correctly excludes weekends, market holidays, and half-trading days from gap analysis. The gap calendar heat map accurately visualizes data coverage.

- **AC-5**: Data stored in TimescaleDB is queryable for backtesting within 200ms for 1 month of 1-minute candles for a single instrument, and within 1 second for 1 year of 1-minute candles. Higher timeframe queries via continuous aggregates (5m, 15m, 1h, daily) complete within 50ms for typical chart display ranges.

- **AC-6**: The Storage Dashboard displays accurate, up-to-date statistics including total instruments, total candles, database size, compression ratio, date range coverage, active job count, and unresolved gap count. Per-instrument data cards show correct coverage percentages and gap statuses.

- **AC-7**: Data validation correctly rejects candles with invalid prices (negative, zero, high < low), invalid timestamps (outside market hours, weekends), and logs all validation errors for review. Invalid candles do not appear in the candles table.

- **AC-8**: The upsert mechanism correctly handles re-fetching the same date range without creating duplicate candles. Re-fetching after a corporate action (stock split) correctly updates historical prices to adjusted values.

- **AC-9**: Fetch job lifecycle works correctly: jobs can be created (manual, scheduled, gap-fill), progress is tracked in real-time, running jobs can be cancelled (with data retention for completed chunks), and failed jobs can be retried (covering only failed chunks for partially-completed jobs).

- **AC-10**: Instrument master sync downloads and parses the NSE and NFO instrument CSV files daily at 6:30 AM IST, correctly upserting new instruments and deactivating expired/removed instruments. Manual sync trigger works on demand.

---

> **Related Documents:**
> - [02-tech-stack-architecture.md](../00-OVERVIEW/02-tech-stack-architecture.md) — Tech stack details for TimescaleDB, Bun, Elysia
> - [15-BROKER-INTEGRATIONS](../15-BROKER-INTEGRATIONS/) — Zerodha enctoken authentication and API details
> - [16-DATABASE](../16-DATABASE/) — TimescaleDB schema, hypertable configuration, migration strategy
> - [03-BACKTESTING](../03-BACKTESTING/) — How the backtesting engine consumes historical candle data
