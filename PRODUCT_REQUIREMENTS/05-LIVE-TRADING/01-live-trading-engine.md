# Live Trading Engine

> **Module:** 05-LIVE-TRADING | **File:** 01-live-trading-engine.md
> **Last Updated:** 2026-02-14

## 1. Purpose & Overview

The Live Trading Engine is the **core execution engine** that deploys user-defined strategies for real order execution on Indian stock exchanges via the Flattrade broker API. It manages the complete strategy lifecycle -- from deployment and market-hours automation to order execution, error recovery, and end-of-day reporting.

### Design Principles

- **Reliability first** -- every order must be tracked, every failure must be handled, no silent failures.
- **Audit everything** -- every signal, order request, API response, and state change is logged.
- **Fail safe** -- on any unrecoverable error, the engine stops placing new orders and alerts the user rather than continuing in an unknown state.
- **Same strategy interface** -- strategies use the identical `buy()`/`sell()`/`onTick()`/`onOrderUpdate()` API as paper trading; only the execution backend differs.

---

## 2. Strategy Deployment

### 2.1 Deployment Sources

- **FR-LT-001**: A strategy may be deployed for live trading from any of the following entry points:
  - **Strategy Builder**: "Deploy Live" button on a saved strategy
  - **Backtest Results**: "Go Live" button on a completed backtest (carries over optimized parameters)
  - **Paper Trading**: "Go Live" button on a paper trading session (carries over validated parameters)
  - **Strategy List**: context menu "Deploy for Live Trading" on any saved strategy
  - **API**: `POST /api/live-trading/deploy/:strategyId` endpoint
  - Each entry point pre-populates the deployment dialog with relevant context (parameters, capital, risk limits)

### 2.2 Pre-Deployment Checklist

- **FR-LT-002**: Before a strategy can be deployed for live trading, **all** of the following checks must pass:

  | # | Check                          | Validation Method                                                 | On Failure                              |
  |---|--------------------------------|-------------------------------------------------------------------|-----------------------------------------|
  | 1 | Strategy code compiles         | Parse and compile the strategy code; no syntax/runtime errors     | Block deploy; show compilation errors   |
  | 2 | Instrument is valid            | Verify instrument exists in master data, is active, not suspended | Block deploy; show "Invalid instrument" |
  | 3 | Flattrade token valid          | Call Flattrade `UserDetails` API; expect HTTP 200 + valid response| Block deploy; prompt re-authentication  |
  | 4 | Zerodha WebSocket connected    | Check WebSocket connection state; verify ticks are flowing        | Block deploy; show reconnect option     |
  | 5 | Sufficient margin available    | Call `GetOrderMargin` with strategy's initial order parameters    | Block deploy; show margin shortfall     |
  | 6 | Risk limits configured         | Verify `daily_loss_limit`, `max_position_size`, `max_open_positions` are set | Block deploy; redirect to risk config |
  | 7 | Capital allocated              | Verify user has assigned capital amount for this strategy         | Block deploy; show capital config       |

  - All checks run in parallel where possible; results displayed as a checklist with pass/fail indicators.
  - User cannot proceed until all blocking checks pass.

### 2.3 Deployment Confirmation

- **FR-LT-003**: After all checks pass, a **deployment confirmation dialog** shall display:
  - Strategy name and version
  - Instrument(s): trading symbol, exchange
  - Capital allocated: INR amount
  - Product type: MIS / CNC / NRML
  - Risk limits: daily loss limit, max position size, max open positions
  - Auto-start setting: enabled/disabled, start time
  - Auto-stop setting: enabled/disabled, stop time, squareoff time
  - Estimated margin requirement (from GetOrderMargin)
  - Checkbox: "I confirm this strategy will place REAL orders with REAL money"
  - "Deploy" and "Cancel" buttons

### 2.4 Deployment Execution

- **FR-LT-004**: Upon confirmed deployment, the system shall:
  1. Create a `strategy_deployments` record with status `DEPLOYED` and all configuration
  2. Create a strategy execution context containing:
     - Strategy instance (compiled code)
     - Allocated capital and risk limits
     - Instrument subscription list
     - Order executor reference (Flattrade)
     - Position tracker (initialized from any existing positions)
     - Logger instance
  3. Subscribe to instrument tick data via Zerodha WebSocket
  4. Call strategy's `onInit()` lifecycle method
  5. Set strategy status to `RUNNING` if auto-start is enabled and within market hours; otherwise set to `DEPLOYED` (waiting for start)
  6. Emit `strategy.deployed` event on the event bus

---

## 3. Execution Flow

### 3.1 Tick Processing

- **FR-LT-010**: The live trading engine shall feed real-time market data to the strategy:
  - Zerodha WebSocket ticks arrive for subscribed instruments
  - Each tick is passed to the strategy's `onTick(tick)` callback
  - Candle aggregation engine builds OHLCV candles at the configured timeframe (1min, 5min, 15min, etc.)
  - When a candle closes, the strategy's `onCandle(candle)` callback is invoked
  - Tick processing is single-threaded per strategy to ensure sequential signal generation
  - If tick processing takes > 100ms, log a warning (strategy may be too computationally heavy)

### 3.2 Signal to Order Translation

- **FR-LT-011**: When a strategy calls `buy()` or `sell()`, the live trading engine shall:
  1. Validate order parameters (quantity, price, order type, product)
  2. Run pre-trade risk checks (see Risk Management document FR-RM-001 through FR-RM-009)
  3. If risk checks pass: translate the internal order model to Flattrade `jData` format
  4. Call the Flattrade `PlaceOrder` API endpoint
  5. Process the response (extract order number or handle error)
  6. Record the order in the local database
  7. Begin order status tracking

### 3.3 Flattrade Field Mapping

- **FR-LT-012**: The internal order model shall be mapped to Flattrade `jData` format as follows:

  | Internal Field       | Flattrade jData Field | Mapping Rules                                              |
  |----------------------|-----------------------|------------------------------------------------------------|
  | side                 | trantype              | `BUY` -> `"B"`, `SELL` -> `"S"`                           |
  | product              | prd                   | `CNC` -> `"C"`, `MIS` -> `"I"`, `BO` -> `"B"`, `CO` -> `"H"`, `NRML` -> `"M"` |
  | orderType            | prctyp                | `MARKET` -> `"MKT"`, `LIMIT` -> `"LMT"`, `SL-LIMIT` -> `"SL-LMT"`, `SL-MARKET` -> `"SL-MKT"` |
  | exchange             | exch                  | `"NSE"`, `"NFO"`, `"BSE"` (pass-through)                  |
  | tradingSymbol        | tsym                  | Flattrade-format symbol (pass-through from master data)    |
  | quantity             | qty                   | Convert to string: `String(quantity)`                      |
  | price                | prc                   | Convert to string; `"0"` for MKT orders                   |
  | triggerPrice         | trgprc                | Convert to string; required for SL orders                  |
  | stopLoss (BO/CO)     | blprc                 | Convert to string; bracket/cover stop-loss price           |
  | target (BO)          | bpprc                 | Convert to string; bracket target price                    |
  | trailingSL (BO)      | trailprc              | Convert to string; trailing stop-loss points               |
  | validity             | ret                   | `DAY` -> `"DAY"`, `IOC` -> `"IOC"`                        |
  | settings.clientId    | uid, actid            | User's Flattrade client ID for both fields                 |
  | (constant)           | ordersource           | Always `"API"`                                             |
  | mktProtection (MKT)  | mkt_protection        | Default `"5"` (5% market protection for MKT/SL-MKT)       |

  - All numeric values sent as strings per Flattrade API requirements.
  - jKey (session token) added from the active Flattrade session.

### 3.4 Order Response Handling

- **FR-LT-013**: Upon receiving the Flattrade `PlaceOrder` response, the engine shall:
  - **Success** (stat: "Ok"):
    - Extract `norenordno` (Flattrade order number)
    - Store in local database: `{ orderId: norenordno, status: 'OPEN', placedAt: now }`
    - Begin order status polling
    - Log: order placed successfully with order number and latency
  - **Failure** (stat: "Not_Ok"):
    - Extract `emsg` (error message)
    - Update local order record: `{ status: 'REJECTED', rejectionReason: emsg }`
    - Notify strategy via `onOrderUpdate({ status: 'REJECTED', reason: emsg })`
    - Log: order rejected with full error details
    - Emit `order.rejected` event

### 3.5 Order Status Polling

- **FR-LT-014**: For all pending/open orders, the engine shall **poll Flattrade OrderBook** to track status changes:
  - Polling interval: every 2 seconds for the first 30 seconds, then every 5 seconds
  - Poll the full OrderBook API and filter by `norenordno`
  - Track state transitions: OPEN -> TRIGGER_PENDING -> PARTIAL -> COMPLETE | CANCELLED | REJECTED
  - Each state change triggers:
    - Local database update
    - Strategy `onOrderUpdate()` callback
    - Event bus emission
  - Stop polling when order reaches terminal state (COMPLETE, CANCELLED, REJECTED)
  - Timeout: if order stays in non-terminal state for > 5 minutes, log warning and alert user

### 3.6 Fill Processing

- **FR-LT-015**: When an order is filled (status = COMPLETE), the engine shall:
  1. Extract fill details from OrderBook response: `flprc` (fill price), `fillshares` (filled quantity), `fltm` (fill time)
  2. Update local position tracker:
     - New position: create with fill price as average price
     - Existing position (same side): add to quantity, recalculate VWAP
     - Existing position (opposite side): reduce quantity, calculate realized P&L
  3. Record trade in `trades` table with all details
  4. Calculate fees based on Indian market fee schedule
  5. Update strategy's allocated capital (reduce available, increase deployed)
  6. Notify strategy via `onOrderUpdate({ status: 'COMPLETE', fillPrice, fillQty, orderId })`
  7. Emit `trade.executed` event with trade details
  8. Update real-time P&L display

### 3.7 Rejection Handling

- **FR-LT-016**: When an order is rejected, the engine shall:
  - Log the rejection reason from Flattrade (e.g., "Insufficient funds", "Invalid price", "Order not allowed")
  - Update local order record with rejection reason and timestamp
  - Notify strategy via `onOrderUpdate({ status: 'REJECTED', reason: rejectionReason })`
  - Emit `order.rejected` event
  - If the strategy has a `onError()` callback, invoke it
  - Display rejection in the order book with red highlighting
  - Do NOT retry rejected orders (rejection indicates a fundamental issue)

### 3.8 Audit Logging

- **FR-LT-017**: Every order interaction with Flattrade shall be logged in the `audit_log` table:
  - **Request log**: full `jData` payload (with sensitive fields masked), timestamp, strategy ID
  - **Response log**: full Flattrade response, HTTP status, response time in milliseconds
  - **State change log**: every order status transition with before/after values
  - Log format: `{ timestamp, strategyId, orderId, action, request, response, latencyMs, status }`
  - Logs are immutable (append-only, no updates or deletes)
  - Retention: minimum 1 year

---

## 4. Auto-Start / Auto-Stop

### 4.1 Auto-Start

- **FR-LT-020**: The system shall support **automatic strategy start** at market open:
  - Trigger time: **9:15 AM IST** (NSE/BSE equity market open)
  - Scope: all strategies where `is_enabled = true` and `auto_start = true`
  - Pre-conditions (all must be true):
    - Today is a **trading day** (not a weekend Saturday/Sunday, not a declared market holiday)
    - Flattrade `jKey` (session token) is valid (verified via UserDetails call)
    - Zerodha `enctoken` is valid and WebSocket is connected and receiving ticks
  - If pre-conditions fail:
    - Log the failure reason
    - Send alert notification to user
    - Set strategy status to `START_FAILED` with reason
    - Do not retry automatically (user must fix the issue and manually start)
  - On successful auto-start:
    - Initialize strategy execution context
    - Subscribe to instrument ticks
    - Call strategy's `onInit()` then `onMarketOpen()`
    - Set status to `RUNNING`
    - Log auto-start event

### 4.2 Auto-Stop

- **FR-LT-021**: The system shall **automatically stop** all running strategies at market close:
  - Trigger time: **3:30 PM IST** (NSE/BSE equity market close)
  - Actions:
    - Call strategy's `onMarketClose()` callback
    - Stop processing new signals (no new orders)
    - Cancel any remaining pending orders
    - Set strategy status to `STOPPED`
    - Positions are NOT automatically closed (unless intraday squareoff applies)
  - Log auto-stop event for each strategy

### 4.3 Intraday Squareoff

- **FR-LT-022**: For **MIS (intraday) and BO/CO strategies**, the system shall auto-close all positions before market close:
  - Trigger time: **3:15 PM IST** (configurable, default 15 minutes before close)
  - For each open intraday position:
    1. Cancel any pending orders related to the position
    2. Place a **market order** (opposite side) to close the position
    3. Wait for fill confirmation
    4. Log auto-squareoff: symbol, quantity, close price, P&L
  - If squareoff order fails:
    - Retry once after 5 seconds
    - If retry fails: alert user immediately (position may remain open, broker will force-close at penalty)
    - Log failure with full details
  - Squareoff summary displayed in trade log with tag `auto_squareoff`

### 4.4 Pre-Market Warmup

- **FR-LT-023**: At **9:00 AM IST** (15 minutes before market open), the system shall perform pre-market preparation:
  1. Verify Flattrade session token validity (UserDetails call)
  2. Verify Zerodha WebSocket connection and data flow
  3. Load all enabled strategies and their configurations from database
  4. Pre-compile strategy code
  5. Verify instrument master data is up-to-date (check last refresh timestamp)
  6. Check available margin via Flattrade Limits API
  7. Validate risk configurations for each strategy
  8. Generate pre-market readiness report:
     - Number of strategies ready to start
     - Any issues detected (stale tokens, disconnected WebSocket, etc.)
  9. Send pre-market status notification to user
  10. Log pre-market warmup results

### 4.5 Post-Market Summary

- **FR-LT-024**: At **3:45 PM IST** (15 minutes after market close), the system shall generate an end-of-day summary:
  - Per-strategy summary:
    - Total trades executed
    - Realized P&L
    - Win rate
    - Largest win / largest loss
    - Orders placed / filled / rejected / cancelled
  - Portfolio-level summary:
    - Total P&L across all strategies
    - Total fees paid
    - Margin utilization (peak and average)
    - Risk limit utilization (how close to daily loss limit)
  - Summary stored in `daily_reports` table
  - Summary displayed on Dashboard next morning
  - Optional: send summary via notification (email/push)

---

## 5. Strategy Controls

### 5.1 Start

- **FR-LT-030**: The **Start** action shall:
  - Transition strategy from `DEPLOYED` or `STOPPED` to `RUNNING`
  - Initialize strategy execution context (if not already initialized)
  - Subscribe to instrument tick data
  - Call strategy's `onInit()` lifecycle method
  - Begin processing ticks and generating signals
  - Only allowed during market hours (9:15 AM - 3:30 PM) or for AMO strategies
  - Pre-conditions: Flattrade token valid, WebSocket connected

### 5.2 Pause

- **FR-LT-031**: The **Pause** action shall:
  - Transition strategy from `RUNNING` to `PAUSED`
  - Stop processing new signals -- `onTick()`/`onCandle()` callbacks still fire but `buy()`/`sell()` calls are blocked
  - Keep existing positions open (no automatic closing)
  - Keep existing pending orders active (they can still fill)
  - Continue tracking P&L on existing positions
  - Strategy can be resumed to `RUNNING` state
  - Call strategy's `onPause()` lifecycle method

### 5.3 Stop

- **FR-LT-032**: The **Stop** action shall:
  - Transition strategy from `RUNNING` or `PAUSED` to `STOPPED`
  - Stop processing signals entirely
  - Cancel all pending orders for this strategy
  - Prompt user: "Close open positions?" with options:
    - "Yes, close all" -- place market orders to close all positions
    - "No, keep positions" -- positions remain open (user manages manually)
  - Unsubscribe from instrument tick data (if no other strategy uses it)
  - Call strategy's `onStop()` lifecycle method
  - Log stop event with final P&L snapshot

### 5.4 Force Close

- **FR-LT-033**: The **Force Close** action shall:
  - Cancel **all pending orders** for the strategy (via Flattrade CancelOrder for each)
  - Close **all open positions** at market price:
    - For each position: place MKT order opposite side, full quantity
    - Wait for fill confirmation
    - Log each close order and fill
  - Transition strategy to `STOPPED`
  - This is a more aggressive version of Stop -- no prompt, immediate action
  - Requires confirmation dialog: "This will cancel all orders and close all positions for {strategy_name}. Continue?"

### 5.5 Kill Switch

- **FR-LT-034**: The **Kill Switch** is an emergency action that affects **ALL strategies globally**:
  1. Stop all running strategies (set status to `KILLED`)
  2. Cancel **all pending orders** across all strategies:
     - Fetch full OrderBook from Flattrade
     - For each order with status not in terminal state: call CancelOrder
  3. Close **all open positions** across all strategies:
     - Fetch full PositionBook from Flattrade
     - For each position with non-zero quantity: place MKT order opposite side
  4. Set global trading state to `HALTED` -- no new strategies can be started
  5. Log kill switch activation with timestamp, user, and full state snapshot
  6. Send emergency alert notification
  7. Requires manual re-enable: user must explicitly click "Re-enable Trading" and pass authentication
  - See Risk Management document (FR-RM-030 through FR-RM-034) for full kill switch requirements

---

## 6. Order Retry & Recovery

### 6.1 Network Error Retry

- **FR-LT-040**: When a `PlaceOrder` API call fails due to a **network error** (timeout, connection refused, DNS failure):
  - Retry the request up to **3 times**
  - Backoff schedule: 1 second, 2 seconds, 4 seconds (exponential)
  - Before each retry: check if the order was actually placed (see FR-LT-041)
  - If all retries fail:
    - Mark order as `FAILED` locally
    - Notify strategy via `onOrderUpdate({ status: 'FAILED', reason: 'Network error after 3 retries' })`
    - Log full error details including network error type
    - Alert user

### 6.2 Duplicate Order Prevention

- **FR-LT-041**: Before retrying a failed `PlaceOrder` call, the system shall **verify the order was not already placed**:
  - Call Flattrade `OrderBook` API
  - Search for an order matching: same symbol, same side, same quantity, placed within last 30 seconds
  - If a matching order is found:
    - Do NOT retry (order was actually placed despite the apparent failure)
    - Update local record with the found order's `norenordno`
    - Begin normal order status tracking
    - Log: "Order found on retry check -- duplicate prevented"
  - If no matching order found: proceed with retry

### 6.3 API Timeout Handling

- **FR-LT-042**: If the Flattrade API call **times out** (response not received within 10 seconds):
  - Treat as a potential failure (order may or may not have been placed)
  - Immediately check OrderBook for the order (same logic as FR-LT-041)
  - If found: order was placed successfully; track normally
  - If not found: retry with duplicate prevention check
  - Log the timeout event with elapsed time

### 6.4 Application Restart Recovery

- **FR-LT-043**: If the application **restarts during market hours** (crash, deployment, manual restart):
  1. On startup, detect if current time is within market hours (9:15 AM - 3:30 PM IST)
  2. Query `strategy_deployments` table for strategies with status `RUNNING` or `PAUSED`
  3. For each such strategy:
     - Reload strategy code and configuration
     - Re-initialize execution context
     - Re-subscribe to instrument tick data
     - Reconcile positions (see FR-LT-044)
     - Resume strategy execution
     - Log recovery event
  4. If recovery fails for a strategy:
     - Set status to `RECOVERY_FAILED`
     - Alert user
     - Do NOT attempt to trade with inconsistent state

### 6.5 Position Reconciliation

- **FR-LT-044**: The system shall **reconcile local position state** with Flattrade's actual positions:
  - Call Flattrade `PositionBook` API to get actual exchange positions
  - Compare with locally tracked positions for each strategy
  - **Match**: positions agree -- no action needed
  - **Mismatch types**:
    - Local shows position but Flattrade doesn't: likely missed a fill or close. Update local to match Flattrade.
    - Flattrade shows position but local doesn't: likely missed a fill event. Update local to match Flattrade and mark as `reconciled`.
    - Quantity mismatch: adjust local quantity to match Flattrade. Calculate P&L adjustment.
    - Price mismatch (average price): update local average price to match Flattrade.
  - Log every reconciliation adjustment with before/after values
  - If mismatch count exceeds threshold (configurable, default 3): pause strategy and alert user
  - Reconciliation runs:
    - On application startup
    - Every 15 minutes during market hours
    - On demand via API call

---

## 7. Logging & Audit Trail

### 7.1 Signal Logging

- **FR-LT-050**: Every strategy signal shall be logged with full context:
  ```
  {
    timestamp: "2026-02-14T10:30:00.123+05:30",
    strategyId: "uuid",
    signalType: "BUY",
    instrument: "NIFTY24FEBFUT",
    reason: "RSI crossed above 30, MACD bullish crossover",
    indicators: {
      rsi: 31.5,
      macd: { line: 12.3, signal: 11.8, histogram: 0.5 },
      sma_20: 21850,
      ltp: 21900
    },
    candleData: { open: 21880, high: 21920, low: 21870, close: 21900, volume: 12500 },
    action: "PLACE_ORDER",
    orderParams: { side: "BUY", qty: 50, type: "MARKET", product: "MIS" }
  }
  ```

### 7.2 Order Logging

- **FR-LT-051**: Every order placed shall be logged with request and response details:
  - **Request**: full Flattrade jData payload (sanitized: no jKey in logs), timestamp
  - **Response**: full Flattrade response body, HTTP status code, response time in milliseconds
  - **Latency tracking**: time from `buy()`/`sell()` call to Flattrade response received
  - Format: `{ timestamp, strategyId, orderId, action: "PLACE_ORDER", request: {...}, response: {...}, latencyMs: 234 }`

### 7.3 Fill Logging

- **FR-LT-052**: Every trade fill shall be logged with complete details:
  - Order ID, fill price, fill quantity, fill time
  - Position state after fill: quantity, average price, unrealized P&L
  - Realized P&L (if closing a position)
  - Fee breakdown: brokerage, STT, transaction charges, GST, SEBI, stamp duty
  - Net proceeds/cost

### 7.4 Error Logging

- **FR-LT-053**: Every error shall be logged with:
  - Timestamp (IST and UTC)
  - Error type/category (NETWORK, API_ERROR, VALIDATION, RISK_CHECK, INTERNAL)
  - Error message and stack trace
  - Context: strategy ID, order ID, instrument, action being performed
  - Severity: INFO, WARN, ERROR, CRITICAL
  - For CRITICAL errors: trigger immediate alert notification

### 7.5 Log Viewing

- **FR-LT-054**: Logs shall be viewable in the **Trade Monitor -> Strategy Log** tab:
  - Filter by strategy, log level, date range, log type (signal/order/trade/error)
  - Search within log messages
  - Real-time log streaming (new logs appear without page refresh)
  - Log detail view: expandable rows showing full JSON payload
  - Export: download logs as JSON or CSV for specified date range

### 7.6 Log Persistence

- **FR-LT-055**: All logs shall be persisted in the `audit_log` table:
  ```sql
  CREATE TABLE audit_log (
    id              BIGSERIAL PRIMARY KEY,
    timestamp       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    strategy_id     UUID REFERENCES strategies(id),
    deployment_id   UUID REFERENCES strategy_deployments(id),
    order_id        VARCHAR(50),
    log_type        VARCHAR(20) NOT NULL,  -- SIGNAL, ORDER, TRADE, ERROR, SYSTEM, RISK
    log_level       VARCHAR(10) NOT NULL,  -- DEBUG, INFO, WARN, ERROR, CRITICAL
    action          VARCHAR(50),           -- PLACE_ORDER, CANCEL_ORDER, FILL, etc.
    message         TEXT NOT NULL,
    details         JSONB,                 -- structured payload
    latency_ms      INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX idx_audit_log_strategy ON audit_log(strategy_id, timestamp);
  CREATE INDEX idx_audit_log_type ON audit_log(log_type, timestamp);
  CREATE INDEX idx_audit_log_order ON audit_log(order_id);
  ```
  - Retention: minimum 1 year, configurable
  - Old logs can be archived to cold storage after retention period

---

## 8. Strategy Deployment Database Schema

- **FR-LT-060**: `strategy_deployments` table:
  ```sql
  CREATE TABLE strategy_deployments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    strategy_id         UUID NOT NULL REFERENCES strategies(id),
    user_id             UUID NOT NULL REFERENCES users(id),
    mode                VARCHAR(10) NOT NULL DEFAULT 'live',  -- 'live' or 'paper'
    status              VARCHAR(20) NOT NULL DEFAULT 'DEPLOYED',
      -- DEPLOYED, RUNNING, PAUSED, STOPPED, KILLED, START_FAILED, RECOVERY_FAILED
    instrument_token    INTEGER NOT NULL,
    trading_symbol      VARCHAR(50) NOT NULL,
    exchange            VARCHAR(10) NOT NULL,
    product_type        VARCHAR(10) NOT NULL,  -- MIS, CNC, NRML
    allocated_capital   DECIMAL(15,2) NOT NULL,
    risk_config         JSONB NOT NULL,
      -- { dailyLossLimit, maxPositionSize, maxOpenPositions, squareoffTime, ... }
    strategy_params     JSONB,
      -- strategy-specific parameters (indicators, thresholds, etc.)
    auto_start          BOOLEAN NOT NULL DEFAULT true,
    auto_stop           BOOLEAN NOT NULL DEFAULT true,
    is_enabled          BOOLEAN NOT NULL DEFAULT true,
    started_at          TIMESTAMPTZ,
    stopped_at          TIMESTAMPTZ,
    last_signal_at      TIMESTAMPTZ,
    total_trades        INTEGER NOT NULL DEFAULT 0,
    realized_pnl        DECIMAL(15,2) NOT NULL DEFAULT 0,
    deployed_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ```

- **FR-LT-061**: `live_positions` table:
  ```sql
  CREATE TABLE live_positions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deployment_id       UUID NOT NULL REFERENCES strategy_deployments(id),
    strategy_id         UUID NOT NULL REFERENCES strategies(id),
    instrument_token    INTEGER NOT NULL,
    trading_symbol      VARCHAR(50) NOT NULL,
    exchange            VARCHAR(10) NOT NULL,
    product_type        VARCHAR(10) NOT NULL,
    quantity            INTEGER NOT NULL DEFAULT 0,
    average_price       DECIMAL(15,4) NOT NULL DEFAULT 0,
    last_price          DECIMAL(15,4),
    unrealized_pnl      DECIMAL(15,2) DEFAULT 0,
    realized_pnl        DECIMAL(15,2) DEFAULT 0,
    day_buy_qty         INTEGER DEFAULT 0,
    day_sell_qty        INTEGER DEFAULT 0,
    day_buy_avg         DECIMAL(15,4) DEFAULT 0,
    day_sell_avg        DECIMAL(15,4) DEFAULT 0,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(deployment_id, instrument_token, product_type)
  );
  ```

- **FR-LT-062**: `live_orders` table:
  ```sql
  CREATE TABLE live_orders (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deployment_id       UUID NOT NULL REFERENCES strategy_deployments(id),
    strategy_id         UUID NOT NULL REFERENCES strategies(id),
    flattrade_order_id  VARCHAR(50),  -- norenordno from Flattrade
    internal_order_id   VARCHAR(50) NOT NULL UNIQUE,
    parent_order_id     VARCHAR(50),  -- for BO/CO child orders
    instrument_token    INTEGER NOT NULL,
    trading_symbol      VARCHAR(50) NOT NULL,
    exchange            VARCHAR(10) NOT NULL,
    side                VARCHAR(4) NOT NULL,     -- BUY, SELL
    order_type          VARCHAR(10) NOT NULL,    -- MKT, LMT, SL-LMT, SL-MKT
    product             VARCHAR(10) NOT NULL,    -- MIS, CNC, NRML, BO, CO
    quantity            INTEGER NOT NULL,
    filled_quantity     INTEGER NOT NULL DEFAULT 0,
    price               DECIMAL(15,4),
    trigger_price       DECIMAL(15,4),
    fill_price          DECIMAL(15,4),
    stop_loss           DECIMAL(15,4),
    target              DECIMAL(15,4),
    trailing_sl         DECIMAL(15,4),
    validity            VARCHAR(5) DEFAULT 'DAY',
    status              VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    rejection_reason    VARCHAR(500),
    signal_reason       TEXT,         -- why the strategy generated this order
    placed_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    acknowledged_at     TIMESTAMPTZ,
    filled_at           TIMESTAMPTZ,
    cancelled_at        TIMESTAMPTZ
  );
  ```

- **FR-LT-063**: `live_trades` table:
  ```sql
  CREATE TABLE live_trades (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deployment_id       UUID NOT NULL REFERENCES strategy_deployments(id),
    strategy_id         UUID NOT NULL REFERENCES strategies(id),
    order_id            VARCHAR(50) NOT NULL,
    flattrade_order_id  VARCHAR(50),
    instrument_token    INTEGER NOT NULL,
    trading_symbol      VARCHAR(50) NOT NULL,
    exchange            VARCHAR(10) NOT NULL,
    side                VARCHAR(4) NOT NULL,
    quantity            INTEGER NOT NULL,
    fill_price          DECIMAL(15,4) NOT NULL,
    fees_brokerage      DECIMAL(10,2) DEFAULT 0,
    fees_stt            DECIMAL(10,2) DEFAULT 0,
    fees_txn_charge     DECIMAL(10,2) DEFAULT 0,
    fees_gst            DECIMAL(10,2) DEFAULT 0,
    fees_sebi           DECIMAL(10,2) DEFAULT 0,
    fees_stamp_duty     DECIMAL(10,2) DEFAULT 0,
    fees_total          DECIMAL(10,2) DEFAULT 0,
    net_amount          DECIMAL(15,2) NOT NULL,
    realized_pnl        DECIMAL(15,2),
    traded_at           TIMESTAMPTZ NOT NULL
  );
  ```

---

## 9. API Endpoints

### 9.1 Deployment & Lifecycle

- **FR-LT-070**: `POST /api/live-trading/deploy/:strategyId`
  - Request body: `{ instrumentToken, tradingSymbol, exchange, productType, allocatedCapital, riskConfig, strategyParams, autoStart, autoStop }`
  - Runs pre-deployment checks (FR-LT-002)
  - Creates deployment record
  - Response: `{ deploymentId, status: "DEPLOYED", checks: [...] }`

- **FR-LT-071**: `POST /api/live-trading/start/:strategyId`
  - Starts a deployed strategy (transitions DEPLOYED/STOPPED -> RUNNING)
  - Response: `{ status: "RUNNING", startedAt }`

- **FR-LT-072**: `POST /api/live-trading/pause/:strategyId`
  - Pauses a running strategy (RUNNING -> PAUSED)
  - Response: `{ status: "PAUSED", pausedAt }`

- **FR-LT-073**: `POST /api/live-trading/stop/:strategyId`
  - Request body: `{ closePositions: boolean }`
  - Stops a strategy; optionally closes positions
  - Response: `{ status: "STOPPED", stoppedAt, closedPositions: [...] }`

- **FR-LT-074**: `POST /api/live-trading/force-close/:strategyId`
  - Cancels all pending orders, closes all positions at market
  - Response: `{ cancelledOrders: [...], closedPositions: [...], status: "STOPPED" }`

- **FR-LT-075**: `POST /api/live-trading/kill-switch`
  - Emergency stop: all strategies, all orders, all positions
  - Response: `{ killedStrategies: [...], cancelledOrders: [...], closedPositions: [...], tradingState: "HALTED" }`

### 9.2 Status & Data

- **FR-LT-076**: `GET /api/live-trading/status`
  - Returns status of all live strategy deployments
  - Response: `[{ deploymentId, strategyId, strategyName, status, instrument, pnl, positionQty, openOrders }]`

- **FR-LT-077**: `GET /api/live-trading/positions`
  - Query params: `?strategyId=` (optional filter)
  - Returns all live positions across strategies
  - Response: `[{ symbol, exchange, product, quantity, avgPrice, ltp, pnl, strategyName }]`

- **FR-LT-078**: `GET /api/live-trading/orders`
  - Query params: `?strategyId=`, `?status=`, `?from=`, `?to=`
  - Returns all live orders across strategies
  - Response: `[{ orderId, time, symbol, side, type, qty, filledQty, price, status, strategyName }]`

### 9.3 Recovery & Reconciliation

- **FR-LT-079**: `POST /api/live-trading/reconcile`
  - Triggers manual position reconciliation with Flattrade
  - Response: `{ reconciled: true, adjustments: [...] }`

---

## 10. Market Hours & Holiday Calendar

- **FR-LT-080**: The system shall maintain a **trading calendar** with:
  - Standard market hours: 9:15 AM to 3:30 PM IST (Monday-Friday)
  - Pre-market session: 9:00 AM to 9:15 AM IST
  - NSE/BSE holiday list (updated annually, editable by admin)
  - Special trading sessions (e.g., Muhurat Trading on Diwali)

- **FR-LT-081**: The holiday list shall be stored in the database:
  ```sql
  CREATE TABLE market_holidays (
    id          SERIAL PRIMARY KEY,
    date        DATE NOT NULL UNIQUE,
    exchange    VARCHAR(10) NOT NULL DEFAULT 'NSE',
    description VARCHAR(255),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ```

- **FR-LT-082**: The system shall provide a `GET /api/market/is-trading-day` endpoint that returns whether today is a trading day and the next trading day.

---

## 11. Non-Functional Requirements

- **FR-LT-090**: Order placement latency (from strategy `buy()`/`sell()` call to Flattrade API call sent) shall be < 50ms.
- **FR-LT-091**: The system shall support at least 5 concurrent live trading strategies.
- **FR-LT-092**: The system shall handle Flattrade API rate limits gracefully (queue orders if rate-limited, process in order).
- **FR-LT-093**: All live trading operations shall be idempotent where possible (especially order placement with duplicate prevention).
- **FR-LT-094**: The system shall gracefully degrade on WebSocket disconnection: pause signal generation, reconnect, resume. No orders placed during disconnection.
- **FR-LT-095**: Memory usage per running strategy shall not exceed 100MB.
- **FR-LT-096**: The system shall send heartbeat checks every 30 seconds to verify Flattrade and Zerodha connectivity; alert on failure.
