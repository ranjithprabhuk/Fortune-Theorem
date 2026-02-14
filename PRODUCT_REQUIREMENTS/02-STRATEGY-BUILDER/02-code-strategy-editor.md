# Code Strategy Editor Requirements

> **Module:** Strategy Builder
> **Page:** Code Strategy Editor (TypeScript/JavaScript)
> **Last Updated:** 2026-02-14
> **Status:** Draft
> **Priority:** P0 (Core Feature)

---

## 1. Overview

The Code Strategy Editor provides a full-featured code editor for writing trading strategies in TypeScript/JavaScript with complete programmatic control. It targets advanced users who need fine-grained logic beyond what the Visual Builder offers. The editor integrates Monaco Editor (the same engine powering VS Code), provides autocomplete for the Strategy SDK, and supports configurable parameters, templates, and sandboxed execution. Strategies written in code and strategies generated from the Visual Builder share the same SDK and execution environment.

---

## 2. Page Layout

```
+------------------------------------------------------------------+
| Header: Strategy Name (editable) | Instrument Selector | Save    |
+------------------------------------------------------------------+
| File     |                                    | Config / Params  |
| Explorer |       Monaco Code Editor           | Panel            |
| (left)   |       (main area, ~65%)            | (right, ~20%)    |
|          |                                    |                  |
| main.ts  |  import { Strategy } from 'sdk';  | Fast Period: 10  |
| utils.ts |                                    | Slow Period: 20  |
|          |  export default class MyStrategy   | Quantity: 1      |
|          |    extends Strategy {              |                  |
|          |    onCandle(candle: Candle) {      |                  |
|          |      // ...                        |                  |
|          |    }                               |                  |
|          |  }                                 |                  |
+------------------------------------------------------------------+
| Console Output / Strategy Logs (bottom panel, collapsible)       |
+------------------------------------------------------------------+
| Validation Bar | Backtest | Paper Trade | Go Live                |
+------------------------------------------------------------------+
```

---

## 3. Functional Requirements

### 3.1 Editor

The code editor is the central component of this page, providing a professional-grade coding experience.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-CSE-001** | **Monaco Editor Integration** | Integrate Microsoft Monaco Editor as the code editing component. Monaco provides syntax highlighting, code folding, bracket matching, auto-indent, multi-cursor support, and intellisense. Load Monaco asynchronously (lazy-load) to avoid blocking initial page render. The editor must fill the available main area (responsive width and height). Minimum editor size: 500px wide, 400px tall. |
| **FR-CSE-002** | **TypeScript Syntax Highlighting and Error Checking** | Configure Monaco with full TypeScript language support. TypeScript errors (type mismatches, missing properties, undefined variables) are shown as red squiggly underlines in the editor with error messages on hover. Warnings shown as yellow underlines. The TypeScript compiler runs in-browser (using the Monaco TypeScript worker) with the Strategy SDK type definitions pre-loaded. tsconfig settings: strict mode enabled, target ES2020, module ESNext. |
| **FR-CSE-003** | **Autocomplete for Strategy SDK** | Provide IntelliSense autocomplete for all Strategy SDK functions and types. When the user types `this.` inside a strategy class, show all available SDK methods (getCandles, getLTP, buy, sell, sma, ema, etc.) with their signatures and documentation. Autocomplete triggers on `.` (dot), `(` (open paren for parameter hints), and Ctrl+Space (manual trigger). Type definitions are loaded from a bundled `.d.ts` file that mirrors the Strategy SDK API exactly. |
| **FR-CSE-004** | **Inline Type Hints and Documentation** | On hovering over any SDK function call, display a tooltip showing: (1) Full function signature with parameter types and return type, (2) One-paragraph description of what the function does, (3) Parameter descriptions, (4) Example usage. This documentation is embedded in the `.d.ts` type definitions as JSDoc comments. Example hover on `getCandles`: "getCandles(interval: CandleInterval, count: number): Candle[] — Returns the last `count` completed candles for the specified interval. Example: `const candles = this.getCandles('5m', 20);`" |
| **FR-CSE-005** | **Multiple File Support** | Support multiple files within a single strategy project. The default file is `main.ts` (the strategy entry point). Users can create additional helper files (e.g., `utils.ts`, `indicators.ts`) via the File Explorer sidebar. Files can import from each other using relative imports: `import { myHelper } from './utils';`. Maximum 10 files per strategy. The File Explorer shows a tree of files with create, rename, delete actions. Only `main.ts` must export the strategy class; other files are helpers only. |
| **FR-CSE-006** | **Dark Theme** | The Monaco Editor uses a dark theme that matches the overall application theme. Use the "vs-dark" built-in theme as a base and customize: background color to match the app's surface color, syntax colors for TypeScript keywords, strings, numbers, types, and comments that provide good contrast and readability. If the app supports light/dark mode toggle, the editor theme switches accordingly. Default: dark mode. |
| **FR-CSE-007** | **Font Configuration** | Editor font: JetBrains Mono (primary) or Fira Code (fallback), loaded as web fonts. Font size: 14px default, configurable from 10px to 24px via Ctrl+= / Ctrl+- or editor settings. Enable font ligatures (e.g., `=>` renders as arrow, `!==` as single glyph). Line height: 1.6 for comfortable reading. |
| **FR-CSE-008** | **Standard Editor Features** | Enable all standard code editor features: (1) Line numbers in the gutter, (2) Bracket matching (highlight matching bracket on cursor), (3) Auto-indent on Enter, (4) Auto-close brackets, quotes, and parentheses, (5) Code folding (collapse/expand blocks), (6) Indent guides (vertical lines showing indentation level), (7) Current line highlight, (8) Selection highlight (highlight all occurrences of selected text), (9) Minimap on right side (optional, toggleable), (10) Word wrap toggle. |
| **FR-CSE-009** | **Find and Replace** | Full find and replace functionality: Ctrl+F opens Find bar, Ctrl+H opens Find and Replace bar. Features: (1) Case-sensitive toggle, (2) Whole word toggle, (3) Regular expression toggle, (4) Replace one / Replace all, (5) Match count display, (6) Highlight all matches in the editor. Find in selection is supported. |

### 3.2 Strategy SDK API - Data Access

Functions for reading market data within a strategy.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-CSE-010** | **getCandles()** | `getCandles(interval: CandleInterval, count: number): Candle[]` — Returns the last `count` completed candles for the specified interval. CandleInterval enum: '1m', '3m', '5m', '10m', '15m', '30m', '1h', '1d'. Candle type: `{ open: number, high: number, low: number, close: number, volume: number, timestamp: Date }`. Candles are sorted chronologically (oldest first). Maximum `count`: 500 candles. If fewer candles are available (e.g., shortly after market open), returns all available. Data sourced from the real-time candle aggregator (live mode) or historical data (backtest mode). |
| **FR-CSE-011** | **getCurrentCandle()** | `getCurrentCandle(): Candle` — Returns the current incomplete (in-progress) candle. This candle's `close` is the latest tick price, `high` and `low` reflect the candle-so-far, and `volume` is accumulated volume for the current interval. Useful for intra-candle decision making. Returns null if called before the first tick of the session. |
| **FR-CSE-012** | **getLTP()** | `getLTP(): number` — Returns the Last Traded Price of the bound instrument. In live mode, this is the most recent tick price from the broker WebSocket feed. In backtest mode, this is the close price of the current candle (or interpolated tick if tick-level backtest). Returns 0 if no data is available (should not happen during normal operation). |
| **FR-CSE-013** | **getQuote()** | `getQuote(): Quote` — Returns the full market quote for the bound instrument. Quote type: `{ ltp: number, open: number, high: number, low: number, close: number, volume: number, bid: number, ask: number, bidQty: number, askQty: number, oi: number, timestamp: Date }`. The bid/ask spread is useful for limit order strategies. In backtest mode, bid/ask are approximated (bid = close - tick_size, ask = close + tick_size). |
| **FR-CSE-014** | **getOI()** | `getOI(): number` — Returns the current open interest for the bound instrument. Only meaningful for Futures and Options instruments. For equity instruments, returns 0. In backtest mode, OI data is sourced from historical OI snapshots (if available in historical data) or returns 0 if not available. |
| **FR-CSE-015** | **getOrderBook()** | `getOrderBook(depth: number): OrderBookLevel[]` — Returns the top `depth` levels of the order book (bid/ask). OrderBookLevel: `{ price: number, quantity: number, orders: number }`. Maximum depth: 5 levels (as provided by Indian exchanges). Available only in live mode; returns empty array in backtest mode. Useful for order flow strategies. |

### 3.3 Strategy SDK API - Indicators

Built-in technical indicator functions available in the SDK.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-CSE-020** | **sma()** | `sma(source: number[], period: number): number[]` — Calculates Simple Moving Average. `source` is an array of values (typically candle close prices). `period` is the lookback window. Returns an array of SMA values, same length as source, with the first `period-1` values as NaN (insufficient data). Example: `const closes = candles.map(c => c.close); const sma20 = this.sma(closes, 20);` |
| **FR-CSE-021** | **ema()** | `ema(source: number[], period: number): number[]` — Calculates Exponential Moving Average. Uses the standard EMA formula with smoothing factor 2/(period+1). Returns array with first value as SMA seed, subsequent values as EMA. Same length as source. |
| **FR-CSE-022** | **rsi()** | `rsi(source: number[], period: number): number[]` — Calculates Relative Strength Index using Wilder's smoothing method. Returns values between 0 and 100. First `period` values are NaN. Standard period: 14. Example: `const rsi14 = this.rsi(closes, 14); if (rsi14[rsi14.length - 1] < 30) { /* oversold */ }` |
| **FR-CSE-023** | **macd()** | `macd(source: number[], fast: number, slow: number, signal: number): { macd: number[], signal: number[], histogram: number[] }` — Calculates MACD (Moving Average Convergence Divergence). Returns three arrays: MACD line (fast EMA - slow EMA), Signal line (EMA of MACD), Histogram (MACD - Signal). Standard parameters: fast=12, slow=26, signal=9. |
| **FR-CSE-024** | **bollingerBands()** | `bollingerBands(source: number[], period: number, stddev: number): { upper: number[], middle: number[], lower: number[] }` — Calculates Bollinger Bands. Middle band is SMA(period). Upper band is middle + stddev * standard_deviation. Lower band is middle - stddev * standard_deviation. Standard parameters: period=20, stddev=2. |
| **FR-CSE-025** | **vwap()** | `vwap(): number` — Returns the current session's Volume Weighted Average Price. Calculated from the session start (9:15 AM IST) using cumulative (price * volume) / cumulative volume across all ticks/candles. Resets daily. In backtest mode, calculated from intraday candle data. Returns 0 before the first candle of the session. |
| **FR-CSE-026** | **atr()** | `atr(candles: Candle[], period: number): number[]` — Calculates Average True Range. True Range is max(high-low, abs(high-prev_close), abs(low-prev_close)). ATR is the SMA (or Wilder's smoothing) of True Range over the period. Standard period: 14. Useful for volatility-based stop-losses and position sizing. |
| **FR-CSE-027** | **supertrend()** | `supertrend(candles: Candle[], period: number, multiplier: number): { trend: number[], direction: number[] }` — Calculates SuperTrend indicator. `trend` array contains the SuperTrend values. `direction` array contains 1 (uptrend/bullish) or -1 (downtrend/bearish). Standard parameters: period=10, multiplier=3. Direction change from -1 to 1 is a buy signal; from 1 to -1 is a sell signal. |
| **FR-CSE-028** | **stochastic()** | `stochastic(candles: Candle[], kPeriod: number, dPeriod: number, smooth: number): { k: number[], d: number[] }` — Calculates Stochastic Oscillator. %K is the fast stochastic line, %D is the SMA of %K. Values range 0-100. Standard parameters: kPeriod=14, dPeriod=3, smooth=3. Overbought above 80, oversold below 20. |
| **FR-CSE-029** | **Custom Indicator Registration** | `registerIndicator(name: string, fn: (candles: Candle[]) => number[]): void` — Allows users to define custom indicator functions that can be reused within the strategy. Custom indicators are calculated once per candle and cached. This enables advanced users to implement proprietary indicators not included in the built-in set. |

### 3.4 Strategy SDK API - Order Execution

Functions for placing and managing orders.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-CSE-030** | **buy()** | `buy(qty: number, orderType?: OrderType, price?: number): Promise<OrderResult>` — Places a buy order for the bound instrument. Parameters: `qty` = number of shares/lots, `orderType` = 'MARKET' (default), 'LIMIT', 'SL' (stop-loss), 'SL-M' (stop-loss market), `price` = required for LIMIT and SL orders, ignored for MARKET. Returns a Promise resolving to `OrderResult: { orderId: string, status: 'PLACED' | 'REJECTED', message: string }`. In paper trade mode, the order is simulated with the current LTP as fill price. In live mode, the order is forwarded to the connected broker's API. |
| **FR-CSE-031** | **sell()** | `sell(qty: number, orderType?: OrderType, price?: number): Promise<OrderResult>` — Places a sell order. Same parameters and behavior as `buy()` but for the sell side. For intraday strategies (MIS product type), a sell without a prior buy initiates a short position. For CNC product type, sell is only valid if the user holds the stock. |
| **FR-CSE-032** | **exitPosition()** | `exitPosition(qty?: number): Promise<OrderResult>` — Closes the current open position for the bound instrument. If `qty` is omitted, closes the entire position. If `qty` is specified, closes a partial quantity. Automatically determines the side: if long, places a sell order; if short, places a buy order. Order type: MARKET (for immediate exit). Returns OrderResult. If no position exists, returns `{ orderId: '', status: 'REJECTED', message: 'No open position to exit' }`. |
| **FR-CSE-033** | **setStopLoss()** | `setStopLoss(price: number): void` — Sets or updates the stop-loss price for the current position. If a stop-loss order already exists, it is modified to the new price. If no stop-loss exists, a new SL-M (stop-loss market) order is placed at the specified price. The stop-loss is a real order at the broker (live mode) or tracked internally (paper mode). If the price moves past the stop-loss, the order triggers and the position is exited. Calling with price=0 cancels the stop-loss. |
| **FR-CSE-034** | **setTarget()** | `setTarget(price: number): void` — Sets or updates the target (take-profit) price for the current position. Behavior similar to setStopLoss: places a limit sell order (for long) or limit buy order (for short) at the target price. When the price reaches the target, the order fills and the position closes. Calling with price=0 cancels the target. |
| **FR-CSE-035** | **cancelAllOrders()** | `cancelAllOrders(): Promise<void>` — Cancels all pending (open, not yet filled) orders for the bound instrument placed by this strategy. This includes pending stop-loss, target, and any limit orders that haven't filled. Returns a Promise that resolves when all cancellation requests have been sent to the broker. Useful in `onStop()` for cleanup. |
| **FR-CSE-036** | **modifyOrder()** | `modifyOrder(orderId: string, newPrice: number, newQty?: number): Promise<OrderResult>` — Modifies an existing pending order's price and/or quantity. The orderId is obtained from the OrderResult of the original order placement. If the order has already been filled or cancelled, returns REJECTED status. |
| **FR-CSE-037** | **placeOrderAdvanced()** | `placeOrderAdvanced(params: AdvancedOrderParams): Promise<OrderResult>` — Advanced order placement with full parameter control. AdvancedOrderParams: `{ side: 'BUY' | 'SELL', qty: number, orderType: OrderType, price?: number, triggerPrice?: number, product: 'CNC' | 'MIS' | 'BO' | 'CO', validity: 'DAY' | 'IOC', tag?: string }`. The `tag` field allows labeling orders for tracking. This function provides access to all broker order parameters not exposed by the simpler buy/sell functions. |

### 3.5 Strategy SDK API - Position Info

Functions for querying the current position and trade history.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-CSE-040** | **getPosition()** | `getPosition(): Position | null` — Returns the current open position for the bound instrument, or null if no position exists. Position type: `{ side: 'LONG' | 'SHORT', quantity: number, averagePrice: number, currentPrice: number, unrealizedPnL: number, product: string }`. The averagePrice is the weighted average entry price (accounts for multiple partial entries). currentPrice is the latest LTP. |
| **FR-CSE-041** | **getPnL()** | `getPnL(): number` — Returns the unrealized P&L of the current open position in rupees. Calculated as: (currentPrice - averagePrice) * quantity for LONG, or (averagePrice - currentPrice) * quantity for SHORT. Returns 0 if no position exists. |
| **FR-CSE-042** | **getEntryPrice()** | `getEntryPrice(): number | null` — Returns the average entry price of the current open position, or null if no position exists. This is a convenience function equivalent to `getPosition()?.averagePrice ?? null`. |
| **FR-CSE-043** | **getTodayTrades()** | `getTodayTrades(): Trade[]` — Returns all trades executed by this strategy today. Trade type: `{ id: string, timestamp: Date, side: 'BUY' | 'SELL', quantity: number, price: number, orderType: string, pnl: number | null, tag?: string }`. `pnl` is set only for exit trades (trades that closed a position). Entry trades have `pnl: null`. Sorted chronologically (oldest first). |
| **FR-CSE-044** | **getDayPnL()** | `getDayPnL(): number` — Returns the total realized P&L for this strategy today (sum of all closed trade P&Ls). Does not include unrealized P&L of open positions. Use `getDayPnL() + getPnL()` for total P&L including unrealized. |
| **FR-CSE-045** | **getCapitalUsed()** | `getCapitalUsed(): number` — Returns the total capital currently deployed by this strategy (margin used for open positions). Useful for strategies that manage position sizing based on remaining capital allocation. |

### 3.6 Strategy SDK API - Utilities

Helper functions for logging, timing, and configuration.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-CSE-050** | **log()** | `log(message: string, level?: 'info' | 'warn' | 'error'): void` — Logs a message to the strategy console (visible in the bottom panel of the Code Editor and in the Trade Monitor's log view). Default level: 'info'. Logs are persisted to the `strategy_logs` table with timestamp, strategy_id, level, and message. Maximum 1000 log entries per strategy per day (older entries archived). Log messages support template literals: `this.log(\`RSI: ${rsiValue}, Position: ${pos?.side ?? 'none'}\`);` |
| **FR-CSE-051** | **getTimestamp()** | `getTimestamp(): Date` — Returns the current market timestamp. In live mode, this is the real current time (IST). In backtest mode, this is the simulated time corresponding to the current candle/tick being processed. Always use this instead of `new Date()` to ensure strategy logic works correctly in both live and backtest modes. |
| **FR-CSE-052** | **isMarketOpen()** | `isMarketOpen(): boolean` — Returns true if the current time is within market trading hours (9:15 AM to 3:30 PM IST on trading days). Returns false during pre-market, post-market, weekends, and exchange holidays. The holiday calendar is maintained in the system configuration. Useful for strategies that should only act during market hours. |
| **FR-CSE-053** | **param()** | `param(name: string): any` — Retrieves the value of a configurable parameter by name. Parameters are defined in the strategy's `params` export (see FR-CSE-090). If the parameter doesn't exist, throws an error. Values come from the parameter configuration panel, not hardcoded in the code. This enables changing strategy behavior without modifying code. |
| **FR-CSE-054** | **alert()** | `alert(message: string, severity?: 'info' | 'warning' | 'critical'): void` — Triggers a user-visible notification. 'info' sends an in-app notification. 'warning' sends in-app + plays a sound. 'critical' sends in-app + sound + potential email/SMS (if configured). Rate limited: maximum 10 alerts per strategy per hour to prevent spam. Alerts are displayed in the notification bell dropdown on the Dashboard. |
| **FR-CSE-055** | **sleep()** | `sleep(ms: number): Promise<void>` — Pauses strategy execution for the specified milliseconds. Only available in `onTick()` context. Maximum sleep: 5000ms. Useful for rate-limiting tick processing. In backtest mode, sleep is a no-op (instant). |
| **FR-CSE-056** | **getInstrumentInfo()** | `getInstrumentInfo(): InstrumentInfo` — Returns metadata about the bound instrument. InstrumentInfo: `{ symbol: string, exchange: string, lotSize: number, tickSize: number, instrumentType: string, expiry: Date | null, strikePrice: number | null, optionType: 'CE' | 'PE' | null }`. Useful for dynamic position sizing based on lot size. |

### 3.7 Strategy Lifecycle

The lifecycle hooks that define when strategy code is called.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-CSE-060** | **onInit()** | `onInit(): void | Promise<void>` — Called exactly once when the strategy is started (before the first candle or tick is processed). Use this hook to: initialize indicator arrays, set initial state variables, subscribe to additional data if needed, log strategy start. If onInit throws an error, the strategy does not start and transitions to ERROR state. onInit can be async (return a Promise) for async initialization. |
| **FR-CSE-061** | **onCandle(candle: Candle)** | `onCandle(candle: Candle): void | Promise<void>` — Called every time a new candle closes for the strategy's configured candle interval. The `candle` parameter is the just-completed candle. This is the primary hook for most strategies. The strategy engine guarantees that onCandle is called sequentially (no concurrent calls). If onCandle takes longer than the candle interval, the next call is queued (not skipped). In backtest mode, onCandle is called for every historical candle. |
| **FR-CSE-062** | **onTick(tick: Tick)** | `onTick(tick: Tick): void | Promise<void>` — Called on every price tick received from the broker WebSocket feed. Tick type: `{ ltp: number, volume: number, timestamp: Date, bid: number, ask: number }`. This is optional and high-frequency (can fire multiple times per second). Most strategies should use onCandle instead. Strategies opting into onTick must explicitly declare `useTick: true` in their metadata. In backtest mode, onTick is not called (candle-level granularity only, unless tick-level backtest data is available). |
| **FR-CSE-063** | **onOrderUpdate(order: Order)** | `onOrderUpdate(order: Order): void` — Called when any order placed by this strategy has a status change. Order type: `{ orderId: string, status: 'OPEN' | 'COMPLETE' | 'CANCELLED' | 'REJECTED', side: 'BUY' | 'SELL', quantity: number, price: number, filledQuantity: number, averagePrice: number, message: string }`. Useful for: confirming order fills, handling rejections (e.g., retry with market order), tracking partial fills. |
| **FR-CSE-064** | **onStop()** | `onStop(): void | Promise<void>` — Called when the strategy is stopped (by user, by system, or by error). Use this hook to: cancel all pending orders, optionally close open positions, log final state, clean up resources. If onStop itself throws an error, the error is logged but the strategy still transitions to STOPPED state. The engine waits up to 10 seconds for onStop to complete before force-stopping. |
| **FR-CSE-065** | **onError(error: Error)** | `onError(error: Error): void` — Called when an unhandled error occurs in any other lifecycle hook. Provides a chance to log the error and take corrective action (e.g., close positions). If onError itself throws, the strategy transitions to ERROR state. The error is always logged to `strategy_logs` regardless. |

### 3.8 Template Strategies

Pre-built strategy templates that users can start from.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-CSE-070** | **SMA Crossover Template** | Full implementation of a Simple Moving Average crossover strategy. Configurable params: fastPeriod (default 10), slowPeriod (default 20), quantity (default 1). Logic: Buy when fast SMA crosses above slow SMA, sell (exit long + go short optionally) when fast SMA crosses below slow SMA. Includes stop-loss at 2% below entry. Includes logging of every signal. Uses onCandle lifecycle. Approximately 50-80 lines of well-commented code. |
| **FR-CSE-071** | **RSI Mean Reversion Template** | RSI-based mean reversion strategy. Params: rsiPeriod (default 14), oversoldLevel (default 30), overboughtLevel (default 70), quantity (default 1). Logic: Buy when RSI drops below oversoldLevel, sell when RSI rises above overboughtLevel. Includes a time-based exit at 3:15 PM for intraday. Includes position check to avoid duplicate entries. |
| **FR-CSE-072** | **Breakout Template** | N-period high breakout strategy. Params: lookbackPeriod (default 20), quantity (default 1), stopLossPercent (default 1.5). Logic: Buy when the current close breaks above the highest high of the last N candles. Stop-loss at entry - stopLossPercent%. Target at 2x the risk (risk-reward 1:2). Includes volume confirmation (breakout candle volume > 1.5x average). |
| **FR-CSE-073** | **VWAP Bounce Template** | Intraday VWAP strategy. Params: quantity (default 1), bounceThreshold (default 0.1, percent proximity to VWAP). Logic: Buy when price touches VWAP from below (price was below VWAP and current candle close is within bounceThreshold% of VWAP). Target: 0.5% above entry. Stop-loss: 0.3% below entry. Time exit: 3:15 PM. |
| **FR-CSE-074** | **Supertrend Following Template** | Trend-following strategy using SuperTrend indicator. Params: period (default 10), multiplier (default 3), quantity (default 1). Logic: Buy when SuperTrend direction changes from -1 to 1 (bearish to bullish). Sell when direction changes from 1 to -1. Trail stop-loss at the SuperTrend value. Includes maximum 3 trades per day limit. |
| **FR-CSE-075** | **Blank Template** | Minimal template with all lifecycle hooks stubbed out. Contains: strategy metadata (name, description, params), onInit (empty with comment "Initialize your strategy here"), onCandle (empty with comment "Your strategy logic here"), onTick (commented out with explanation), onOrderUpdate (basic logging), onStop (cancels all orders). Approximately 30 lines. Serves as a starting point for fully custom strategies. |
| **FR-CSE-076** | **Template Selection UI** | When creating a new code strategy, show a template selection dialog before opening the editor. Display each template as a card with: name, one-line description, complexity badge (Beginner, Intermediate, Advanced), and a "Preview Code" expander. "Blank Template" is the last option. Selecting a template populates the editor with the template code. |

### 3.9 Sandboxing

Security and isolation requirements for executing user-written strategy code.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-CSE-080** | **Isolated Execution Context** | Strategy code runs in an isolated execution context (V8 isolate or Web Worker with restricted scope) that has no access to: the filesystem (no `fs` module), the network (no `fetch`, `XMLHttpRequest`, `WebSocket`), the DOM (no `document`, `window`), process/OS information (no `process`, `os`), or any Node.js/browser global APIs beyond what the Strategy SDK explicitly provides. The isolation is enforced at the runtime level, not just by code scanning. |
| **FR-CSE-081** | **No External Imports** | Strategy code cannot use `require()`, `import()` (dynamic), or static `import` of any module except: (1) the Strategy SDK (`import { ... } from 'sdk'`), (2) other files within the same strategy project (relative imports). Any attempt to import external modules results in a compile-time error: "External module imports are not allowed. Use Strategy SDK functions instead." The TypeScript compiler configuration restricts module resolution to the strategy's file scope and the SDK. |
| **FR-CSE-082** | **Execution Timeout** | Each invocation of `onCandle()` or `onTick()` has a maximum execution time of 1000ms (1 second). If the function does not return within this time, the execution is forcibly terminated. The strategy is not immediately stopped; instead, a warning is logged: "onCandle execution exceeded 1000ms timeout. Execution terminated for this candle." If timeouts occur 3 consecutive times, the strategy transitions to ERROR state and stops. The timeout is enforced by the V8 isolate's walltime limit. |
| **FR-CSE-083** | **Memory Limit** | Each strategy's execution context is limited to 100MB of heap memory. If the strategy allocates more than 100MB (e.g., storing large arrays without cleanup), the context is terminated with an out-of-memory error. The strategy transitions to ERROR state. Log the error: "Strategy exceeded 100MB memory limit." Memory usage is monitored by the V8 isolate's memory limit enforcement. Common cause: accumulating data in arrays without windowing. |
| **FR-CSE-084** | **Error Handling** | All uncaught exceptions within strategy lifecycle hooks (onInit, onCandle, onTick, onOrderUpdate, onStop) are caught by the strategy engine. The error is: (1) logged to `strategy_logs` with full stack trace, (2) passed to `onError()` if defined, (3) counted. If a strategy throws 5 uncaught exceptions within a 5-minute window, it is automatically stopped and transitions to ERROR state. Individual errors do not crash the platform or affect other strategies. Each strategy runs in its own isolate. |
| **FR-CSE-085** | **CPU Throttling** | Strategy code is throttled to prevent a single strategy from consuming excessive CPU. In tick mode, if onTick processing takes more than 50% of the time between ticks, the engine skips ticks (samples) to maintain system responsiveness. A warning is logged: "Tick processing too slow. Skipping ticks to maintain performance." |

### 3.10 Configurable Parameters

How strategies define external parameters that can be adjusted without code changes.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-CSE-090** | **Parameter Definition Syntax** | Strategies define configurable parameters by exporting a `params` object from the main file. Each parameter has: `type` ('number', 'string', 'boolean', 'select'), `default` (default value), `label` (human-readable name displayed in UI), and type-specific constraints. For 'number': `min`, `max`, `step`. For 'select': `options` array of `{label, value}`. For 'string': `maxLength`. Example: `export const params = { fastPeriod: { type: 'number', default: 10, min: 2, max: 200, step: 1, label: 'Fast SMA Period' }, mode: { type: 'select', default: 'conservative', options: [{label: 'Conservative', value: 'conservative'}, {label: 'Aggressive', value: 'aggressive'}], label: 'Trading Mode' } };` |
| **FR-CSE-091** | **Parameter Configuration Panel** | The right sidebar of the Code Editor displays the configurable parameters panel. Each parameter renders as an appropriate form control: number inputs with +/- steppers, select dropdowns, toggle switches for booleans, text inputs for strings. Values are editable without modifying the code. Changed parameter values are stored in `strategies.parameters` (JSON column). When the strategy runs, `this.param('fastPeriod')` returns the configured value (not the default). The panel auto-updates when the `params` export changes in the code. |
| **FR-CSE-092** | **Parameter Optimization** | Configurable parameters can be used in backtesting parameter optimization. In the backtest configuration, the user selects which parameters to optimize and defines a range (min, max, step). The backtest engine performs a grid search: it runs the backtest multiple times with each combination of parameter values and compares results (P&L, Sharpe ratio, max drawdown). See Backtest requirements for full optimization details. Parameters marked in code with `optimize: true` are pre-selected for optimization in the backtest UI. |

### 3.11 Console Output

The bottom panel for viewing strategy logs and debugging output.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-CSE-100** | **Console Panel** | A collapsible panel at the bottom of the Code Editor page displays strategy console output. Shows all `this.log()` messages, system messages (strategy started, stopped, errors), and order confirmations. Each log entry shows: timestamp (HH:MM:SS.mmm), level (INFO/WARN/ERROR with color coding), and message text. The console supports: Clear button, filter by level, search/filter by text, auto-scroll to latest (with manual scroll lock). Maximum 500 visible entries (older entries are in the database but not loaded in UI). |
| **FR-CSE-101** | **Error Navigation** | When a runtime error occurs in strategy code, the console log entry includes the source file and line number. Clicking the file:line reference in the console navigates to and highlights that line in the editor. |
| **FR-CSE-102** | **Console in Live Mode** | When the strategy is running (paper or live), the console continues to receive log messages in real-time via WebSocket. The Code Editor can remain open and show live strategy output alongside the code, enabling live debugging. |

---

## 4. Non-Functional Requirements

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **NFR-CSE-001** | **Editor Load Time** | Monaco Editor must load within 2 seconds of navigating to the Code Editor page. Achieve this by lazy-loading Monaco and caching the TypeScript worker. |
| **NFR-CSE-002** | **Typing Responsiveness** | Keystroke-to-screen latency must be under 50ms. Monaco achieves this natively; ensure no custom middleware introduces lag. |
| **NFR-CSE-003** | **SDK Type Definitions** | The Strategy SDK `.d.ts` file must be comprehensive and up-to-date. Any SDK API change must be reflected in the type definitions. Version the `.d.ts` file and validate it against the actual SDK implementation in CI/CD. |

---

## 5. Dependencies

| Dependency | Description |
|------------|-------------|
| Monaco Editor | Code editing component (loaded from npm package) |
| TypeScript Worker | In-browser TS compilation and error checking |
| Strategy SDK | Runtime library providing all SDK functions |
| Strategy Engine | Executes compiled strategy code in isolated context |
| V8 Isolate / Worker | Sandboxed execution environment |
| PostgreSQL | Stores strategy code, parameters, logs |

---

## 6. Open Questions

1. Should the Code Editor support debugging features (breakpoints, step-through) in paper trade mode?
2. Should there be a REPL/console where users can execute SDK functions interactively against live data?
3. Should strategies support importing from a shared "library" of user-created utility functions across strategies?
4. What is the maximum code size (lines/bytes) per strategy file?
