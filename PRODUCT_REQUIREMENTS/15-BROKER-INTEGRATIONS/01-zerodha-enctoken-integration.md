# 01 - Zerodha Enctoken Integration

## 1. Purpose

Fortune Theorem uses Zerodha exclusively as a **market data provider** via the unofficial enctoken authentication mechanism. This approach replicates the session that Zerodha's own web trading platform (Kite) uses internally, allowing programmatic access to all market data endpoints without requiring a paid Kite Connect API subscription.

### 1.1 Cost Advantage

- **Zero API cost**: No Kite Connect subscription required, saving approximately Rs. 2,000/month (Rs. 24,000/year).
- **No per-request charges**: Unlike the official Kite Connect API which has tiered pricing, the enctoken approach has no per-call billing.
- **No app registration**: No need to register an application on the Kite Connect developer portal.

### 1.2 Data Services Provided by Zerodha

Zerodha serves as the source for all four categories of market data consumed by the platform:

| Data Category | Description | Update Frequency |
|---|---|---|
| **Historical OHLCV Candles** | Open, High, Low, Close, Volume (and optionally Open Interest) candle data across multiple timeframes (1-minute through daily). Used for backtesting and charting. | On-demand fetch, stored in TimescaleDB |
| **Live Quote Snapshots** | Full quote data including LTP, OHLC, volume, OI, bid/ask depth for any instrument. Used for option chain building, quick price checks, and as WebSocket fallback. | Polled as needed (REST) |
| **Instrument Master CSV** | Complete list of all tradable instruments across exchanges (NSE, NFO, BSE, MCX) with metadata: token mappings, lot sizes, tick sizes, expiry dates, strike prices. | Downloaded once daily |
| **Real-Time WebSocket Tick Streaming** | Binary WebSocket feed providing sub-second LTP, quote, and full-depth market data for subscribed instruments. Powers live dashboards, paper trading, and live trading signal generation. | Continuous stream during market hours |

### 1.3 Explicit Exclusions

Zerodha is **NOT** used for any of the following. These functions are handled by Flattrade:

- Order placement (buy/sell/modify/cancel)
- Order status and order book queries
- Position and holdings data
- Margin and fund balance queries
- Trade book and fill history
- GTT (Good Till Triggered) orders
- Basket orders

This separation exists by design: Zerodha provides the data layer at zero cost, while Flattrade provides the execution layer via its free official API.

---

## 2. Authentication Flow

The enctoken authentication replicates Zerodha's web login flow programmatically. It is a two-step process: credential submission followed by TOTP-based two-factor authentication. The resulting session cookie (`enctoken`) is then used as a bearer token for all subsequent API calls.

### 2.1 Login Step 1 -- Credential Submission

- **FR-ZRD-001**: The system shall authenticate with Zerodha by sending a POST request to `https://kite.zerodha.com/api/login`.

**Request specification:**

| Field | Value |
|---|---|
| Method | POST |
| URL | `https://kite.zerodha.com/api/login` |
| Content-Type | `application/x-www-form-urlencoded` |
| Body: `user_id` | Zerodha client ID (e.g., `AB1234`). Sourced from `ZERODHA_USER_ID` environment variable. |
| Body: `password` | Zerodha login password. Sourced from `ZERODHA_PASSWORD` environment variable. |

**Response specification:**

| HTTP Status | Meaning | Action |
|---|---|---|
| 200 | Success | Parse JSON response body. Extract the `data.request_id` field. This value is required for the TOTP step. |
| 403 | Invalid credentials | Log the error. Mark Zerodha connection status as `auth_failed`. Display a clear error in the UI indicating incorrect user ID or password. Do not retry automatically. |
| 429 | Too many login attempts | Log the error. Back off for 5 minutes before allowing another attempt. Display warning to the user. |
| 5xx | Zerodha server error | Retry up to 2 times with 5-second delays. If all retries fail, mark status as `server_error`. |

**Response body (success):**
```json
{
  "status": "success",
  "data": {
    "request_id": "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    "user_id": "AB1234"
  }
}
```

**Implementation location:** `server/src/services/auth/zerodha-auth.ts`

### 2.2 Login Step 2 -- Two-Factor Authentication (TOTP)

- **FR-ZRD-002**: After successful credential submission, the system shall complete authentication by submitting a TOTP code via POST request to `https://kite.zerodha.com/api/twofa`.

**Request specification:**

| Field | Value |
|---|---|
| Method | POST |
| URL | `https://kite.zerodha.com/api/twofa` |
| Content-Type | `application/x-www-form-urlencoded` |
| Body: `request_id` | The `request_id` value obtained from the Step 1 response. |
| Body: `twofa_value` | A 6-digit TOTP code, generated programmatically from the TOTP secret. |
| Body: `twofa_type` | Literal string `"totp"`. |
| Body: `user_id` | Same Zerodha client ID used in Step 1. |

**TOTP code generation:**

The system generates TOTP codes programmatically using the user's TOTP secret (sourced from `ZERODHA_TOTP_SECRET` environment variable). This is the same Base32-encoded secret that would be entered into an authenticator app (Google Authenticator, Authy, etc.) during Zerodha's 2FA setup.

- Use a TOTP library compatible with Bun (e.g., `otpauth` npm package).
- Algorithm: SHA-1 (Zerodha's default).
- Digits: 6.
- Period: 30 seconds.
- The code must be generated immediately before submission to avoid timing issues. If the current TOTP window is within 3 seconds of expiry, wait for the next window before generating and submitting.

- **FR-ZRD-003**: Upon successful TOTP submission, the system shall extract the `enctoken` value from the `Set-Cookie` response header.

**Response specification:**

| HTTP Status | Meaning | Action |
|---|---|---|
| 200 | Success | Extract `enctoken` from the `Set-Cookie` header. The cookie is set as `enctoken=<token_value>; Path=/; ...`. Parse the token value (URL-decode if necessary). |
| 403 | Invalid TOTP code | Log the error. If the code was generated programmatically, this likely indicates a clock skew issue or incorrect TOTP secret. Display error to user. |
| 5xx | Zerodha server error | Retry up to 2 times with 5-second delays. |

**Set-Cookie header parsing:**

The response includes multiple `Set-Cookie` headers. The system must:
1. Iterate through all `Set-Cookie` headers in the response.
2. Find the one that starts with `enctoken=`.
3. Extract the token value (everything between `enctoken=` and the next `;`).
4. URL-decode the extracted value (the token may contain URL-encoded characters).

**Example Set-Cookie header:**
```
Set-Cookie: enctoken=<long_base64_encoded_string>; Path=/; Expires=...; HttpOnly; Secure
```

### 2.3 Token Management

- **FR-ZRD-004**: The system shall store the obtained enctoken in the database (`auth_tokens` table), encrypted at rest using AES-256 encryption via `server/src/utils/crypto.ts`.

  **Storage schema (auth_tokens table):**

  | Column | Type | Description |
  |---|---|---|
  | `id` | SERIAL PRIMARY KEY | Auto-incrementing identifier |
  | `broker` | VARCHAR(20) | `"zerodha"` |
  | `token_type` | VARCHAR(20) | `"enctoken"` |
  | `encrypted_token` | TEXT | AES-256 encrypted enctoken value |
  | `user_id` | VARCHAR(20) | Zerodha client ID |
  | `obtained_at` | TIMESTAMPTZ | Timestamp when the token was obtained |
  | `expires_at` | TIMESTAMPTZ | Estimated expiry (obtained_at + 24 hours) |
  | `is_valid` | BOOLEAN | Whether the token is currently considered valid |
  | `created_at` | TIMESTAMPTZ | Row creation timestamp |
  | `updated_at` | TIMESTAMPTZ | Row update timestamp |

- **FR-ZRD-005**: The system shall treat the enctoken as valid for approximately 24 hours from the time it was obtained. The exact expiry time is not provided by Zerodha and varies; therefore, the system shall detect token expiry reactively by monitoring for HTTP 403 responses from any Zerodha API call.

  **Expiry detection logic:**
  - On any HTTP 403 response from a Zerodha API endpoint, immediately mark the stored enctoken as `is_valid = false`.
  - Broadcast a `zerodha:token_expired` event on the internal event bus.
  - All pending and queued Zerodha API requests shall be paused until a new token is obtained.
  - The WebSocket connection (if active) will also disconnect upon token expiry; handle this via the WebSocket reconnection flow.

- **FR-ZRD-006**: The system shall implement an automatic daily token refresh mechanism. The auto-login shall be scheduled to run at **8:30 AM IST** every trading day (Monday through Friday, excluding NSE holidays).

  **Auto-refresh flow:**
  1. At 8:30 AM IST, the scheduler triggers the Zerodha login flow (Step 1 + Step 2).
  2. If successful, the new enctoken replaces the old one in the database.
  3. The WebSocket connection is re-established with the new token.
  4. All market data services are notified of the refreshed token.
  5. A `zerodha:token_refreshed` event is broadcast on the internal event bus.
  6. The UI status indicator updates to show "Zerodha: Connected".

  **Scheduling implementation:** Use the `server/src/engine/scheduler.ts` module with IST-aware cron scheduling.

- **FR-ZRD-007**: If the auto-login fails (network error, changed password, TOTP secret rotation, Zerodha server down), the system shall:
  1. Log the failure with full error details.
  2. Retry up to 3 times with 60-second intervals.
  3. If all retries fail, emit a `zerodha:auth_failed` event.
  4. Display a prominent, non-dismissible warning banner in the UI header: **"Zerodha login failed. Market data unavailable. Click here to retry."**
  5. Provide a manual "Retry Login" button in both the warning banner and the Settings page.
  6. All market data dependent features (live quotes, WebSocket streaming, historical data fetching) shall display degraded state indicators.

- **FR-ZRD-008**: All HTTP API calls to Zerodha endpoints shall include the enctoken in the `Authorization` header using the following format:

  ```
  Authorization: enctoken <token_value>
  ```

  Note: This is **not** a standard Bearer token format. The literal string `enctoken` precedes the token value, separated by a single space.

---

## 3. API Endpoints (All Proxied Through Backend)

All Zerodha API calls originate from the backend server process. The frontend never communicates directly with Zerodha servers. This is required because:
- Zerodha API endpoints do not support CORS (Cross-Origin Resource Sharing).
- The enctoken must never be exposed to the frontend/browser.
- Rate limiting and request queuing are enforced server-side.

### 3.1 Instrument Master

- **FR-ZRD-010**: The system shall download instrument master data from Zerodha at the endpoint `GET https://api.kite.trade/instruments/{exchange}`.

  **Supported exchanges:**

  | Exchange Code | Full Name | Priority | Scope |
  |---|---|---|---|
  | `NSE` | National Stock Exchange (Equity) | Primary (v1) | All equity instruments |
  | `NFO` | NSE Futures & Options | Primary (v1) | All F&O contracts |
  | `BSE` | Bombay Stock Exchange | Future | Deferred to post-v1 |
  | `MCX` | Multi Commodity Exchange | Future | Deferred to post-v1 |

  **Response format:** The response is a **CSV file** (not JSON), with `Content-Type: text/csv`. The first row is a header row.

  **CSV columns:**

  | Column | Type | Description | Example |
  |---|---|---|---|
  | `instrument_token` | Integer | Unique numeric identifier used in API calls and WebSocket subscriptions | `408065` |
  | `exchange_token` | Integer | Exchange-specific numeric identifier | `1594` |
  | `tradingsymbol` | String | Human-readable trading symbol | `INFY`, `NIFTY23JUN24000CE` |
  | `name` | String | Company/instrument name | `INFOSYS LIMITED` |
  | `last_price` | Float | Last traded price (may be 0 outside market hours) | `1456.50` |
  | `expiry` | Date (YYYY-MM-DD) | Contract expiry date (empty for equity) | `2023-06-29` |
  | `strike` | Float | Strike price (0 for equity and futures) | `24000.0` |
  | `tick_size` | Float | Minimum price movement | `0.05` |
  | `lot_size` | Integer | Contract lot size (1 for equity) | `50` |
  | `instrument_type` | String | Type of instrument | `EQ`, `FUT`, `CE`, `PE` |
  | `segment` | String | Market segment | `NSE`, `NFO-FUT`, `NFO-OPT` |
  | `exchange` | String | Exchange code | `NSE`, `NFO` |

- **FR-ZRD-011**: The instrument master shall be downloaded and parsed daily, triggered after **6:00 AM IST**. Zerodha regenerates the instrument master file once daily, typically in the early morning. Downloading before 6 AM may retrieve stale data from the previous day.

  **Download schedule:**
  - Primary trigger: 6:15 AM IST daily (trading days only).
  - Fallback trigger: On first Zerodha API request of the day if instrument data is older than 24 hours.
  - Manual trigger: Available via `POST /api/market-data/instruments/refresh` endpoint and Settings UI.

- **FR-ZRD-012**: Parsed instrument data shall be stored in the `instruments` table in the database. The table shall be refreshed daily using an upsert strategy (insert new instruments, update changed fields, soft-delete instruments no longer present in the CSV).

  **Upsert strategy:**
  1. Download the full CSV for each exchange (NSE, NFO).
  2. Parse all rows into instrument objects.
  3. For each instrument:
     - If `instrument_token` exists in the database: update all fields.
     - If `instrument_token` does not exist: insert as a new row.
  4. For instruments in the database that are **not** present in today's CSV: set `is_active = false` (soft delete). Do not hard-delete because historical references may point to these instruments.

- **FR-ZRD-013**: The system shall maintain a bidirectional mapping between `instrument_token` (numeric, used in all API calls and WebSocket subscriptions) and `tradingsymbol` (human-readable, used in UI and user-facing contexts).

  **Lookup functions (in `server/src/db/queries/instruments.ts`):**
  - `getInstrumentByToken(token: number): Promise<Instrument | null>` -- Lookup by numeric token.
  - `getInstrumentBySymbol(exchange: string, tradingsymbol: string): Promise<Instrument | null>` -- Lookup by exchange and symbol.
  - `searchInstruments(query: string, exchange?: string): Promise<Instrument[]>` -- Full-text search for typeahead.
  - `getInstrumentTokens(symbols: Array<{exchange: string, tradingsymbol: string}>): Promise<Map<string, number>>` -- Bulk lookup for converting user-selected symbols to tokens.

- **FR-ZRD-014**: For NFO (F&O) instruments, the system shall parse and store the following derivative-specific fields from both the CSV columns and the `tradingsymbol` format:

  **Fields parsed from CSV columns:**
  - `expiry`: Contract expiry date.
  - `strike`: Strike price (0 for futures).
  - `instrument_type`: `FUT` for futures, `CE` for call options, `PE` for put options.

  **Fields derived from tradingsymbol parsing:**

  NFO tradingsymbols follow predictable patterns:
  - Futures: `{UNDERLYING}{YY}{MMM}FUT` -- e.g., `NIFTY23JUNFUT`
  - Options: `{UNDERLYING}{YY}{MMM}{STRIKE}{CE|PE}` -- e.g., `NIFTY23JUN24000CE`
  - Weekly options: `{UNDERLYING}{YY}{D}{DD}{STRIKE}{CE|PE}` -- e.g., `NIFTY2361524000CE` (where `6` = June, `15` = date)

  The system shall derive:
  - `underlying`: The base instrument (e.g., `NIFTY`, `BANKNIFTY`, `INFY`).
  - `expiry_type`: `monthly` or `weekly` (based on whether it's the last Thursday of the month).
  - `is_index`: Whether the underlying is an index (NIFTY, BANKNIFTY, FINNIFTY, MIDCPNIFTY) or a stock.

### 3.2 Historical Data (OHLCV Candles)

- **FR-ZRD-020**: The system shall fetch historical OHLCV candle data from Zerodha at the endpoint:

  ```
  GET https://kite.zerodha.com/oms/instruments/historical/{instrument_token}/{interval}
  ```

  **Important:** For the unofficial enctoken approach, use the `kite.zerodha.com/oms` base URL, **not** `api.kite.trade`. The `api.kite.trade` domain requires a valid Kite Connect `api_key` and `access_token`, which are not available in the enctoken flow.

  **Path parameters:**

  | Parameter | Type | Description | Example |
  |---|---|---|---|
  | `instrument_token` | Integer | Numeric instrument identifier from instrument master | `408065` |
  | `interval` | String | Candle timeframe | `minute`, `day` |

  **Supported intervals:**

  | Interval | Description | Primary Use |
  |---|---|---|
  | `minute` | 1-minute candles | Backtesting, intraday charting |
  | `3minute` | 3-minute candles | Alternative timeframe |
  | `5minute` | 5-minute candles | Swing analysis |
  | `10minute` | 10-minute candles | Positional analysis |
  | `15minute` | 15-minute candles | Swing analysis |
  | `30minute` | 30-minute candles | Positional analysis |
  | `60minute` | 1-hour candles | Positional analysis |
  | `day` | Daily candles | Long-term analysis, EOD data |

  **Query parameters:**

  | Parameter | Type | Required | Description | Format |
  |---|---|---|---|---|
  | `from` | String | Yes | Start date/time | `YYYY-MM-DD+HH:MM:SS` (note: `+` not space) |
  | `to` | String | Yes | End date/time | `YYYY-MM-DD+HH:MM:SS` |
  | `oi` | Integer | No | Include open interest | `1` to include, omit otherwise |

- **FR-ZRD-021**: The historical data response shall be parsed from the following JSON structure:

  ```json
  {
    "status": "success",
    "data": {
      "candles": [
        ["2023-06-15T09:15:00+0530", 19450.05, 19455.30, 19448.10, 19452.75, 1234567, 98765],
        ["2023-06-15T09:16:00+0530", 19452.75, 19460.00, 19451.50, 19458.20, 987654, 98800]
      ]
    }
  }
  ```

  **Candle array element ordering:**

  | Index | Field | Type | Description |
  |---|---|---|---|
  | 0 | `timestamp` | String (ISO 8601) | Candle open time with IST offset (+0530) |
  | 1 | `open` | Float | Opening price |
  | 2 | `high` | Float | Highest price |
  | 3 | `low` | Float | Lowest price |
  | 4 | `close` | Float | Closing price |
  | 5 | `volume` | Integer | Traded volume |
  | 6 | `oi` | Integer (optional) | Open interest (only present if `oi=1` was requested) |

- **FR-ZRD-022**: The system shall enforce a rate limit of **maximum 3 requests per second** for historical data API calls. Implementation shall use a token bucket or leaky bucket request queue.

  **Rate limiter specification:**
  - Maximum burst: 3 requests.
  - Refill rate: 3 tokens per second.
  - Queue depth: up to 100 pending requests.
  - If the queue is full, reject new requests with a `429` status to the internal caller.
  - Log a warning when queue depth exceeds 50 requests.

- **FR-ZRD-023**: The system shall respect Zerodha's maximum data range limits per request:

  | Interval | Maximum Date Range Per Request |
  |---|---|
  | `minute` | 60 days |
  | `3minute` | 100 days |
  | `5minute` | 100 days |
  | `10minute` | 100 days |
  | `15minute` | 200 days |
  | `30minute` | 200 days |
  | `60minute` | 400 days |
  | `day` | 2000 days (~5.5 years) |

- **FR-ZRD-024**: For date ranges exceeding the per-request limit, the system shall automatically split the request into multiple chunks, each respecting the maximum range for the given interval. Chunks shall be fetched sequentially (to respect rate limits) and results concatenated in chronological order.

  **Chunking algorithm:**
  1. Calculate total requested range in days.
  2. Determine chunk size based on interval (from table above).
  3. Generate non-overlapping date ranges covering the full requested period.
  4. Fetch each chunk sequentially, respecting the 3 req/s rate limit.
  5. Concatenate results, removing any duplicate candles at chunk boundaries.
  6. Return the full dataset to the caller.

- **FR-ZRD-025**: Fetched candle data shall be stored in the TimescaleDB `candles` hypertable. The hypertable is partitioned by time for efficient range queries during backtesting.

  **Table schema (candles hypertable):**

  | Column | Type | Description |
  |---|---|---|
  | `timestamp` | TIMESTAMPTZ | Candle open time (IST stored as UTC) |
  | `instrument_token` | INTEGER | Foreign key to instruments table |
  | `interval` | VARCHAR(10) | Candle interval (e.g., `minute`, `day`) |
  | `open` | NUMERIC(12,2) | Opening price |
  | `high` | NUMERIC(12,2) | Highest price |
  | `low` | NUMERIC(12,2) | Lowest price |
  | `close` | NUMERIC(12,2) | Closing price |
  | `volume` | BIGINT | Traded volume |
  | `oi` | INTEGER | Open interest (nullable) |

  **Hypertable configuration:**
  - Partition column: `timestamp`
  - Chunk interval: 7 days (optimized for 1-minute candle query patterns)
  - Unique constraint: `(timestamp, instrument_token, interval)` -- prevents duplicate candles.

- **FR-ZRD-026**: When storing candle data, the system shall use an upsert (INSERT ... ON CONFLICT UPDATE) strategy to handle duplicate candles gracefully. Duplicates can occur when:
  - Re-fetching data for a date range that partially overlaps with existing data.
  - Fetching updated candles after market close (final candle values may differ from real-time).

  **Upsert behavior:** On conflict of `(timestamp, instrument_token, interval)`, update `open`, `high`, `low`, `close`, `volume`, and `oi` with the new values.

### 3.3 Live Quotes

- **FR-ZRD-030**: The system shall fetch live quote snapshots from Zerodha at the endpoint:

  ```
  GET https://kite.zerodha.com/oms/quote?i={exchange}:{tradingsymbol}&i={exchange}:{tradingsymbol}&...
  ```

  **Request specification:**
  - Multiple instruments can be requested in a single call by repeating the `i` query parameter.
  - Maximum instruments per request: approximately **500**. Beyond this, Zerodha may return errors or truncated responses. The system shall enforce a maximum of 500 instruments per request and split larger batches.
  - Format: `i={exchange}:{tradingsymbol}` (e.g., `i=NSE:INFY`, `i=NFO:NIFTY23JUN24000CE`).

- **FR-ZRD-031**: The quote response includes comprehensive market data for each requested instrument:

  ```json
  {
    "status": "success",
    "data": {
      "NSE:INFY": {
        "instrument_token": 408065,
        "timestamp": "2023-06-15T10:30:00+0530",
        "last_price": 1456.50,
        "last_quantity": 100,
        "last_trade_time": "2023-06-15T10:29:58+0530",
        "average_price": 1452.30,
        "volume": 5678901,
        "buy_quantity": 234567,
        "sell_quantity": 345678,
        "ohlc": {
          "open": 1448.00,
          "high": 1462.35,
          "low": 1445.10,
          "close": 1440.25
        },
        "net_change": 0,
        "oi": 0,
        "oi_day_high": 0,
        "oi_day_low": 0,
        "depth": {
          "buy": [
            {"quantity": 500, "price": 1456.45, "orders": 3},
            {"quantity": 300, "price": 1456.40, "orders": 2},
            {"quantity": 200, "price": 1456.35, "orders": 1},
            {"quantity": 150, "price": 1456.30, "orders": 1},
            {"quantity": 100, "price": 1456.25, "orders": 1}
          ],
          "sell": [
            {"quantity": 400, "price": 1456.55, "orders": 2},
            {"quantity": 350, "price": 1456.60, "orders": 2},
            {"quantity": 250, "price": 1456.65, "orders": 1},
            {"quantity": 200, "price": 1456.70, "orders": 1},
            {"quantity": 100, "price": 1456.75, "orders": 1}
          ]
        }
      }
    }
  }
  ```

  **Key fields:**

  | Field | Type | Description |
  |---|---|---|
  | `last_price` | Float | Last traded price |
  | `ohlc.open` | Float | Day's opening price |
  | `ohlc.high` | Float | Day's high |
  | `ohlc.low` | Float | Day's low |
  | `ohlc.close` | Float | Previous day's closing price |
  | `volume` | Integer | Total traded volume for the day |
  | `oi` | Integer | Current open interest (F&O only) |
  | `oi_day_high` | Integer | Day's highest OI (F&O only) |
  | `oi_day_low` | Integer | Day's lowest OI (F&O only) |
  | `depth.buy` | Array | 5 best bid levels (quantity, price, order count) |
  | `depth.sell` | Array | 5 best ask levels (quantity, price, order count) |
  | `timestamp` | String | Exchange timestamp of the quote |

- **FR-ZRD-032**: The quote endpoint shall be used for the following purposes:
  - **Option chain construction**: Fetch quotes for all strikes of an expiry to build the OI analysis view.
  - **Quick price checks**: Retrieve current price for a specific instrument without WebSocket overhead.
  - **WebSocket fallback**: When the WebSocket connection is down, poll quotes at configurable intervals (default: every 2 seconds) to maintain data freshness for active trading strategies.
  - **OI data for analysis**: Fetch OI, OI day high, and OI day low for open interest analysis and PCR calculation.

### 3.4 LTP (Last Traded Price) -- Lightweight Quote

- **FR-ZRD-033**: The system shall support a lightweight LTP-only quote endpoint for scenarios where only the last traded price is needed:

  ```
  GET https://kite.zerodha.com/oms/quote/ltp?i={exchange}:{tradingsymbol}
  ```

  **Response format:**
  ```json
  {
    "status": "success",
    "data": {
      "NSE:INFY": {
        "instrument_token": 408065,
        "last_price": 1456.50
      }
    }
  }
  ```

  **Use cases:**
  - Watchlist price updates when WebSocket is not subscribed.
  - Quick price validation before order placement.
  - Lighter payload when depth/OHLC/volume data is not needed.
  - Batch price checks for large instrument lists (e.g., portfolio valuation).

---

## 4. WebSocket Streaming

The Zerodha WebSocket provides real-time market data streaming for subscribed instruments. All market data arrives as binary frames that must be parsed according to Zerodha's proprietary binary protocol. This is the primary data source for live trading, paper trading, and real-time UI updates during market hours.

### 4.1 Connection

- **FR-ZRD-040**: The system shall establish a WebSocket connection to Zerodha using the following URL format:

  ```
  wss://ws.zerodha.com/?api_key=kitefront&user_id={user_id}&enctoken={enctoken}&uid={timestamp}
  ```

  **URL parameters:**

  | Parameter | Value | Description |
  |---|---|---|
  | `api_key` | `kitefront` | Literal string. This is the API key used by Zerodha's own Kite web frontend. For the unofficial enctoken approach, this value is always `kitefront`. |
  | `user_id` | Zerodha client ID | e.g., `AB1234`. Sourced from `ZERODHA_USER_ID`. |
  | `enctoken` | URL-encoded enctoken value | The session token obtained from the authentication flow. Must be URL-encoded when placed in the query string. |
  | `uid` | Current Unix timestamp (ms) | e.g., `1686825600000`. Serves as a unique connection identifier. |

  **Implementation location:** `server/src/ws/zerodha-ws.ts`

- **FR-ZRD-041**: The WebSocket connection supports a maximum of **3,000 instrument subscriptions** per connection. If more instruments need to be monitored simultaneously, additional WebSocket connections may be opened (each with the same enctoken).

  **Subscription management:**
  - Track the count of currently subscribed instruments.
  - Reject subscription requests that would exceed the 3,000 limit.
  - Log a warning when subscriptions exceed 2,500 (approaching limit).
  - Implementation in `server/src/ws/subscription-manager.ts`.

- **FR-ZRD-042**: The system shall implement WebSocket connection health monitoring using ping/pong heartbeats.

  **Heartbeat specification:**
  - Send a WebSocket ping frame every **5 seconds**.
  - If no pong response is received within **5 seconds** of a ping, consider the connection stale.
  - After 2 consecutive missed pongs, initiate reconnection.
  - Log heartbeat failures for debugging network issues.

- **FR-ZRD-043**: The system shall automatically reconnect the WebSocket upon disconnection using exponential backoff.

  **Reconnection strategy:**

  | Attempt | Delay | Cumulative |
  |---|---|---|
  | 1 | 1 second | 1s |
  | 2 | 2 seconds | 3s |
  | 3 | 4 seconds | 7s |
  | 4 | 8 seconds | 15s |
  | 5 | 16 seconds | 31s |
  | 6+ | 30 seconds (max) | 61s+ |

  **Reconnection flow:**
  1. Detect disconnection (close event, heartbeat timeout, or error event).
  2. Log the disconnection reason (close code, error message).
  3. Wait for the backoff delay.
  4. Attempt to establish a new WebSocket connection.
  5. If the connection succeeds, reset the backoff counter and proceed to re-subscribe.
  6. If the connection fails (e.g., 403 from expired enctoken), trigger the token refresh flow.
  7. If the token refresh also fails, pause reconnection and alert the user.
  8. Maximum reconnection attempts before giving up: **20**. After 20 failed attempts, stop reconnecting and display a persistent error in the UI.

- **FR-ZRD-044**: Upon successful reconnection, the system shall re-subscribe to all previously subscribed instruments in the same modes (LTP, quote, or full) they were in before disconnection.

  **Re-subscription flow:**
  1. Retrieve the full subscription list from `subscription-manager.ts`.
  2. Group instruments by their subscription mode.
  3. Send subscribe messages for all instruments.
  4. Send mode-set messages for each group.
  5. Log the count of re-subscribed instruments.
  6. Emit a `zerodha:ws_reconnected` event on the internal event bus.

### 4.2 Subscription Messages (Text/JSON)

The WebSocket uses text-based JSON messages for subscription management (client-to-server), and binary messages for market data (server-to-client).

- **FR-ZRD-045**: To subscribe to instruments, send a JSON text message:

  ```json
  {"a": "subscribe", "v": [408065, 256265, 260105]}
  ```

  | Field | Type | Description |
  |---|---|---|
  | `a` | String | Action: `"subscribe"` |
  | `v` | Array of Integers | List of `instrument_token` values to subscribe |

  **Batch size:** Subscribe in batches of up to 200 instruments per message to avoid message size issues. For large subscription lists, send multiple subscribe messages sequentially.

- **FR-ZRD-046**: To unsubscribe from instruments, send a JSON text message:

  ```json
  {"a": "unsubscribe", "v": [408065]}
  ```

  | Field | Type | Description |
  |---|---|---|
  | `a` | String | Action: `"unsubscribe"` |
  | `v` | Array of Integers | List of `instrument_token` values to unsubscribe |

- **FR-ZRD-047**: To change the data mode for subscribed instruments, send a JSON text message:

  ```json
  {"a": "mode", "v": ["quote", [408065, 256265]]}
  ```

  | Field | Type | Description |
  |---|---|---|
  | `a` | String | Action: `"mode"` |
  | `v` | Array | Two-element array: `[mode_string, [instrument_tokens...]]` |

  **Available modes:**

  | Mode | Packet Size | Data Included | Use Case |
  |---|---|---|---|
  | `ltp` | 8 bytes | Last traded price only | Watchlists, price monitoring |
  | `quote` | 44 bytes | LTP, OHLC, volume, OI, timestamp | Strategy signals, OI analysis |
  | `full` | 184 bytes | Quote + 5-level market depth | Trading terminal, order book display |

  **Default mode:** Newly subscribed instruments default to `quote` mode. The mode must be explicitly set after subscribing if a different mode is desired.

### 4.3 Binary Tick Data Parsing

All market data from the WebSocket arrives as binary frames (ArrayBuffer). The system must parse these binary frames according to Zerodha's proprietary binary protocol. All multi-byte integers are in **big-endian** (network byte order).

- **FR-ZRD-050**: All incoming WebSocket data frames containing market data are binary (opcode 0x02). Text frames may also arrive for connection status messages and should be handled separately.

- **FR-ZRD-051**: Each binary frame contains one or more packets, structured as follows:

  **Frame structure:**
  ```
  [2 bytes: num_packets (Int16 BE)]
  [2 bytes: packet_1_length (Int16 BE)] [N bytes: packet_1_data]
  [2 bytes: packet_2_length (Int16 BE)] [N bytes: packet_2_data]
  ...
  ```

  **Parsing algorithm:**
  1. Read the first 2 bytes as Int16 (big-endian) to get `num_packets`.
  2. Initialize offset at byte 2.
  3. For each packet (1 to `num_packets`):
     a. Read 2 bytes at current offset as Int16 (big-endian) to get `packet_length`.
     b. Advance offset by 2.
     c. Read `packet_length` bytes starting at current offset as the packet data.
     d. Parse the packet data based on its length (determines the mode).
     e. Advance offset by `packet_length`.

- **FR-ZRD-052**: **LTP mode packets** are 8 bytes long and contain only the instrument token and last traded price.

  **Byte layout (8 bytes):**

  | Byte Offset | Length | Type | Field | Conversion |
  |---|---|---|---|---|
  | 0 | 4 | Int32 BE | `instrument_token` | Direct value |
  | 4 | 4 | Int32 BE | `last_traded_price` | Divide by 100 to get price in rupees |

  **Example:** Bytes `00 06 39 01 00 02 39 5E` = instrument_token `408833`, LTP `145758 / 100 = 1457.58`.

- **FR-ZRD-053**: **Quote mode packets** are 44 bytes long and contain price, volume, OI, and timestamp data.

  **Byte layout (44 bytes):**

  | Byte Offset | Length | Type | Field | Conversion |
  |---|---|---|---|---|
  | 0 | 4 | Int32 BE | `instrument_token` | Direct value |
  | 4 | 4 | Int32 BE | `last_price` | Divide by 100 |
  | 8 | 4 | Int32 BE | `high_price` | Divide by 100 |
  | 12 | 4 | Int32 BE | `low_price` | Divide by 100 |
  | 16 | 4 | Int32 BE | `open_price` | Divide by 100 |
  | 20 | 4 | Int32 BE | `close_price` | Divide by 100 (previous day close) |
  | 24 | 4 | Int32 BE | `price_change` | Divide by 100 (signed, can be negative) |
  | 28 | 4 | Int32 BE | `exchange_timestamp` | Unix epoch seconds |
  | 32 | 4 | Int32 BE | `volume` | Direct value (traded volume for the day) |
  | 36 | 4 | Int32 BE | `oi` | Direct value (current open interest) |
  | 40 | 4 | Int32 BE | `oi_day_high` | Direct value (OI day high, or total buy quantity for equities) |

  **Note on `close_price`:** This is the **previous trading day's closing price**, used for calculating price change percentage. It is NOT the current day's closing price.

  **Note on `price_change`:** This is a signed Int32. Read it as a signed integer to correctly handle negative price changes (price decline).

- **FR-ZRD-054**: **Full mode packets** are 184 bytes long and include all quote mode data plus 5-level market depth.

  **Byte layout (184 bytes):**

  | Byte Range | Content |
  |---|---|
  | 0-43 | Same as quote mode (44 bytes) |
  | 44-103 | 5 bid (buy) depth entries (5 x 12 bytes = 60 bytes) |
  | 104-163 | 5 ask (sell) depth entries (5 x 12 bytes = 60 bytes) |
  | 164-183 | Additional fields (20 bytes): last_trade_time, oi_day_low, etc. |

  **Each depth entry (12 bytes):**

  | Byte Offset (within entry) | Length | Type | Field | Conversion |
  |---|---|---|---|---|
  | 0 | 4 | Int32 BE | `quantity` | Direct value |
  | 4 | 4 | Int32 BE | `price` | Divide by 100 |
  | 8 | 4 | Int32 BE | `orders` | Direct value (number of orders at this level) |

  **Depth parsing:**
  - Bid entries (44-103): 5 entries starting at offset 44, each 12 bytes apart.
  - Ask entries (104-163): 5 entries starting at offset 104, each 12 bytes apart.

  **Additional fields (164-183):**

  | Byte Offset | Length | Type | Field | Conversion |
  |---|---|---|---|---|
  | 164 | 4 | Int32 BE | `last_trade_time` | Unix epoch seconds |
  | 168 | 4 | Int32 BE | `oi_day_low` | Direct value |
  | 172 | 4 | Int32 BE | `net_change` | Divide by 100 |
  | 176 | 4 | Int32 BE | (reserved/padding) | Ignore |
  | 180 | 4 | Int32 BE | (reserved/padding) | Ignore |

- **FR-ZRD-055**: **Index instruments** have shorter packet sizes because they do not have volume traded in units, market depth, or open interest in the same way as equity/F&O instruments.

  **Index detection methods:**
  1. **By instrument_token range**: Index instrument tokens typically fall in specific ranges. Maintain a list of known index tokens (NIFTY 50: 256265, NIFTY BANK: 260105, NIFTY FIN SERVICE: 257801, NIFTY MID SELECT: 288009).
  2. **By instrument master lookup**: Check the `segment` field -- indices have segment `INDICES`.
  3. **By packet size**: Index LTP packets are 8 bytes, index quote packets are 28 bytes (shorter than 44).

  **Index quote packet (28 bytes):**

  | Byte Offset | Length | Type | Field |
  |---|---|---|---|
  | 0 | 4 | Int32 BE | `instrument_token` |
  | 4 | 4 | Int32 BE | `last_price` (/ 100) |
  | 8 | 4 | Int32 BE | `high_price` (/ 100) |
  | 12 | 4 | Int32 BE | `low_price` (/ 100) |
  | 16 | 4 | Int32 BE | `open_price` (/ 100) |
  | 20 | 4 | Int32 BE | `close_price` (/ 100) |
  | 24 | 4 | Int32 BE | `price_change` (/ 100) |

  The system should determine packet type based on packet length to correctly parse both index and non-index instruments.

- **FR-ZRD-056**: All prices in the binary stream are transmitted as integers representing **paise** (1/100th of a rupee). Multiply by `0.01` (or divide by `100`) to convert to rupees.

  **Exception:** Index values (e.g., NIFTY, BANKNIFTY) are also transmitted as integers that need dividing by 100, but these represent index points with two decimal places rather than paise.

  **Implementation note:** Use floating-point division (`value / 100`) for price conversion. For instruments with tick_size of `0.05`, the resulting prices will always be multiples of `0.05`.

### 4.4 Tick Processing

- **FR-ZRD-060**: Each parsed binary packet shall be converted into a normalized tick object with the following TypeScript interface:

  ```typescript
  interface Tick {
    instrumentToken: number;
    ltp: number;                    // Last traded price (rupees)
    high: number;                   // Day high (rupees)
    low: number;                    // Day low (rupees)
    open: number;                   // Day open (rupees)
    close: number;                  // Previous day close (rupees)
    volume: number;                 // Traded volume
    oi: number;                     // Open interest
    oiDayHigh: number;             // OI day high
    oiDayLow: number;              // OI day low
    change: number;                 // Price change (rupees)
    exchangeTimestamp: Date;        // Exchange timestamp
    receivedAt: Date;               // Local receipt timestamp
    mode: "ltp" | "quote" | "full"; // Subscription mode
    depth?: {                       // Market depth (full mode only)
      buy: Array<{ quantity: number; price: number; orders: number }>;
      sell: Array<{ quantity: number; price: number; orders: number }>;
    };
  }
  ```

  **Type definition location:** `shared/types/market.ts`

  For LTP-mode packets, only `instrumentToken`, `ltp`, `receivedAt`, and `mode` are populated; all other fields are set to `0` or `undefined`.

- **FR-ZRD-061**: Parsed ticks shall be emitted to the internal event bus for consumption by multiple downstream consumers:

  | Consumer | Event Subscription | Purpose |
  |---|---|---|
  | **Trading Engine** (`live-executor.ts`) | Ticks for instruments with active live strategies | Generates trading signals based on live data |
  | **Paper Trade Engine** (`paper-executor.ts`) | Ticks for instruments with active paper strategies | Simulates order fills using real market prices |
  | **Frontend Relay** (`server/src/ws/server.ts`) | All subscribed ticks | Relays tick data to connected browser clients via the platform's own WebSocket |
  | **OI Analysis** (`OIAnalysis` page) | Ticks for F&O instruments in quote/full mode | Updates option chain, PCR, max pain calculations in real-time |
  | **Candle Aggregator** | Ticks for instruments requiring real-time candles | Builds 1-minute candles from tick stream |

  **Event bus pattern:** Use an in-memory EventEmitter (Bun-native or Node.js compatible). Events are emitted as `tick:{instrument_token}` for per-instrument subscribers and `tick:*` for broadcast subscribers.

- **FR-ZRD-062**: The system shall aggregate 1-minute OHLCV candles from the real-time tick stream for instruments that require intraday candle building.

  **Candle aggregation rules:**
  - A candle window opens at the start of each minute (e.g., 09:15:00.000) and closes at the start of the next minute (09:16:00.000).
  - `open`: First tick price in the window.
  - `high`: Maximum tick price in the window.
  - `low`: Minimum tick price in the window.
  - `close`: Last tick price in the window.
  - `volume`: Difference in cumulative volume between end and start of window (since Zerodha reports cumulative daily volume).
  - `oi`: Last OI value in the window.
  - Emit the completed candle at the start of the next minute window.
  - Handle the case where no ticks arrive during a window (carry forward the previous candle's close as OHLC, volume = 0).

- **FR-ZRD-063**: The system shall track tick latency by comparing the exchange timestamp (from the binary packet) with the local receipt time.

  **Latency tracking:**
  - Calculate: `latency_ms = receivedAt - exchangeTimestamp` (in milliseconds).
  - Maintain rolling statistics: average, P50, P95, P99 latency over the last 5 minutes.
  - Log a warning if average latency exceeds **500ms** (indicates network issues or processing backlog).
  - Expose latency metrics via the `GET /api/health` endpoint and display in the Market Status UI.
  - Note: Requires local system clock to be synchronized (NTP). Clock skew will produce inaccurate latency measurements.

---

## 5. Backend Proxy Layer

- **FR-ZRD-070**: All Zerodha API calls **must** be routed through the backend server. The frontend shall never make direct HTTP requests to any Zerodha domain (`kite.zerodha.com`, `api.kite.trade`, `ws.zerodha.com`).

  **Rationale:**
  - Zerodha endpoints do not set CORS headers, so browser-based requests will be blocked.
  - The enctoken must remain server-side and never be exposed to the browser.
  - Server-side rate limiting ensures compliance with Zerodha's implicit request limits.
  - Centralized error handling and retry logic.

- **FR-ZRD-071**: The backend shall expose a generic proxy endpoint for ad-hoc Zerodha API calls:

  ```
  POST /api/zerodha/proxy
  ```

  **Request body:**
  ```json
  {
    "url": "https://kite.zerodha.com/oms/quote?i=NSE:INFY",
    "method": "GET",
    "params": {}
  }
  ```

  **Response:** The raw Zerodha API response body, with the HTTP status code forwarded.

  **Security:** This endpoint shall validate that the `url` parameter points to an allowed Zerodha domain (`kite.zerodha.com`, `api.kite.trade`). Requests to any other domain shall be rejected with a 400 error.

- **FR-ZRD-072**: In addition to the generic proxy, the backend shall expose dedicated, typed routes for each market data function:

  | Backend Route | Method | Proxied Zerodha Endpoint | Purpose |
  |---|---|---|---|
  | `/api/market-data/historical/:token/:interval` | GET | `kite.zerodha.com/oms/instruments/historical/{token}/{interval}` | Historical candle data |
  | `/api/market-data/quote` | GET | `kite.zerodha.com/oms/quote` | Live quotes |
  | `/api/market-data/quote/ltp` | GET | `kite.zerodha.com/oms/quote/ltp` | LTP-only quotes |
  | `/api/market-data/instruments/:exchange` | GET | `api.kite.trade/instruments/{exchange}` | Instrument master CSV |
  | `/api/market-data/instruments/refresh` | POST | (triggers instrument download) | Manual instrument refresh |

  **Query parameter forwarding:** All query parameters from the backend route shall be forwarded to the corresponding Zerodha endpoint. The backend adds the `Authorization: enctoken <token>` header automatically.

  **Implementation location:** `server/src/routes/market-data.ts` and `server/src/routes/zerodha.ts`

- **FR-ZRD-073**: The backend shall implement per-endpoint rate limiting to prevent exceeding Zerodha's implicit request limits:

  | Endpoint Category | Rate Limit | Queue Size | Behavior When Full |
  |---|---|---|---|
  | Historical data | 3 requests/second | 100 | Reject with 429 |
  | Quotes (full + LTP) | 10 requests/second | 50 | Reject with 429 |
  | Instruments | 1 request/minute | 5 | Reject with 429 |
  | Login/auth | 1 request/minute | 2 | Reject with 429 |

  **Implementation:** Use a token bucket rate limiter per endpoint category. The rate limiter shall be implemented in `server/src/services/auth/zerodha-auth.ts` (for auth) and in a shared middleware for data endpoints.

- **FR-ZRD-074**: The backend shall implement response caching to minimize redundant Zerodha API calls:

  | Data Type | Cache TTL | Cache Key | Invalidation |
  |---|---|---|---|
  | Instrument master (CSV) | 24 hours | `instruments:{exchange}` | Manual refresh, daily scheduled refresh |
  | Full quotes | 1 second | `quote:{instruments_hash}` | TTL expiry only |
  | LTP quotes | 1 second | `ltp:{instruments_hash}` | TTL expiry only |
  | Historical candles | 5 minutes (intraday) or 1 hour (daily) | `candles:{token}:{interval}:{from}:{to}` | TTL expiry only |

  **Cache implementation:** In-memory cache (e.g., `Map` with TTL checks). No external cache service (Redis) is needed for this single-user application.

---

## 6. Error Handling

All error handling for Zerodha API interactions follows a consistent pattern: detect, log, classify, and respond appropriately based on the error type.

- **FR-ZRD-080**: **HTTP 403 (Forbidden) -- enctoken expired or invalid.**

  **Detection:** Any HTTP 403 response from a Zerodha API endpoint.

  **Response:**
  1. Immediately mark the stored enctoken as invalid (`is_valid = false` in `auth_tokens` table).
  2. Emit a `zerodha:token_expired` event on the internal event bus.
  3. Pause all pending Zerodha API requests in the rate limiter queue.
  4. Trigger the automatic re-authentication flow (login Step 1 + Step 2).
  5. If re-authentication succeeds:
     - Update the stored token.
     - Resume all paused requests with the new token.
     - Reconnect the WebSocket with the new token.
     - Emit `zerodha:token_refreshed` event.
  6. If re-authentication fails:
     - Display the persistent UI warning (per FR-ZRD-007).
     - Return 503 (Service Unavailable) to the original API caller.
     - Keep retrying authentication every 5 minutes until successful or manually cancelled.

- **FR-ZRD-081**: **HTTP 429 (Too Many Requests) -- rate limited by Zerodha.**

  **Detection:** HTTP 429 response, possibly with a `Retry-After` header.

  **Response:**
  1. Log the rate limit event with the endpoint URL and timestamp.
  2. If a `Retry-After` header is present, wait for the specified duration.
  3. If no `Retry-After` header, implement exponential backoff: 1s, 2s, 4s, 8s.
  4. Temporarily reduce the rate limiter's token refill rate by 50% for 60 seconds.
  5. Retry the failed request after the backoff period.
  6. Maximum retries: 5. After 5 failures, return 429 to the internal caller.

- **FR-ZRD-082**: **HTTP 500/502/503 (Server Error) -- Zerodha infrastructure issue.**

  **Detection:** HTTP status codes 500, 502, or 503.

  **Response:**
  1. Log the error with full response details.
  2. Retry up to **3 times** with exponential backoff: 2s, 4s, 8s.
  3. If all retries fail, return the error to the internal caller with a `zerodha_server_error` classification.
  4. If errors persist across multiple endpoints for more than 2 minutes, emit a `zerodha:service_degraded` event and display a warning in the Market Status UI.

- **FR-ZRD-083**: **WebSocket close -- connection dropped.**

  **Detection:** WebSocket `close` event or heartbeat timeout (per FR-ZRD-042/043).

  **Response:**
  1. Log the close code and reason.
  2. Classify the close reason:
     - Code 1000 (normal close): Reconnect after 1 second.
     - Code 1001 (going away): Reconnect with backoff.
     - Code 1006 (abnormal close, no close frame): Reconnect with backoff. Likely network issue.
     - Code 4403 (unauthorized): Token expired. Trigger re-authentication before reconnecting.
  3. Follow the reconnection strategy defined in FR-ZRD-043.
  4. Re-subscribe to all instruments after reconnection (FR-ZRD-044).
  5. Emit `zerodha:ws_disconnected` when disconnected and `zerodha:ws_reconnected` when recovered.

- **FR-ZRD-084**: **Invalid instrument_token -- subscription for a non-existent or expired instrument.**

  **Detection:** Zerodha may silently ignore invalid tokens, or return error messages in text WebSocket frames.

  **Response:**
  1. If an instrument_token does not match any entry in the local instrument master, log a warning.
  2. Remove the invalid token from the subscription list.
  3. Notify the affected consumer (e.g., strategy engine) that data for this instrument is unavailable.
  4. If the token was valid previously (e.g., an expired F&O contract), display a notification: "Instrument {tradingsymbol} has expired and was removed from subscriptions."

- **FR-ZRD-085**: **Empty candle data -- no data returned for a valid request.**

  **Detection:** Response contains `"candles": []` (empty array).

  **Possible causes and handling:**

  | Cause | Detection | Handling |
  |---|---|---|
  | Non-trading hours | Requested time range is outside 9:15 AM - 3:30 PM IST | Return empty result, no error |
  | Market holiday | Date falls on NSE holiday calendar | Return empty result, no error |
  | Instrument not yet listed | Requested date is before the instrument's listing date | Return empty result with info message |
  | Weekend | Date is Saturday or Sunday | Skip weekends when chunking date ranges |
  | Instrument suspended | Temporary trading halt | Log and return empty result |

---

## 7. Edge Cases

This section documents known edge cases that the integration must handle gracefully.

### 7.1 Market Holidays

- **NSE Holiday Calendar:** Maintain a hardcoded list of NSE holidays for the current year in `shared/constants/market-hours.ts`. Update annually.
- **Impact on data fetching:** When fetching historical data across a date range that includes holidays, expect empty candle arrays for holiday dates. The chunking algorithm (FR-ZRD-024) should not treat empty results on holidays as errors.
- **Impact on auto-login:** The daily 8:30 AM auto-login (FR-ZRD-006) should skip holidays. However, some traders may want to access historical data or research on holidays, so the login should still be available on demand.

### 7.2 Pre-Market Session (9:00 AM - 9:15 AM IST)

- During pre-market, Zerodha WebSocket may send ticks with auction/indicative prices that differ from the eventual opening price.
- Historical candle data does not include pre-market candles (first candle is 9:15 AM).
- Strategies should not generate signals based on pre-market ticks unless explicitly designed to do so.

### 7.3 Post-Market Session (3:30 PM - 4:00 PM IST)

- After 3:30 PM, some delayed ticks may arrive as closing prices settle.
- The last 1-minute candle (3:29 PM - 3:30 PM) may be updated after 3:30 PM with final closing auction data.
- The system should wait until 3:35 PM before considering the day's data as final for analytics purposes.

### 7.4 F&O Expiry Day

- **Weekly expiry:** Every Thursday (or previous trading day if Thursday is a holiday).
- **Monthly expiry:** Last Thursday of the month.
- **Impact on instruments:** Expiring contracts become invalid after 3:30 PM on expiry day. The instrument will no longer exist in the next day's instrument master CSV.
- **Impact on WebSocket:** Ticks for expiring instruments will stop after market close on expiry day. The system should auto-unsubscribe expired instruments during the daily instrument refresh.
- **Impact on historical data:** Historical data for expired instruments remains available via their instrument_token. The system should retain the instrument record (with `is_active = false`) for historical reference.

### 7.5 Corporate Actions (Splits, Bonuses, Rights Issues)

- **Impact on historical data:** When a stock undergoes a split or bonus, Zerodha's historical data API returns **adjusted** prices for dates before the corporate action. This means historical prices are retroactively modified.
- **Limitation:** The system cannot detect corporate actions automatically from the API. If historical data was previously stored and then a corporate action occurs, the stored data will be stale (unadjusted).
- **Mitigation:** Document this as a known limitation. Provide a manual "Re-fetch Historical Data" option in the UI that deletes existing candles for a given instrument and re-downloads from Zerodha.

### 7.6 New Listings

- Newly listed instruments (IPOs, new F&O contracts) will appear in the instrument master CSV starting from their listing date.
- Historical data requests for dates before the listing date will return empty candle arrays.
- The daily instrument refresh (FR-ZRD-011) will automatically pick up new listings.

### 7.7 Zerodha Login Page Changes

- The enctoken approach relies on Zerodha's web login flow. If Zerodha changes their login page structure, API endpoints, or session management, the authentication will break.
- **Mitigation:** The login flow is isolated in `server/src/services/auth/zerodha-auth.ts`. When breakage is detected (persistent auth failures after credential verification), the system should:
  1. Alert the user that the Zerodha integration needs updating.
  2. Continue operating in degraded mode (no live data, historical data from cache only).
  3. Allow manual token entry: provide a field in Settings where the user can paste an enctoken obtained manually from their browser's DevTools (by logging into Kite web and extracting the cookie).

### 7.8 Clock Skew

- TOTP code generation (FR-ZRD-002) is sensitive to clock accuracy. A skew of more than 30 seconds will produce invalid TOTP codes.
- Tick latency calculation (FR-ZRD-063) depends on accurate local time.
- **Mitigation:** On startup, log the system time and recommend NTP synchronization. If TOTP authentication fails with valid credentials, suggest clock synchronization as a troubleshooting step.

### 7.9 Network Interruptions

- Brief network interruptions (< 30 seconds) should be handled by the WebSocket reconnection logic (FR-ZRD-043) without user intervention.
- Extended network outages (> 5 minutes) should trigger prominent UI warnings and pause all live/paper trading strategies to prevent missed signals.
- The system should distinguish between "Zerodha is down" and "local network is down" by attempting to reach a known endpoint (e.g., `https://kite.zerodha.com/api/`) during extended outages.

---

## 8. Data Mapping

This section defines the mapping between Zerodha's instrument master CSV fields and the platform's internal `instruments` database table.

### 8.1 Instrument Master Field Mapping

| Zerodha CSV Column | Internal DB Column (`instruments` table) | Type | Transformation | Notes |
|---|---|---|---|---|
| `instrument_token` | `instrument_token` | INTEGER | Direct (no transformation) | Primary identifier for all API calls and WebSocket subscriptions |
| `exchange_token` | `exchange_token` | INTEGER | Direct | Exchange-specific identifier; less commonly used |
| `tradingsymbol` | `tradingsymbol` | VARCHAR(50) | Direct | Human-readable symbol shown in UI; used in quote API calls |
| `name` | `name` | VARCHAR(100) | Direct | Full company/instrument name (e.g., "INFOSYS LIMITED") |
| `last_price` | (not stored) | -- | Discarded | Stale at time of CSV download; live price comes from quotes/WebSocket |
| `expiry` | `expiry` | DATE (nullable) | Parse `YYYY-MM-DD` string to date | NULL for equity instruments; populated for F&O |
| `strike` | `strike` | NUMERIC(12,2) (nullable) | Parse float; 0 maps to NULL | NULL for equity and futures; populated for options |
| `tick_size` | `tick_size` | NUMERIC(6,2) | Direct | Minimum price movement (e.g., 0.05 for most equities) |
| `lot_size` | `lot_size` | INTEGER | Direct | Contract lot size; 1 for equity |
| `instrument_type` | `instrument_type` | VARCHAR(10) | Direct | `EQ` (equity), `FUT` (futures), `CE` (call option), `PE` (put option) |
| `segment` | `segment` | VARCHAR(20) | Direct | Raw segment from Zerodha (e.g., `NSE`, `NFO-FUT`, `NFO-OPT`) |
| `exchange` | `exchange` | VARCHAR(10) | Direct | Exchange code: `NSE`, `NFO`, `BSE`, `MCX` |

### 8.2 Derived Fields

The following fields are not present in the Zerodha CSV but are derived during instrument parsing and stored in additional columns of the `instruments` table:

| Derived Column | Type | Derivation Logic | Example |
|---|---|---|---|
| `underlying` | VARCHAR(30) | Parsed from `tradingsymbol` for F&O instruments. For equity, same as `tradingsymbol`. | `NIFTY`, `BANKNIFTY`, `INFY` |
| `expiry_type` | VARCHAR(10) (nullable) | For F&O: `monthly` if expiry is the last Thursday of the month; otherwise `weekly`. NULL for equity. | `weekly`, `monthly` |
| `is_index` | BOOLEAN | `true` if the underlying is a known index (NIFTY, BANKNIFTY, FINNIFTY, MIDCPNIFTY). Otherwise `false`. | `true`, `false` |
| `is_active` | BOOLEAN | `true` if the instrument was present in today's CSV download. Set to `false` during daily refresh for missing instruments. | `true`, `false` |
| `segment_type` | VARCHAR(20) | Derived from `exchange` and `instrument_type`: NSE+EQ = `equity`, NFO+FUT = `futures`, NFO+CE/PE = `options`. | `equity`, `futures`, `options` |
| `updated_at` | TIMESTAMPTZ | Set to current timestamp on every upsert. | `2023-06-15T06:30:00Z` |

### 8.3 Complete Instruments Table Schema

```sql
CREATE TABLE instruments (
    id                  SERIAL PRIMARY KEY,
    instrument_token    INTEGER NOT NULL UNIQUE,
    exchange_token      INTEGER NOT NULL,
    tradingsymbol       VARCHAR(50) NOT NULL,
    name                VARCHAR(100),
    exchange            VARCHAR(10) NOT NULL,
    segment             VARCHAR(20) NOT NULL,
    segment_type        VARCHAR(20) NOT NULL,
    instrument_type     VARCHAR(10) NOT NULL,
    lot_size            INTEGER NOT NULL DEFAULT 1,
    tick_size           NUMERIC(6,2) NOT NULL DEFAULT 0.05,
    expiry              DATE,
    strike              NUMERIC(12,2),
    underlying          VARCHAR(30),
    expiry_type         VARCHAR(10),
    is_index            BOOLEAN NOT NULL DEFAULT false,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for common query patterns
CREATE INDEX idx_instruments_exchange ON instruments(exchange);
CREATE INDEX idx_instruments_tradingsymbol ON instruments(tradingsymbol);
CREATE INDEX idx_instruments_underlying ON instruments(underlying);
CREATE INDEX idx_instruments_expiry ON instruments(expiry) WHERE expiry IS NOT NULL;
CREATE INDEX idx_instruments_active ON instruments(is_active) WHERE is_active = true;
CREATE UNIQUE INDEX idx_instruments_exchange_symbol ON instruments(exchange, tradingsymbol);
```

### 8.4 Tick Data to Internal Model Mapping

| Zerodha WebSocket Binary Field | Internal `Tick` Interface Field | Transformation |
|---|---|---|
| Bytes 0-3 (Int32) | `instrumentToken` | Direct |
| Bytes 4-7 (Int32) | `ltp` | Divide by 100 |
| Bytes 8-11 (Int32) | `high` | Divide by 100 |
| Bytes 12-15 (Int32) | `low` | Divide by 100 |
| Bytes 16-19 (Int32) | `open` | Divide by 100 |
| Bytes 20-23 (Int32) | `close` | Divide by 100 |
| Bytes 24-27 (Int32) | `change` | Divide by 100 (signed) |
| Bytes 28-31 (Int32) | `exchangeTimestamp` | Convert Unix epoch to Date |
| Bytes 32-35 (Int32) | `volume` | Direct |
| Bytes 36-39 (Int32) | `oi` | Direct |
| Bytes 40-43 (Int32) | `oiDayHigh` | Direct |
| (local) | `receivedAt` | `new Date()` at parse time |
| (derived from packet size) | `mode` | 8 bytes = `ltp`, 28/44 bytes = `quote`, 184 bytes = `full` |

### 8.5 Historical Candle to Internal Model Mapping

| Zerodha Candle Array Index | Internal `Candle` Table Column | Transformation |
|---|---|---|
| `[0]` (timestamp string) | `timestamp` | Parse ISO 8601 string to TIMESTAMPTZ |
| `[1]` (open) | `open` | Direct (already in rupees) |
| `[2]` (high) | `high` | Direct |
| `[3]` (low) | `low` | Direct |
| `[4]` (close) | `close` | Direct |
| `[5]` (volume) | `volume` | Direct |
| `[6]` (oi, optional) | `oi` | Direct; NULL if not present |

---

## 9. Configuration Reference

### 9.1 Environment Variables

| Variable | Required | Description | Example |
|---|---|---|---|
| `ZERODHA_USER_ID` | Yes (for Zerodha integration) | Zerodha client ID | `AB1234` |
| `ZERODHA_PASSWORD` | Yes (for Zerodha integration) | Zerodha login password | `MySecurePass123` |
| `ZERODHA_TOTP_SECRET` | Yes (for Zerodha integration) | Base32 TOTP secret from Zerodha authenticator setup | `JBSWY3DPEHPK3PXP` |

### 9.2 Internal Configuration Constants

These constants are defined in the server codebase and can be adjusted for tuning:

| Constant | Default Value | Location | Description |
|---|---|---|---|
| `ZERODHA_HISTORICAL_RATE_LIMIT` | 3 req/s | `server/src/routes/market-data.ts` | Historical API rate limit |
| `ZERODHA_QUOTE_RATE_LIMIT` | 10 req/s | `server/src/routes/market-data.ts` | Quote API rate limit |
| `ZERODHA_WS_PING_INTERVAL` | 5000 ms | `server/src/ws/zerodha-ws.ts` | WebSocket heartbeat interval |
| `ZERODHA_WS_PONG_TIMEOUT` | 5000 ms | `server/src/ws/zerodha-ws.ts` | Pong response timeout |
| `ZERODHA_WS_MAX_RECONNECT_ATTEMPTS` | 20 | `server/src/ws/zerodha-ws.ts` | Max reconnection attempts before giving up |
| `ZERODHA_WS_MAX_SUBSCRIPTIONS` | 3000 | `server/src/ws/subscription-manager.ts` | Max instruments per WebSocket connection |
| `ZERODHA_INSTRUMENT_REFRESH_HOUR` | 6 (AM IST) | `server/src/engine/scheduler.ts` | Hour to trigger daily instrument refresh |
| `ZERODHA_TOKEN_REFRESH_HOUR` | 8.5 (AM IST) | `server/src/engine/scheduler.ts` | Hour to trigger daily token refresh (8:30 AM) |
| `ZERODHA_QUOTE_CACHE_TTL` | 1000 ms | `server/src/routes/market-data.ts` | Quote response cache duration |
| `ZERODHA_INSTRUMENT_CACHE_TTL` | 86400000 ms | `server/src/routes/market-data.ts` | Instrument master cache duration (24h) |

---

## 10. Functional Requirements Summary

For quick reference, all functional requirements defined in this document:

| ID | Category | Summary |
|---|---|---|
| FR-ZRD-001 | Auth | POST credentials to `/api/login` |
| FR-ZRD-002 | Auth | POST TOTP to `/api/twofa` |
| FR-ZRD-003 | Auth | Extract enctoken from Set-Cookie header |
| FR-ZRD-004 | Auth | Store enctoken encrypted in database |
| FR-ZRD-005 | Auth | Detect token expiry via 403 responses (approx 24h validity) |
| FR-ZRD-006 | Auth | Auto-refresh token daily at 8:30 AM IST |
| FR-ZRD-007 | Auth | Show prominent UI warning on auth failure |
| FR-ZRD-008 | Auth | All API calls use `Authorization: enctoken <token>` header |
| FR-ZRD-010 | Instruments | Download instrument CSV from `api.kite.trade/instruments/{exchange}` |
| FR-ZRD-011 | Instruments | Parse and refresh instrument data daily after 6 AM IST |
| FR-ZRD-012 | Instruments | Store instruments in database with upsert strategy |
| FR-ZRD-013 | Instruments | Maintain bidirectional token-to-symbol mapping |
| FR-ZRD-014 | Instruments | Parse F&O-specific fields (expiry, strike, option type) |
| FR-ZRD-020 | Historical | Fetch candles from `kite.zerodha.com/oms/instruments/historical/{token}/{interval}` |
| FR-ZRD-021 | Historical | Parse candle array format `[timestamp, O, H, L, C, V, OI]` |
| FR-ZRD-022 | Historical | Enforce 3 req/s rate limit with request queue |
| FR-ZRD-023 | Historical | Respect max date range limits per interval |
| FR-ZRD-024 | Historical | Auto-chunk large date range requests |
| FR-ZRD-025 | Historical | Store candles in TimescaleDB hypertable |
| FR-ZRD-026 | Historical | Upsert candles to handle duplicates |
| FR-ZRD-030 | Quotes | Fetch live quotes from `kite.zerodha.com/oms/quote` |
| FR-ZRD-031 | Quotes | Parse full quote response (LTP, OHLC, volume, OI, depth) |
| FR-ZRD-032 | Quotes | Use for option chain, price checks, and WebSocket fallback |
| FR-ZRD-033 | Quotes | Fetch lightweight LTP-only quotes |
| FR-ZRD-040 | WebSocket | Connect to `wss://ws.zerodha.com` with enctoken auth |
| FR-ZRD-041 | WebSocket | Support up to 3000 instrument subscriptions per connection |
| FR-ZRD-042 | WebSocket | Implement ping/pong heartbeat every 5 seconds |
| FR-ZRD-043 | WebSocket | Auto-reconnect with exponential backoff |
| FR-ZRD-044 | WebSocket | Re-subscribe instruments after reconnection |
| FR-ZRD-045 | WebSocket | Subscribe via `{"a":"subscribe","v":[tokens]}` |
| FR-ZRD-046 | WebSocket | Unsubscribe via `{"a":"unsubscribe","v":[tokens]}` |
| FR-ZRD-047 | WebSocket | Set mode via `{"a":"mode","v":["mode",[tokens]]}` |
| FR-ZRD-050 | Binary Parse | Handle binary WebSocket frames |
| FR-ZRD-051 | Binary Parse | Parse frame structure (packet count + packet data) |
| FR-ZRD-052 | Binary Parse | Parse LTP packets (8 bytes) |
| FR-ZRD-053 | Binary Parse | Parse Quote packets (44 bytes) |
| FR-ZRD-054 | Binary Parse | Parse Full packets (184 bytes, includes depth) |
| FR-ZRD-055 | Binary Parse | Handle index instruments with shorter packets |
| FR-ZRD-056 | Binary Parse | Convert paise to rupees (divide by 100) |
| FR-ZRD-060 | Tick Processing | Parse binary to normalized Tick objects |
| FR-ZRD-061 | Tick Processing | Emit ticks to internal event bus for all consumers |
| FR-ZRD-062 | Tick Processing | Aggregate 1-minute candles from tick stream |
| FR-ZRD-063 | Tick Processing | Track and report tick latency metrics |
| FR-ZRD-070 | Proxy | All Zerodha calls go through backend (no CORS) |
| FR-ZRD-071 | Proxy | Generic proxy endpoint `POST /api/zerodha/proxy` |
| FR-ZRD-072 | Proxy | Dedicated typed routes for each data type |
| FR-ZRD-073 | Proxy | Per-endpoint rate limiting |
| FR-ZRD-074 | Proxy | Response caching with appropriate TTLs |
| FR-ZRD-080 | Errors | HTTP 403: trigger re-authentication |
| FR-ZRD-081 | Errors | HTTP 429: backoff and retry |
| FR-ZRD-082 | Errors | HTTP 5xx: retry up to 3 times |
| FR-ZRD-083 | Errors | WebSocket close: reconnect with backoff |
| FR-ZRD-084 | Errors | Invalid instrument token: remove and notify |
| FR-ZRD-085 | Errors | Empty candle data: handle gracefully per cause |
