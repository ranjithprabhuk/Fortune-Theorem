# Backtesting Engine Requirements

> **Module:** 03-BACKTESTING | **File:** 01-backtesting-engine.md
> **Last Updated:** 2026-02-14

---

## 1. Purpose

The backtesting engine runs strategies against historical candle data stored in TimescaleDB to evaluate their performance before risking real capital. It provides a complete simulation environment that replicates Indian market conditions, including the full fee structure (STT, brokerage, GST, stamp duty, exchange transaction charges, and SEBI turnover fees). The engine supports event-driven simulation, multiple order types, parameter optimization, and walk-forward analysis.

---

## 2. Backtest Configuration

### 2.1 Strategy Selection

**FR-BT-001:** Select strategy to backtest.
- Only strategies in a **"ready"** state (valid, compiled, error-free code) shall be selectable.
- The dropdown shall display strategy name, version, and last-modified date.
- If the selected strategy has unsaved changes, prompt the user to save before proceeding.
- Strategies in "draft" or "error" state shall appear greyed out with a tooltip explaining why they cannot be backtested.

### 2.2 Date Range

**FR-BT-002:** Date range selector with "from" date and "to" date.
- Calendar picker UI for both fields.
- The system shall validate that historical candle data exists for the selected instrument(s) within the chosen date range.
- If data gaps exist, display a warning with the specific missing date ranges before the user starts the backtest.
- Minimum date range: 1 trading day.
- Maximum date range: no hard limit, but display a processing-time warning for ranges exceeding 5 years.
- Quick-select presets: Last 1 Month, Last 3 Months, Last 6 Months, Last 1 Year, Last 2 Years, Last 5 Years, YTD, Custom.

### 2.3 Initial Capital

**FR-BT-003:** Initial capital input field.
- Default value: Rs.1,00,000 (Indian number formatting with commas).
- Editable by the user; minimum Rs.10,000, maximum Rs.100,00,00,000 (100 crore).
- Validation: must be a positive number, no decimals below paisa (2 decimal places max).
- Display formatted with Indian comma notation (e.g., Rs.10,00,000 for ten lakh).

### 2.4 Candle Interval

**FR-BT-004:** Candle interval selector.
- Options: **1m** (default), **5m**, **15m**, **1h**, **1d**.
- All higher intervals (5m, 15m, 1h, 1d) shall be aggregated from stored 1-minute data using TimescaleDB continuous aggregates.
- The system shall verify that continuous aggregates are available and up-to-date for the selected interval before starting.
- Tooltip explaining that 1m provides highest fidelity but slower processing, while 1d is fastest but lowest fidelity.

### 2.5 Slippage Model

**FR-BT-005:** Slippage model configuration.
- **Fixed (basis points):** A fixed number of basis points added to buy price / subtracted from sell price. Input field with default of 5 bps (0.05%).
- **Percentage:** A percentage of the execution price applied as slippage. Input field with default of 0.05%.
- **None:** Zero slippage for ideal simulation. Useful for benchmarking against other slippage models.
- Default selection: Fixed at 5 bps.
- Slippage is applied at the point of order fill, modifying the simulated execution price.
- For buy orders, slippage increases the fill price; for sell orders, slippage decreases the fill price.

### 2.6 Commission Model (Indian Market Charges)

**FR-BT-006:** Commission and fee model reflecting Indian market structure.
- All charges shall be itemized and configurable (with sensible defaults):

| Charge Type | Default Value | Notes |
|---|---|---|
| **Brokerage** | Flat Rs.20 per executed order | Or percentage mode (e.g., 0.03%). User-selectable. Max Rs.20 cap for discount brokers. |
| **STT (Securities Transaction Tax)** | Delivery: 0.1% on buy + sell turnover | Intraday: 0.025% on sell-side turnover only. F&O: 0.0125% on sell-side premium turnover (options), 0.0125% on sell-side turnover (futures). |
| **Exchange Transaction Charges** | NSE: 0.00325% on turnover | Applied on both buy and sell sides. |
| **SEBI Turnover Fee** | 0.0001% on turnover | Applied on both buy and sell sides. |
| **Stamp Duty** | 0.003% on buy-side turnover | Varies by state; default 0.003% (Maharashtra). User-editable for state-specific rates. |
| **GST** | 18% on (brokerage + exchange transaction charges + SEBI fees) | Calculated on the sum of brokerage, exchange charges, and SEBI fees. |
| **DP Charges** | Rs.15.93 per ISIN per delivery sell transaction | Only applicable for CNC (delivery) product type sell orders. Charged once per ISIN per sell transaction day. |

- "Use Zerodha defaults" quick button to set all charges to Zerodha's current fee structure.
- "Use flat fee" quick button for simplified flat-fee-per-trade model.
- Show estimated total fees as a percentage of turnover as the user adjusts settings.

### 2.7 Product Type

**FR-BT-007:** Product type selector.
- **CNC (Cash and Carry / Delivery):** No auto-squareoff. Full capital required. STT at delivery rates. DP charges on sell.
- **MIS (Margin Intraday Square-off):** Auto-squareoff at **3:15 PM IST** in simulation. STT at intraday rates. Margin benefit (configurable leverage multiplier, default 5x for equity).
- **NRML (Normal / F&O Overnight):** For futures and options. Positions can be held overnight. Margin requirement based on approximate SPAN margin (see FR-BT-018).
- For MIS backtests: if a position is open at 3:15 PM on any trading day, the engine shall automatically generate a squareoff order at the 3:15 PM candle's close price (or nearest available price) with slippage applied.

### 2.8 Configuration Presets

**FR-BT-008:** Save and load configuration presets.
- Save current configuration (all fields from FR-BT-001 through FR-BT-007) as a named preset.
- List saved presets in a dropdown for quick selection.
- Edit and delete existing presets.
- Presets are stored per-user in the database.
- Include a "Default" preset that cannot be deleted but can be customized.

---

## 3. Execution Engine

### 3.1 Event-Driven Simulation

**FR-BT-010:** Event-driven architecture iterating through candles chronologically.
- Load all candles for the selected instrument(s) and date range from TimescaleDB.
- Process candles in strict chronological order (ascending timestamp).
- For each candle, update market state (current price, OHLCV) before calling strategy functions.
- Maintain a simulation clock that tracks the current candle's timestamp as the "current time" for the strategy.

**FR-BT-011:** Strategy callback — `onCandle(candle)`.
- For each candle, invoke the strategy's `onCandle(candle)` function.
- The `candle` object shall contain: `timestamp`, `open`, `high`, `low`, `close`, `volume`, `interval`.
- The strategy may place orders, cancel orders, or query position/portfolio state within this callback.
- If the strategy throws an error, catch it, log the error with the candle timestamp, and proceed to FR-BT-error handling (see Section 10).

**FR-BT-012:** Tick simulation from OHLC data.
- If a strategy uses `onTick(tick)` callbacks, simulate tick data from each candle's OHLC values.
- Tick generation order: **Open -> High -> Low -> Close** (for bullish candles where close >= open) or **Open -> Low -> High -> Close** (for bearish candles where close < open).
- Each simulated tick shall have a price and a derived timestamp (evenly spaced within the candle's interval).
- This is an approximation; display a note in results that tick simulation from OHLC is not a perfect representation of actual tick flow.

### 3.2 Order Execution Simulation

**FR-BT-013:** Order type handling.

| Order Type | Fill Logic |
|---|---|
| **Market Order** | Filled at the **next candle's open price** plus slippage. Not filled on the current candle to avoid look-ahead bias. |
| **Limit Order (Buy)** | Filled if any subsequent candle's **low <= limit price**. Fill price = limit price (no slippage on limit fills, as the trader gets the requested price or better). |
| **Limit Order (Sell)** | Filled if any subsequent candle's **high >= limit price**. Fill price = limit price. |
| **Stop-Loss Market (Buy SL-M)** | Triggered when candle's **high >= trigger price**. Once triggered, fill at **trigger price + slippage**. |
| **Stop-Loss Market (Sell SL-M)** | Triggered when candle's **low <= trigger price**. Once triggered, fill at **trigger price - slippage** (i.e., slippage works against the trader). |
| **Stop-Loss Limit (Buy SL)** | Triggered when candle's **high >= trigger price**. Once triggered, becomes a limit buy at the specified limit price. Fills if candle's low <= limit price. |
| **Stop-Loss Limit (Sell SL)** | Triggered when candle's **low <= trigger price**. Once triggered, becomes a limit sell at the specified limit price. Fills if candle's high >= limit price. |

- Pending orders (limit, stop-loss) shall remain active until filled, cancelled by the strategy, or the backtest ends.
- At backtest end, all pending orders are automatically cancelled.
- GTC (Good Till Cancelled) and Day order validity: Day orders are cancelled at 3:30 PM of the same trading day; GTC orders persist across days.

### 3.3 Position and Cash Tracking

**FR-BT-014:** Virtual position tracking.
- Maintain a position object for each instrument: `{ symbol, side (long/short/flat), quantity, averageEntryPrice, unrealizedPnL, realizedPnL }`.
- Update unrealized P&L on every candle based on the candle's close price.
- When a position is fully closed (quantity reaches 0), move unrealized P&L to realized P&L and record the completed trade.
- Support position averaging: additional buys while already long increase quantity and adjust average entry price.
- Support position reversal: selling more than current long position flips to a short position (for F&O; equities cannot go short in CNC mode).

**FR-BT-015:** Cash and capital tracking.
- Start with the configured initial capital.
- On buy order fill: deduct `(fill_price * quantity) + total_fees` from available cash.
- On sell order fill: credit `(fill_price * quantity) - total_fees` to available cash.
- Maintain running totals: `availableCash`, `investedValue`, `totalPortfolioValue` (cash + market value of open positions).
- Track margin used separately for MIS and NRML product types.

**FR-BT-016:** No partial fills.
- All orders are either fully filled or not filled at all (simplification for backtesting).
- If the order quantity exceeds available capital (for buys) or available position (for sells), the order is rejected entirely rather than partially filled.

**FR-BT-017:** Insufficient capital rejection.
- Before filling a buy order, verify that `availableCash >= (fill_price * quantity) + estimated_fees`.
- If insufficient, reject the order and log a warning: "Order rejected: insufficient capital. Required: Rs.X, Available: Rs.Y."
- The strategy's `onOrderRejected(order, reason)` callback shall be invoked if defined.

### 3.4 F&O Specific Rules

**FR-BT-018:** Futures and Options simulation rules.
- **Lot size enforcement:** All F&O order quantities must be a multiple of the instrument's lot size. Reject orders with invalid quantities and log a warning.
- **Margin requirement estimation:** Use an approximate margin model (e.g., 10-15% of contract value for futures, full premium for option buys, approximate SPAN for option sells). Do not require exact SPAN margin calculation; display a note that margin estimates are approximate.
- **Expiry handling:** If a position is open on the instrument's expiry day, auto-squareoff at the expiry day's closing price (3:30 PM candle close). Log this as an "auto-exit (expiry)" trade. Apply settlement fees.
- **Option premium from historical data:** Option prices shall come directly from historical data. Time decay (theta) and Greeks are inherently reflected in the historical prices, so no synthetic pricing model is needed.
- **Strike selection helpers:** If the strategy requests ATM/ITM/OTM strikes, resolve them based on the underlying's price at the current candle's timestamp.

---

## 4. Progress and Performance

### 4.1 Progress Tracking

**FR-BT-020:** Progress bar with percentage.
- Display a progress bar showing `(candles_processed / total_candles) * 100`.
- Update the progress bar at a reasonable frequency (every 500 candles or every 1 second, whichever comes first) to avoid UI performance issues.
- Show the raw numbers alongside: "Processing candle 45,230 of 97,500 (46.4%)".

**FR-BT-021:** Estimated time remaining.
- Calculate based on the processing rate (candles per second) observed so far.
- Display as "Estimated time remaining: ~X minutes Y seconds".
- Start displaying after at least 5% of candles are processed (to have a stable rate estimate).
- Update every 5 seconds to avoid jittery estimates.

**FR-BT-022:** Cancel button.
- A prominently displayed "Cancel Backtest" button available while the backtest is running.
- On cancel: stop processing immediately, save partial results (trades completed so far, equity curve up to the cancellation point).
- Mark the backtest status as "cancelled" in the database.
- Display a note on the results: "Backtest was cancelled at [timestamp]. Results reflect partial execution up to [date]."

### 4.2 Performance Targets

**FR-BT-023:** Processing speed target.
- 1 year of 1-minute candle data (~97,500 candles per instrument, ~250 trading days * 390 minutes per day) shall process in **under 30 seconds**.
- For multi-instrument strategies, processing time scales linearly with the number of instruments.
- Optimization strategies: pre-load all candle data into memory, minimize database queries during simulation, use typed arrays for numerical computations where possible.

**FR-BT-024:** Background worker execution.
- All backtests shall run in a background worker process (Node.js worker thread or separate process).
- The main API server thread shall remain responsive during backtest execution.
- Communication between the main thread and worker: progress updates via message passing, results written to database upon completion.

**FR-BT-025:** Concurrent backtest execution.
- Support running multiple backtests simultaneously.
- Maximum **3 parallel** backtest workers at any time.
- Additional backtest requests beyond 3 are queued (FIFO order).
- Display queue position to the user: "Your backtest is #2 in the queue."
- If a backtest is cancelled or completes, the next queued backtest starts automatically.

---

## 5. Output Data

### 5.1 Trade Log

**FR-BT-030:** Complete trade log.
- Every round-trip trade (entry + exit) shall be recorded with the following fields:

| Field | Description |
|---|---|
| `trade_id` | Unique identifier for the trade |
| `backtest_id` | Reference to the parent backtest |
| `symbol` | Instrument symbol |
| `side` | LONG or SHORT |
| `entry_time` | Timestamp of entry fill |
| `exit_time` | Timestamp of exit fill |
| `entry_price` | Actual fill price at entry (including slippage) |
| `exit_price` | Actual fill price at exit (including slippage) |
| `quantity` | Number of shares/lots traded |
| `gross_pnl` | P&L before fees (Rs.) |
| `net_pnl` | P&L after all fees (Rs.) |
| `pnl_percent` | P&L as percentage of entry value |
| `fees_brokerage` | Brokerage charged (Rs.) |
| `fees_stt` | STT charged (Rs.) |
| `fees_exchange` | Exchange transaction charges (Rs.) |
| `fees_sebi` | SEBI turnover fee (Rs.) |
| `fees_stamp` | Stamp duty (Rs.) |
| `fees_gst` | GST charged (Rs.) |
| `fees_dp` | DP charges if applicable (Rs.) |
| `fees_total` | Sum of all fees (Rs.) |
| `entry_order_type` | Market, Limit, SL, SL-M |
| `exit_order_type` | Market, Limit, SL, SL-M, Auto-squareoff |
| `exit_reason` | Strategy signal, stop-loss, target, auto-squareoff (MIS/Expiry), backtest end |
| `holding_duration` | Time held (formatted as Xd Xh Xm) |
| `mode` | "backtest" (to distinguish from paper/live trades in shared tables) |

### 5.2 Equity Curve

**FR-BT-031:** Equity curve data series.
- Record `totalPortfolioValue` (cash + market value of positions) at regular intervals.
- For backtests with fewer than 5,000 candles: record at every candle.
- For backtests with 5,000-50,000 candles: sample every 10th candle.
- For backtests with 50,000+ candles: sample every 50th candle.
- Always record the value at trade entry/exit points regardless of sampling interval.
- Always record the first and last data points.
- Store as an array of `{ timestamp, portfolioValue, cash, investedValue }`.

### 5.3 Drawdown Series

**FR-BT-032:** Running drawdown calculation.
- At each equity curve data point, calculate drawdown from the running peak.
- `drawdown = (peak_value - current_value) / peak_value * 100`.
- Store as an array of `{ timestamp, drawdownPercent, drawdownAmount, peakValue }`.
- Track the high-water mark (running peak) that resets only when equity reaches a new all-time high.

### 5.4 Database Storage

**FR-BT-033:** Persistent storage schema.
- **backtests table:** Store backtest summary including configuration, status (queued, running, completed, cancelled, error), start/end times, and computed summary metrics (total return, Sharpe, max drawdown, etc.).
- **backtest_trades table:** Store individual trades with all fields from FR-BT-030, with `mode='backtest'` to share the trades table with paper/live trading.
- **backtest_equity_curve table:** Store equity curve data points (or as JSONB within the backtests table if data volume is small).
- Index on `backtest_id` for fast lookups. Index on `strategy_id` to find all backtests for a given strategy.
- Cascade delete: deleting a backtest removes all associated trades and equity curve data.

---

## 6. Performance Metrics

All metrics shall be calculated upon backtest completion and stored in the backtests table. The frontend displays these in the results visualization (see `02-backtest-results-visualization.md`).

### 6.1 Return Metrics

**FR-BT-040:** Total Return.
- Absolute return in Rs.: `final_portfolio_value - initial_capital`.
- Percentage return: `((final_portfolio_value - initial_capital) / initial_capital) * 100`.
- Net of all fees.

**FR-BT-041:** CAGR (Compound Annual Growth Rate).
- `CAGR = ((final_value / initial_value) ^ (365 / total_days)) - 1`.
- `total_days` = calendar days between first and last candle in the backtest.
- If backtest is less than 1 year, still annualize but display a warning: "CAGR annualized from less than 1 year of data."

### 6.2 Risk-Adjusted Metrics

**FR-BT-042:** Sharpe Ratio.
- `Sharpe = (annualized_return - risk_free_rate) / annualized_std_deviation`.
- Risk-free rate: **6.0%** (approximate Indian government T-bill rate; user-configurable in settings).
- Calculate daily returns from the equity curve, compute standard deviation, and annualize by multiplying by `sqrt(252)` (trading days).
- Display interpretation: < 1.0 = suboptimal, 1.0-2.0 = good, 2.0-3.0 = very good, > 3.0 = excellent (but verify, may indicate overfitting).

**FR-BT-043:** Sortino Ratio.
- `Sortino = (annualized_return - risk_free_rate) / annualized_downside_deviation`.
- Downside deviation: standard deviation of only negative daily returns (returns below the risk-free rate / 252).
- More appropriate than Sharpe when the return distribution is asymmetric.

**FR-BT-055:** Calmar Ratio.
- `Calmar = CAGR / |Max Drawdown %|`.
- Only meaningful if the backtest period is at least 1 year; display "N/A" otherwise.

### 6.3 Drawdown Metrics

**FR-BT-044:** Maximum Drawdown.
- Largest peak-to-trough decline in portfolio value.
- Report as both absolute Rs. amount and percentage.
- Record the peak date, trough date, and recovery date (if recovered within the backtest period).

**FR-BT-045:** Maximum Drawdown Duration.
- Longest calendar duration from a peak to the subsequent recovery to a new peak.
- If the portfolio never recovered from a drawdown by the backtest end, report the duration as ongoing and note it.
- Display in human-readable format: "X months Y days" or "X days".

### 6.4 Trade Metrics

**FR-BT-046:** Win Rate.
- `Win Rate = (number_of_profitable_trades / total_trades) * 100`.
- A trade with net P&L of exactly Rs.0 is counted as neither win nor loss (breakeven).
- Display as percentage with one decimal place.

**FR-BT-047:** Profit Factor.
- `Profit Factor = gross_profit / |gross_loss|`.
- `gross_profit` = sum of net P&L for all winning trades.
- `gross_loss` = sum of net P&L for all losing trades (absolute value).
- If no losing trades, display "Infinity" (or "N/A" with note).
- Interpretation: > 1.0 means profitable overall. > 2.0 is considered good.

**FR-BT-048:** Average Win.
- `Average Win = gross_profit / number_of_winning_trades`.
- Display as Rs. amount with 2 decimal places.

**FR-BT-049:** Average Loss.
- `Average Loss = |gross_loss| / number_of_losing_trades`.
- Display as Rs. amount with 2 decimal places (positive number representing the average loss size).

**FR-BT-050:** Average Win/Loss Ratio.
- `Avg Win/Loss = Average Win / Average Loss`.
- Also known as the "payoff ratio" or "reward-to-risk ratio."
- If no losing trades, display "N/A."

**FR-BT-051:** Expectancy.
- `Expectancy = (win_rate * average_win) - (loss_rate * average_loss)`.
- Where `win_rate` and `loss_rate` are expressed as decimals (0 to 1).
- Represents the expected Rs. profit per trade.
- Positive expectancy is a necessary condition for a profitable strategy.

**FR-BT-052:** Total Trades.
- Count of completed round-trip trades (entry + exit).
- Also display: total buy orders, total sell orders, total orders (including cancelled).

**FR-BT-053:** Average Holding Period.
- Average time between entry fill and exit fill across all trades.
- Display in appropriate units: minutes (for scalping), hours (for intraday), days (for swing/positional).

**FR-BT-054:** Consecutive Wins and Losses.
- **Max Consecutive Wins:** longest streak of winning trades in sequence.
- **Max Consecutive Losses:** longest streak of losing trades in sequence.
- Also calculate: average consecutive wins and average consecutive losses.

### 6.5 Fee Metrics

**FR-BT-056:** Total Fees.
- Sum of all fees paid across all trades.
- Breakdown by category: brokerage, STT, exchange charges, SEBI fees, stamp duty, GST, DP charges.
- Display as absolute amount (Rs.) and as percentage of total turnover.
- Display fees as percentage of gross profit to show fee impact.

### 6.6 Composite Metrics

**FR-BT-057:** Return on Maximum Drawdown.
- `RoMDD = Total Return % / |Max Drawdown %|`.
- Measures how much return is generated per unit of maximum risk experienced.
- Higher is better; > 2.0 is generally considered acceptable.

---

## 7. Parameter Optimization

### 7.1 Grid Search

**FR-BT-060:** Grid search parameter optimization.
- The user defines parameter ranges and step sizes for strategy-exposed parameters.
- Example configuration:
  ```
  fastPeriod: { min: 5, max: 50, step: 5 }        // 10 values
  slowPeriod: { min: 10, max: 100, step: 10 }      // 10 values
  stopLossPercent: { min: 0.5, max: 3.0, step: 0.5 } // 6 values
  ```
- The engine runs a full backtest for **every combination** of parameter values (Cartesian product).
- In the example above: 10 * 10 * 6 = 600 backtests.
- Display total number of combinations before starting so the user can adjust ranges if too many.
- Warn if total combinations exceed 1,000 (may take significant time).

**FR-BT-061:** Optimization results table.
- Tabular display of every parameter combination tested.
- Columns: all parameter values, plus key metrics (Total Return %, CAGR, Sharpe Ratio, Max Drawdown %, Win Rate, Profit Factor, Total Trades).
- Sortable by any column (default: sort by Sharpe Ratio descending).
- Filterable: e.g., show only combinations with Sharpe > 1.0.
- Pagination for large result sets.

**FR-BT-062:** Heatmap visualization.
- 2D heatmap for any two selected parameters.
- X-axis: parameter A values. Y-axis: parameter B values.
- Cell color: intensity mapped to a selected metric (Sharpe Ratio by default; user can switch to Return, Drawdown, etc.).
- Color scale: green (good) to red (bad), with a legend.
- If more than 2 parameters, the user selects which 2 to visualize; remaining parameters are fixed at their best values (or user-specified values).

**FR-BT-063:** Best parameters highlighting.
- Automatically identify the parameter combination with the highest Sharpe Ratio (primary) and highest Total Return (secondary).
- Highlight these rows in the results table.
- Display a "Best Parameters" summary card at the top of the optimization results.
- Allow the user to select a different "best" criterion (e.g., best Calmar, best Profit Factor).

**FR-BT-064:** Overfitting warning.
- If the best parameter values are at the **edge** of the defined range for any parameter (i.e., equal to min or max), display a warning: "Best value for [parameter] is at the boundary of the search range. Consider expanding the range to find a true optimum."
- If the best result has a Sharpe Ratio > 4.0, display a caution: "Unusually high Sharpe Ratio may indicate overfitting to historical data. Validate with walk-forward analysis."
- If there are very few trades (< 30) in the best combination, warn: "Low trade count reduces statistical significance of results."

### 7.2 Walk-Forward Optimization

**FR-BT-065:** Walk-forward analysis.
- Divide the total date range into:
  - **In-sample (training) period:** default **70%** of the date range (from the start).
  - **Out-of-sample (testing) period:** default **30%** of the date range (at the end).
  - The split ratio is user-configurable (slider: 50/50 to 90/10).
- Process:
  1. Run grid search optimization on the in-sample period.
  2. Select the best parameters from in-sample results.
  3. Run a single backtest on the out-of-sample period using those best parameters.
  4. Compare in-sample vs. out-of-sample metrics.
- Display side-by-side comparison: in-sample metrics vs. out-of-sample metrics.
- **Walk-forward efficiency:** `out_of_sample_return / in_sample_return`. Values close to 1.0 suggest the strategy is robust; values much less than 1.0 suggest overfitting.
- Support **rolling walk-forward:** multiple train/test windows that slide forward through the data. For example, 5 windows of 70/30 each, advancing by the test period length.

---

## 8. Benchmark Comparison

**FR-BT-070:** Benchmark strategies.
- Automatically calculate two benchmark performances for comparison:
  1. **Buy-and-hold the same instrument:** Buy at the first candle's open price with the full initial capital, sell at the last candle's close price. Calculate return, drawdown, and Sharpe.
  2. **NIFTY 50 index buy-and-hold:** Same as above but using NIFTY 50 index data. Requires NIFTY 50 historical data in the database.
- Both benchmarks use the same date range and initial capital as the strategy backtest.
- Both benchmarks include the same fee structure (for buy-and-hold, only entry and exit fees apply).

**FR-BT-071:** Benchmark overlay.
- Equity curves for both benchmarks shall be computed and stored alongside the strategy's equity curve.
- The frontend can overlay them on the same chart (see `02-backtest-results-visualization.md` FR-BRV-013).
- Normalize all curves to the same starting value (initial capital) for fair visual comparison.

**FR-BT-072:** Alpha and Beta calculation.
- **Alpha:** Excess return of the strategy over the benchmark (NIFTY 50 buy-and-hold).
  - `Alpha = strategy_return - (risk_free_rate + beta * (benchmark_return - risk_free_rate))`.
  - Annualized.
- **Beta:** Correlation of strategy returns to benchmark returns.
  - Calculate using linear regression of strategy daily returns vs. benchmark daily returns.
  - `Beta = Covariance(strategy, benchmark) / Variance(benchmark)`.
  - Beta = 1.0 means the strategy moves with the market; < 1.0 means less volatile than market; > 1.0 means more volatile.
- Display both alpha and beta in the summary metrics.

---

## 9. API Endpoints

### 9.1 Backtest CRUD and Execution

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/backtests` | Create and start a new backtest. Request body includes strategy_id, date range, capital, interval, slippage, commission, product type. Returns backtest_id and status "queued" or "running". |
| `GET` | `/api/backtests` | List all backtests for the authenticated user. Supports pagination (`?page=1&limit=20`), filtering (`?strategy_id=X&status=completed`), and sorting (`?sort=created_at&order=desc`). |
| `GET` | `/api/backtests/:id` | Get full backtest details including configuration, status, and computed metrics (if completed). |
| `GET` | `/api/backtests/:id/trades` | Get the trade log for a backtest. Supports pagination (`?page=1&limit=50`), sorting (`?sort=entry_time&order=asc`), and filtering (`?min_pnl=-1000&max_pnl=5000`). |
| `POST` | `/api/backtests/:id/cancel` | Cancel a running or queued backtest. Returns 200 if successfully cancelled, 409 if already completed/cancelled. |
| `DELETE` | `/api/backtests/:id` | Delete a backtest and all associated data (trades, equity curve). Returns 404 if not found, 409 if currently running (must cancel first). |
| `POST` | `/api/backtests/optimize` | Start a parameter optimization run. Request body includes strategy_id, date range, parameter ranges, and optimization settings. Returns an optimization_run_id. |

### 9.2 WebSocket Events

| Event | Direction | Payload |
|---|---|---|
| `backtest:progress` | Server -> Client | `{ backtest_id, progress_percent, candles_processed, total_candles, estimated_seconds_remaining }` |
| `backtest:completed` | Server -> Client | `{ backtest_id, status: "completed", summary_metrics }` |
| `backtest:error` | Server -> Client | `{ backtest_id, status: "error", error_message, candle_timestamp }` |
| `backtest:cancelled` | Server -> Client | `{ backtest_id, status: "cancelled" }` |
| `optimization:progress` | Server -> Client | `{ optimization_id, combinations_completed, total_combinations, current_params }` |
| `optimization:completed` | Server -> Client | `{ optimization_id, best_params, best_metrics }` |

---

## 10. Edge Cases and Error Handling

### 10.1 Missing Candle Data

- If candle data is missing for certain timestamps within the selected date range (e.g., data feed outage, instrument not yet listed):
  - Skip the missing candles and continue processing the next available candle.
  - Log each gap with start and end timestamps.
  - In the backtest results, display a warning: "Data gaps detected: [list of gap periods]. Results may be affected."
  - Pending limit/stop-loss orders that would have triggered during the gap are evaluated against the first candle after the gap.

### 10.2 Strategy Runtime Error

- If the strategy code throws an unhandled exception during `onCandle()` or `onTick()`:
  - Catch the error.
  - Log the error with full details: error message, stack trace, candle timestamp, strategy state at the time of error.
  - **Stop the backtest immediately** (do not continue processing).
  - Save all results computed up to the error point.
  - Mark backtest status as **"error"** with the error message.
  - Display to the user: "Backtest stopped due to strategy error at [timestamp]: [error message]. Partial results are available."

### 10.3 Zero Trades

- If the backtest completes without any trades being generated:
  - Display a prominent message: "No trades were generated during this backtest."
  - Suggest possible causes: "Check your strategy's entry conditions, ensure the instrument data is available, and verify the strategy logic is correct."
  - Still show the equity curve (flat line at initial capital) and benchmark comparison.
  - Metrics that require trades (Win Rate, Profit Factor, etc.) should display "N/A."

### 10.4 Large Date Ranges

- For date ranges exceeding 5 years:
  - Display a warning before starting: "This backtest covers a large date range and may take several minutes to process."
  - Show estimated processing time based on data volume.
  - Ensure the progress bar and cancel button are prominently displayed.
  - Consider recommending a larger candle interval (e.g., 15m or 1h instead of 1m) for initial exploration.

### 10.5 F&O Expiry Handling

- When the backtest date range includes F&O expiry dates:
  - If the strategy holds a position in an expiring instrument, auto-squareoff at the expiry day's closing price.
  - Log the auto-exit with reason "expiry."
  - If the strategy is designed to roll over to the next expiry, the strategy code handles this via its logic (place exit order on current month, entry order on next month).
  - The engine does not automatically roll over; it only auto-exits positions on expiry.

### 10.6 Instrument Not Found

- If the strategy references an instrument (symbol) that does not exist in the database:
  - Reject the backtest at configuration time (before starting).
  - Display: "Instrument [symbol] not found in historical data. Please ensure data is available."

### 10.7 Concurrent Modification

- If a strategy is modified while a backtest using it is running:
  - The running backtest continues with the strategy code that was loaded at the start (snapshot at start time).
  - A warning is logged but the backtest is not interrupted.
  - The backtest results record the strategy version/hash used.
