# Paper Trading Engine

> **Module:** 04-PAPER-TRADING | **File:** 01-paper-trading-engine.md
> **Last Updated:** 2026-02-14

## 1. Purpose & Overview

The Paper Trading Engine provides a **simulated trading environment** using **live market data** with **virtual capital**. It serves as the critical bridge between backtesting and live trading, allowing users to validate strategy performance in real-time market conditions without risking actual money.

### Design Principles

- **Identical execution logic to live trading** -- the same strategy code runs in both paper and live modes; only the order execution layer differs.
- **Live data, simulated fills** -- market data comes from the real Zerodha WebSocket feed; order fills are computed locally by the paper trading engine.
- **Complete isolation** -- paper trading never touches the Flattrade order API. There is no code path from paper mode to a real order placement call.
- **Persistence** -- all paper trading state (portfolios, positions, orders, trades) is persisted in the database and survives application restarts.

---

## 2. Virtual Portfolio Management

### 2.1 Portfolio Creation & Configuration

- **FR-PT-001**: The system shall support **configurable starting capital** for each paper portfolio. The default starting capital is 1,00,000 INR (one lakh rupees). Users may set any positive amount.

- **FR-PT-002**: Paper portfolios shall be **completely independent** from the live portfolio. A paper portfolio maintains its own:
  - Cash balance (virtual funds available for trading)
  - Open positions (quantity, average price, unrealized P&L)
  - Order book (pending and executed paper orders)
  - Trade history (all completed paper trades)
  - No data is shared or cross-referenced with the live Flattrade account for trading purposes.

- **FR-PT-003**: The system shall support **multiple simultaneous paper portfolios**. Each deployed strategy receives its own dedicated paper portfolio. A single user can run N strategies, each with its own isolated paper portfolio, positions, and P&L tracking.

- **FR-PT-004**: All paper portfolio data shall be **persisted in the database** using the following schema:
  - `paper_portfolios` table: id, name, strategy_id, starting_capital, current_cash, created_at, updated_at, status (active/stopped/reset)
  - `paper_positions` table: portfolio_id, instrument_token, trading_symbol, exchange, quantity, average_price, last_price, unrealized_pnl, product_type
  - `paper_orders` table: portfolio_id, order_id (UUID), instrument details, side, order_type, product, quantity, price, trigger_price, status, timestamps
  - `paper_trades` table: portfolio_id, trade_id, order_id, instrument details, side, quantity, price, fees, net_amount, timestamp
  - All tables use `mode='paper'` flag to distinguish from live data when stored in shared tables.

- **FR-PT-005**: The system shall provide a **portfolio reset** function that:
  - Stops any running strategy associated with the portfolio
  - Clears all open positions (no simulated close orders needed)
  - Clears all pending orders
  - Archives the trade history (moved to `paper_trades_archive` or flagged as `reset_cycle=N`)
  - Restores cash balance to the configured starting capital
  - Resets the equity curve data
  - Logs the reset event with timestamp and reason

### 2.2 Portfolio Accounting

- **FR-PT-006**: When a paper buy order is filled, the system shall:
  - Deduct `(fill_price * quantity) + fees` from the portfolio cash balance
  - Create or update the position record (add to quantity, recalculate average price)
  - Record the trade in `paper_trades`

- **FR-PT-007**: When a paper sell order is filled, the system shall:
  - Add `(fill_price * quantity) - fees` to the portfolio cash balance
  - Reduce or close the position record
  - Calculate realized P&L: `(fill_price - average_buy_price) * quantity - fees`
  - Record the trade in `paper_trades`

- **FR-PT-008**: The system shall reject paper orders if the portfolio has **insufficient virtual funds**:
  - For buy orders: required = `price * quantity + estimated_fees`
  - For sell orders: must hold sufficient quantity in the position
  - Rejection reason logged and returned to the strategy

- **FR-PT-009**: The system shall track **cumulative statistics** per portfolio:
  - Total trades count
  - Win rate (percentage of profitable trades)
  - Total realized P&L
  - Total fees paid (simulated)
  - Maximum drawdown
  - Sharpe ratio (updated daily)

---

## 3. Order Simulation

### 3.1 Supported Order Types

- **FR-PT-010**: The paper trading engine shall simulate **all order types** supported by the live trading engine:
  - Market (MKT)
  - Limit (LMT)
  - Stop-Loss Limit (SL-LMT)
  - Stop-Loss Market (SL-MKT)
  - Bracket Order (BO) -- simulated parent + child orders
  - Cover Order (CO) -- simulated parent + stop-loss child

### 3.2 Market Order Simulation

- **FR-PT-011**: Market orders shall be **filled at the current LTP** (Last Traded Price) from the WebSocket tick feed, plus a configurable slippage amount:
  - Buy fill price = `LTP + (LTP * slippage_bps / 10000)`
  - Sell fill price = `LTP - (LTP * slippage_bps / 10000)`
  - Fill price is rounded to the instrument's tick size (0.05 for equities, 0.05 for NIFTY options, etc.)

### 3.3 Limit Order Simulation

- **FR-PT-012**: Limit orders shall be **filled when the LTP crosses the limit price**:
  - Buy limit order: fills when `LTP <= limit_price`
  - Sell limit order: fills when `LTP >= limit_price`
  - Fill price = limit_price (not LTP, simulating proper limit fill behavior)
  - If the LTP gaps through the limit price, fill at the limit price (favorable fill)

### 3.4 Stop-Loss Order Simulation

- **FR-PT-013**: Stop-loss orders shall follow a **two-step trigger + fill** process:
  - **SL-LMT**: When `LTP <= trigger_price` (for sell SL) or `LTP >= trigger_price` (for buy SL), the order becomes a limit order at the specified limit price. Then follows limit order fill logic.
  - **SL-MKT**: When trigger price is hit, the order becomes a market order. Fills at LTP + slippage.
  - Stop-loss trigger evaluation happens on every incoming tick.

### 3.5 Fill Latency Simulation

- **FR-PT-014**: The system shall support **optional fill latency simulation** to approximate real-world execution delays:
  - Configurable delay range: 0 to 500 milliseconds (default: 0ms for instant fill)
  - When enabled, the fill is delayed by a random duration within the configured range
  - During the delay, the LTP may change -- the fill uses the LTP at the time of actual fill (not at order submission time)
  - This simulates the latency between order submission and exchange acknowledgment

### 3.6 Slippage Model

- **FR-PT-015**: The paper trading engine shall use the **same configurable slippage model** as the backtesting engine:
  - Default: 5 basis points (0.05%)
  - Configurable per strategy: 0 to 50 bps
  - Applied to market orders and stop-loss market orders
  - Direction-aware: increases cost for buys, decreases proceeds for sells
  - Slippage model options:
    - `fixed_bps`: constant slippage in basis points
    - `percentage`: constant slippage as percentage of price
    - `none`: no slippage (optimistic simulation)

### 3.7 Fee Calculation

- **FR-PT-016**: The paper trading engine shall apply the **same Indian market fee structure** as the backtesting engine. Fees calculated per trade:

  | Fee Component         | Equity Intraday (MIS) | Equity Delivery (CNC) | F&O Futures  | F&O Options  |
  |-----------------------|-----------------------|-----------------------|--------------|--------------|
  | Brokerage             | Flat per order or 0   | Flat per order or 0   | Flat/order   | Flat/order   |
  | STT                   | 0.025% (sell side)    | 0.1% (both sides)     | 0.02% (sell) | 0.1% (sell)  |
  | Exchange Txn Charge   | 0.00345% (NSE)        | 0.00345% (NSE)        | 0.002%       | 0.05%        |
  | GST                   | 18% on (brokerage + txn charge) | same         | same         | same         |
  | SEBI Charges          | 0.0001%               | 0.0001%               | 0.0001%      | 0.0001%      |
  | Stamp Duty            | 0.003% (buy side)     | 0.015% (buy side)     | 0.002%       | 0.003%       |

  - Fee rates are configurable and stored in a `fee_schedule` configuration
  - Total fees deducted from portfolio cash on each fill

### 3.8 Bracket Order Simulation

- **FR-PT-017**: When a Bracket Order is placed in paper trading:
  1. The **parent order** (entry) is placed and filled per normal order simulation rules
  2. Upon parent fill, two **child orders** are automatically created:
     - **Target order**: limit order at `entry_price + target_points` (buy) or `entry_price - target_points` (sell)
     - **Stop-loss order**: SL order at `entry_price - stoploss_points` (buy) or `entry_price + stoploss_points` (sell)
  3. When either child order is filled, the other child order is **automatically cancelled** (OCO behavior)
  4. If trailing stop-loss is configured, the SL price is adjusted as the price moves in favor:
     - For long: if LTP rises by `trail_points`, move SL up by `trail_points`
     - For short: if LTP falls by `trail_points`, move SL down by `trail_points`

### 3.9 Cover Order Simulation

- **FR-PT-018**: When a Cover Order is placed in paper trading:
  1. The **parent order** (entry) is placed and filled per normal order simulation rules
  2. Upon parent fill, a **stop-loss child order** is automatically created at the specified stop-loss price
  3. The stop-loss order cannot be cancelled independently (only via ExitSNO equivalent)
  4. No target order is created (user must manually exit or strategy must call sell/buy to close)

### 3.10 Partial Fill Simulation

- **FR-PT-019**: The system shall support **optional partial fill simulation**:
  - When disabled (default): all orders fill completely in a single fill event
  - When enabled: orders may fill in multiple tranches based on simulated volume
  - Partial fill probability and size configurable per strategy
  - Each partial fill triggers an onOrderUpdate callback with updated filled quantity

---

## 4. Strategy Integration

### 4.1 Deployment

- **FR-PT-020**: Users shall be able to **deploy a strategy to paper trading** via:
  - A "Paper Trade" button on the Strategy Builder page
  - A "Paper Trade This" button on Backtest Results page
  - The strategy deployment dialog with mode selector (paper/live)
  - API call to `POST /api/paper-trading/start`
  - Deployment creates a new paper portfolio (or reuses an existing one for the strategy)

### 4.2 Data Feed

- **FR-PT-021**: Paper trading strategies shall receive **live tick data** from the Zerodha WebSocket feed -- the exact same data stream used by live trading:
  - Tick data includes: LTP, volume, open, high, low, close, bid/ask (when available)
  - Candle aggregation (1min, 5min, etc.) is performed identically to live mode
  - The strategy's `onTick()` and `onCandle()` callbacks receive real market data
  - No artificial delays or modifications to the data feed

### 4.3 Order Interface

- **FR-PT-022**: When a paper trading strategy calls `buy()` or `sell()`, the paper trading engine shall:
  1. Validate the order parameters (quantity > 0, valid order type, valid instrument)
  2. Run pre-trade risk checks (sufficient virtual capital, position limits)
  3. Assign a unique paper order ID (UUID format: `PAPER-{uuid}`)
  4. Add the order to the paper order book with status `PENDING`
  5. Begin order simulation (evaluate fill conditions on each tick)
  6. The call returns immediately with the paper order ID (non-blocking)

### 4.4 Order Update Callbacks

- **FR-PT-023**: The paper trading engine shall call the strategy's `onOrderUpdate()` callback for every order state change:
  - Order acknowledged (PENDING -> OPEN)
  - Order triggered (TRIGGER_PENDING -> OPEN, for SL orders)
  - Partial fill (with filled quantity and remaining quantity)
  - Complete fill (with fill price, quantity, fees)
  - Cancellation (with reason)
  - Rejection (with reason: insufficient funds, risk limit, etc.)
  - The callback payload format is identical to live Flattrade order updates

### 4.5 Concurrent Strategies

- **FR-PT-024**: The system shall support **multiple strategies running in paper trading simultaneously**:
  - Each strategy runs in its own execution context (isolated event loop or worker)
  - Strategies may subscribe to the same or different instruments
  - Shared WebSocket connections for market data (one connection, multiple subscribers)
  - No interference between strategies (one strategy's orders do not affect another's)
  - System resource limits: configurable max concurrent paper strategies (default: 10)

### 4.6 Isolated P&L

- **FR-PT-025**: Each paper trading strategy instance shall maintain **completely independent** position and P&L tracking:
  - Separate position records per strategy-portfolio pair
  - Separate realized P&L accumulator
  - Separate unrealized P&L calculation
  - Separate equity curve
  - Aggregated paper portfolio P&L available as a rollup view

---

## 5. Real-Time Tracking

### 5.1 Live P&L

- **FR-PT-030**: Unrealized P&L shall be **recalculated on every incoming tick** for all open paper positions:
  - Long position: `unrealized_pnl = (current_LTP - average_buy_price) * quantity`
  - Short position: `unrealized_pnl = (average_sell_price - current_LTP) * quantity`
  - Total P&L = realized_pnl + unrealized_pnl
  - P&L values pushed to frontend via Server-Sent Events (SSE) or WebSocket
  - Update frequency: on every tick for the held instrument (real-time)

### 5.2 Position Table

- **FR-PT-031**: The paper trading position table shall display the **same columns and format** as the live position table:

  | Column           | Description                                    |
  |------------------|------------------------------------------------|
  | Symbol           | Trading symbol (e.g., RELIANCE-EQ)             |
  | Exchange         | NSE / BSE / NFO                                |
  | Product          | MIS / CNC / NRML                               |
  | Quantity         | Net quantity (positive = long, negative = short)|
  | Avg Price        | Volume-weighted average entry price             |
  | LTP              | Last traded price (live from WebSocket)         |
  | P&L              | Unrealized P&L in INR                          |
  | P&L %            | Unrealized P&L as percentage of invested amount|
  | Day Change       | P&L change since market open                   |
  | Value            | Current market value of position                |

### 5.3 Order Book

- **FR-PT-032**: The paper order book shall display all simulated orders:
  - Pending orders: orders awaiting fill conditions
  - Filled orders: completed paper trades
  - Cancelled orders: orders cancelled by strategy or user
  - Rejected orders: orders that failed validation
  - Each order shows: Order ID, Time, Symbol, Side (B/S), Type, Product, Qty, Filled Qty, Price, Trigger Price, Status
  - Pending orders have "Cancel" action button

### 5.4 Trade Log

- **FR-PT-033**: All paper trades shall be recorded in the trades table with `mode='paper'`:
  - Trade ID (auto-generated)
  - Order ID (reference to paper order)
  - Portfolio ID
  - Strategy ID
  - Timestamp (exact fill time)
  - Instrument details (symbol, exchange, token)
  - Side (BUY/SELL)
  - Quantity
  - Fill price
  - Fees breakdown (brokerage, STT, charges, GST, stamp duty)
  - Net amount
  - Realized P&L (for closing trades)
  - Mode = 'paper' (distinguishes from live trades)

### 5.5 Equity Curve

- **FR-PT-034**: The system shall track **portfolio value at regular intervals** to build an equity curve:
  - Sampling frequency: every 5 minutes during market hours (9:15 AM to 3:30 PM)
  - Portfolio value = cash_balance + sum(position_quantity * current_LTP) for all positions
  - Data stored in `paper_equity_snapshots` table: portfolio_id, timestamp, portfolio_value, cash, positions_value
  - End-of-day snapshot always captured at 3:30 PM
  - Equity curve displayed as a line chart on the paper trading dashboard
  - Supports date range selection for historical equity curve viewing

---

## 6. Mode Indicator & Safety

### 6.1 Visual Distinction

- **FR-PT-040**: The paper trading interface shall have a **clear visual distinction** from live trading:
  - Blue-themed border or header bar on all paper trading pages
  - Background color tint: subtle blue tint (#EBF5FB or similar)
  - Paper trading icon: a distinctive "simulated" or "paper" icon in the navigation
  - Font or label style difference to reinforce the mode distinction
  - The mode indicator is always visible -- never scrolls out of view

### 6.2 Paper Badge

- **FR-PT-041**: A **"PAPER" badge** shall be displayed on:
  - The page header/title of all paper trading views
  - Each row in the order book when viewing combined (paper + live) views
  - Each row in the trade log when viewing combined views
  - The strategy card in the dashboard when strategy is in paper mode
  - The portfolio summary section
  - Badge styling: blue background, white text, rounded pill shape

### 6.3 Trade Marking

- **FR-PT-042**: Paper trades shall be **clearly marked** in all contexts where they appear alongside live data:
  - `mode` column in trade log table with value "PAPER" (blue) vs "LIVE" (green)
  - Filter toggle: "Show Paper Trades" / "Show Live Trades" / "Show All"
  - Export functionality labels paper trades in CSV/Excel output
  - API responses include `mode: "paper"` field on all paper trade/order/position objects

### 6.4 API Isolation

- **FR-PT-043**: The paper trading engine shall **never call any Flattrade order API**:
  - No calls to PlaceOrder, ModifyOrder, CancelOrder, ExitSNOOrder
  - No calls to PlaceGTTOrder, PlaceOCOOrder
  - The paper trading engine has no reference to or import of the Flattrade order service
  - Architectural enforcement: the paper trading module depends on a `PaperOrderExecutor` interface, not the `FlattradeOrderExecutor`
  - Integration test: verify that deploying and running a paper strategy produces zero Flattrade API calls

---

## 7. Transition to Live Trading

### 7.1 Go Live Action

- **FR-PT-050**: A **"Go Live"** button shall be available on:
  - The paper trading results/summary page for each strategy
  - The strategy card context menu
  - Only enabled when the strategy has completed at least one paper trading session

### 7.2 Confirmation Dialog

- **FR-PT-051**: Clicking "Go Live" shall display a **confirmation dialog** with:
  - Warning header: "You are about to enable LIVE TRADING"
  - Warning text: "This will execute real orders on the exchange via Flattrade. Real money will be at risk."
  - Strategy name and instrument(s)
  - Capital to be allocated
  - Risk limits summary
  - Paper trading performance summary (total P&L, win rate, max drawdown)
  - Two-step confirmation: checkbox "I understand this uses real money" + "Confirm Go Live" button
  - "Cancel" button prominently displayed

### 7.3 Pre-Flight Checks

- **FR-PT-052**: Before transitioning to live, the system shall run **pre-flight checks**:

  | Check                        | Validation                                                    | Fail Action          |
  |------------------------------|---------------------------------------------------------------|----------------------|
  | Flattrade token valid        | Call Flattrade UserDetails; expect valid response              | Block, show re-auth  |
  | WebSocket connected          | Verify Zerodha WebSocket is connected and receiving ticks      | Block, show reconnect|
  | Sufficient margin/capital    | Call GetOrderMargin for initial order; compare with allocated  | Block, show shortfall|
  | Risk limits configured       | Verify daily_loss_limit, max_position, etc. are set           | Block, show config   |
  | Minimum paper trading done   | Check paper trading duration >= configured minimum (default: 1 day) | Warn (can override) |
  | Strategy code valid          | Re-compile/validate strategy code                             | Block, show errors   |
  | Market hours appropriate     | If outside market hours, warn (can still deploy for next day) | Warn                 |

- **FR-PT-053**: Upon passing pre-flight checks, the system shall **transfer paper trading parameters** to the live configuration:
  - Capital allocation (same amount or user-adjustable)
  - Risk limits (same or user-adjustable, must meet global minimums)
  - Strategy parameters (indicators, thresholds, timeframes)
  - Product type (MIS/CNC/NRML)
  - Instrument selection
  - The live deployment is created as a new entry; paper trading data is preserved for comparison

---

## 8. Performance Comparison

### 8.1 Paper vs Backtest Comparison

- **FR-PT-060**: The system shall support **comparing paper trading results with backtest results** for the same strategy:
  - Comparison requires: a completed backtest run + a paper trading session with the same strategy and instrument
  - Date range alignment: compare the overlapping period (or full period if both cover the same dates)
  - Accessible from: Paper Trading Results page, Strategy Detail page

### 8.2 Side-by-Side Metrics

- **FR-PT-061**: The comparison view shall display a **side-by-side metrics table**:

  | Metric                  | Backtest        | Paper Trading   | Difference |
  |-------------------------|-----------------|-----------------|------------|
  | Total Return            | value           | value           | delta      |
  | Total Return %          | value           | value           | delta      |
  | Win Rate                | value           | value           | delta      |
  | Profit Factor           | value           | value           | delta      |
  | Max Drawdown            | value           | value           | delta      |
  | Max Drawdown %          | value           | value           | delta      |
  | Sharpe Ratio            | value           | value           | delta      |
  | Total Trades            | value           | value           | delta      |
  | Avg Trade Duration      | value           | value           | delta      |
  | Avg Win                 | value           | value           | delta      |
  | Avg Loss                | value           | value           | delta      |
  | Total Fees              | value           | value           | delta      |

  - Difference column: green if paper is better, red if worse, gray if within 5% tolerance

### 8.3 Equity Curve Overlay

- **FR-PT-062**: The comparison view shall display an **overlay chart** with:
  - Backtest equity curve (dashed line, one color)
  - Paper trading equity curve (solid line, different color)
  - Shared x-axis (time) and y-axis (portfolio value)
  - Legend identifying each curve
  - Hover tooltip showing both values at the same timestamp
  - Zoom and pan controls

### 8.4 Divergence Tracking

- **FR-PT-063**: The system shall **track and report divergence** between paper trading and backtest:
  - Per-trade divergence: for trades at similar timestamps, compare fill prices, P&L
  - Cumulative divergence: running difference in portfolio value over time
  - Divergence chart: line chart showing `paper_value - backtest_value` over time
  - Summary statistics:
    - Mean absolute divergence (INR)
    - Mean divergence percentage
    - Max divergence event (largest single trade difference)
    - Correlation coefficient between paper and backtest equity curves
  - Divergence alerts: if cumulative divergence exceeds a configurable threshold (default 10%), highlight in the comparison view

---

## 9. API Endpoints

### 9.1 Paper Trading Lifecycle

- **FR-PT-070**: `POST /api/paper-trading/start`
  - Request body: `{ strategyId, portfolioConfig: { startingCapital, slippageBps, fillLatencyMs } }`
  - Creates paper portfolio, subscribes to instrument data, starts strategy execution
  - Response: `{ portfolioId, status: "running" }`

- **FR-PT-071**: `POST /api/paper-trading/stop`
  - Request body: `{ strategyId }` or `{ portfolioId }`
  - Stops strategy execution, cancels pending paper orders, keeps positions and history
  - Response: `{ status: "stopped", summary: { totalTrades, realizedPnl, ... } }`

### 9.2 Portfolio Management

- **FR-PT-072**: `GET /api/paper-trading/portfolios`
  - Returns list of all paper portfolios with summary data
  - Response: `[{ id, name, strategyId, strategyName, startingCapital, currentValue, status, createdAt }]`

- **FR-PT-073**: `GET /api/paper-trading/portfolios/:id`
  - Returns detailed portfolio data: cash balance, positions, P&L breakdown, equity curve data
  - Response: `{ id, name, cash, positions: [...], totalValue, realizedPnl, unrealizedPnl, stats: {...} }`

- **FR-PT-074**: `POST /api/paper-trading/portfolios/:id/reset`
  - Request body: `{ newStartingCapital? }` (optional, defaults to original starting capital)
  - Resets portfolio to starting state
  - Response: `{ status: "reset", startingCapital, resetAt }`

### 9.3 Data Retrieval

- **FR-PT-075**: `GET /api/paper-trading/positions`
  - Query params: `?portfolioId=` or `?strategyId=` (optional filters)
  - Returns all open paper positions
  - Response: `[{ symbol, exchange, product, quantity, avgPrice, ltp, pnl, pnlPct }]`

- **FR-PT-076**: `GET /api/paper-trading/orders`
  - Query params: `?portfolioId=`, `?status=`, `?from=`, `?to=`
  - Returns paper order book
  - Response: `[{ orderId, time, symbol, side, type, product, qty, filledQty, price, triggerPrice, status }]`

- **FR-PT-077**: `GET /api/paper-trading/trades`
  - Query params: `?portfolioId=`, `?strategyId=`, `?from=`, `?to=`, `?limit=`, `?offset=`
  - Returns paper trade history with pagination
  - Response: `{ trades: [...], total, page, pageSize }`

### 9.4 Comparison

- **FR-PT-078**: `GET /api/paper-trading/compare/:portfolioId/:backtestId`
  - Returns side-by-side metrics comparison and divergence analysis
  - Response: `{ metrics: { backtest: {...}, paper: {...}, difference: {...} }, divergence: {...} }`

---

## 10. Database Schema

### 10.1 Tables

- **FR-PT-080**: `paper_portfolios` table:
  ```sql
  CREATE TABLE paper_portfolios (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id),
    strategy_id     UUID NOT NULL REFERENCES strategies(id),
    name            VARCHAR(255) NOT NULL,
    starting_capital DECIMAL(15,2) NOT NULL DEFAULT 100000.00,
    current_cash    DECIMAL(15,2) NOT NULL,
    slippage_bps    INTEGER NOT NULL DEFAULT 5,
    fill_latency_ms INTEGER NOT NULL DEFAULT 0,
    status          VARCHAR(20) NOT NULL DEFAULT 'active',  -- active, stopped, reset
    reset_count     INTEGER NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ```

- **FR-PT-081**: `paper_orders` table:
  ```sql
  CREATE TABLE paper_orders (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    portfolio_id    UUID NOT NULL REFERENCES paper_portfolios(id),
    strategy_id     UUID NOT NULL REFERENCES strategies(id),
    order_id        VARCHAR(50) NOT NULL UNIQUE,  -- PAPER-{uuid}
    parent_order_id VARCHAR(50),                  -- for BO/CO child orders
    instrument_token INTEGER NOT NULL,
    trading_symbol  VARCHAR(50) NOT NULL,
    exchange        VARCHAR(10) NOT NULL,
    side            VARCHAR(4) NOT NULL,          -- BUY, SELL
    order_type      VARCHAR(10) NOT NULL,         -- MKT, LMT, SL-LMT, SL-MKT
    product         VARCHAR(10) NOT NULL,         -- MIS, CNC, NRML, BO, CO
    quantity        INTEGER NOT NULL,
    filled_quantity INTEGER NOT NULL DEFAULT 0,
    price           DECIMAL(15,2),
    trigger_price   DECIMAL(15,2),
    fill_price      DECIMAL(15,2),
    stop_loss       DECIMAL(15,2),
    target          DECIMAL(15,2),
    trailing_sl     DECIMAL(15,2),
    status          VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    rejection_reason VARCHAR(255),
    placed_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    filled_at       TIMESTAMPTZ,
    cancelled_at    TIMESTAMPTZ
  );
  ```

- **FR-PT-082**: `paper_trades` table:
  ```sql
  CREATE TABLE paper_trades (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    portfolio_id    UUID NOT NULL REFERENCES paper_portfolios(id),
    strategy_id     UUID NOT NULL REFERENCES strategies(id),
    order_id        VARCHAR(50) NOT NULL REFERENCES paper_orders(order_id),
    instrument_token INTEGER NOT NULL,
    trading_symbol  VARCHAR(50) NOT NULL,
    exchange        VARCHAR(10) NOT NULL,
    side            VARCHAR(4) NOT NULL,
    quantity        INTEGER NOT NULL,
    fill_price      DECIMAL(15,2) NOT NULL,
    fees_brokerage  DECIMAL(10,2) NOT NULL DEFAULT 0,
    fees_stt        DECIMAL(10,2) NOT NULL DEFAULT 0,
    fees_txn_charge DECIMAL(10,2) NOT NULL DEFAULT 0,
    fees_gst        DECIMAL(10,2) NOT NULL DEFAULT 0,
    fees_sebi       DECIMAL(10,2) NOT NULL DEFAULT 0,
    fees_stamp_duty DECIMAL(10,2) NOT NULL DEFAULT 0,
    fees_total      DECIMAL(10,2) NOT NULL DEFAULT 0,
    net_amount      DECIMAL(15,2) NOT NULL,
    realized_pnl    DECIMAL(15,2),
    traded_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ```

- **FR-PT-083**: `paper_equity_snapshots` table:
  ```sql
  CREATE TABLE paper_equity_snapshots (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    portfolio_id    UUID NOT NULL REFERENCES paper_portfolios(id),
    portfolio_value DECIMAL(15,2) NOT NULL,
    cash_value      DECIMAL(15,2) NOT NULL,
    positions_value DECIMAL(15,2) NOT NULL,
    snapshot_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX idx_equity_snapshots_portfolio_time
    ON paper_equity_snapshots(portfolio_id, snapshot_at);
  ```

---

## 11. Non-Functional Requirements

- **FR-PT-090**: Paper order simulation latency shall be < 10ms (excluding configured fill delay) from tick receipt to fill evaluation.
- **FR-PT-091**: The system shall support at least 10 concurrent paper trading strategies without degradation.
- **FR-PT-092**: Paper trading data retention: all trade history kept indefinitely; equity snapshots kept for 1 year (configurable).
- **FR-PT-093**: Paper trading engine shall gracefully handle WebSocket disconnections: pause order evaluation, resume on reconnect, no false fills during disconnection.
- **FR-PT-094**: All paper trading operations shall be logged with sufficient detail for debugging (order lifecycle, fill calculations, fee breakdowns).
