# Trade Monitor — Real-time Monitoring Requirements

## 1. Purpose

The Trade Monitor is the command center for observing all active trading activity in real-time. It provides a unified, live view of everything happening across all running strategies, open positions, pending orders, and executed trades. Traders use this screen to supervise automated strategies, intervene when necessary, and stay informed of every event as it occurs.

**Core capabilities:**

- Real-time view of all running strategies, open positions, pending orders, and executed trades
- Live candlestick chart with trade markers overlaid at exact entry/exit points
- Strategy execution log with reasoning and decision trail
- Alert and notification center for critical trading events

---

## 2. Layout

The Trade Monitor uses a split-panel layout optimized for simultaneous chart watching and trade management.

| Section | Allocation | Content |
|---------|-----------|---------|
| **Left Panel** | 60% width | Live candlestick chart with trade overlays |
| **Right Panel** | 40% width | Tabbed panels: Positions, Orders, Trades, Log, Alerts |
| **Top Bar** | Full width | Strategy selector (view all or filter by specific strategy), mode filter (live/paper), connection status |
| **Bottom Bar** | Full width | Real-time stats: total P&L, open positions count, orders pending, today's trade count |

- The split between left and right panels must be resizable via a drag handle.
- The layout must be responsive: on smaller screens (<1280px), panels stack vertically with the chart on top.
- All panels must update independently without full page re-renders.

---

## 3. Live Chart

### FR-TM-001: TradingView Lightweight Charts Integration

- The live chart must use the [TradingView Lightweight Charts](https://github.com/nicehash/lightweight-charts) library for rendering candlestick data.
- The chart must render inside the left panel (60% width) and resize dynamically when the panel is resized.
- The chart must support dark theme consistent with the overall platform UI.
- The chart must render a minimum of 200 visible candles at any zoom level without performance degradation.

### FR-TM-002: Real-time Candle Updates via WebSocket

- The chart must subscribe to the platform's WebSocket `tick` events for the currently displayed instrument.
- On each incoming tick:
  - If the tick falls within the current candle's time window, update the candle's high, low, and close values in place.
  - If the tick falls outside the current candle's time window, create a new candle.
- The chart must not flicker or re-render the entire series on each tick update; only the affected candle must be updated.
- If the WebSocket connection drops, the chart must display a "Disconnected" indicator overlay and attempt automatic reconnection.

### FR-TM-003: Instrument Selector

- A dropdown or searchable combobox above the chart must allow switching between instruments currently being traded by active strategies.
- The instrument list must be dynamically populated from the set of instruments held in open positions or actively monitored by running strategies.
- Switching instruments must:
  - Load historical candle data for the selected instrument.
  - Subscribe to the new instrument's tick stream.
  - Unsubscribe from the previous instrument's tick stream.
  - Re-render trade markers and position lines for the newly selected instrument.

### FR-TM-004: Timeframe Selector

- A row of timeframe buttons must be displayed above the chart: **1m, 5m, 15m, 1h**.
- The selected timeframe determines candle aggregation:
  - If the data source provides 1-minute candles, higher timeframes (5m, 15m, 1h) must be aggregated client-side from the 1m data or from raw ticks.
- Switching timeframes must preserve the current instrument selection and re-render all overlays (trade markers, indicators, position lines) at the new resolution.
- The default timeframe must be 5m.

### FR-TM-005: Trade Markers on Chart

- All trades for the currently displayed instrument (within the visible time range) must be rendered as markers on the chart:
  - **Buy Entry**: Green upward-pointing arrow marker placed at the buy entry price and time.
  - **Sell / Short Entry**: Red downward-pointing arrow marker placed at the sell or short entry price and time.
  - **Exit Point**: Circle marker at the exit price and time. Circle color indicates P&L: green if profitable, red if loss.
  - **Open Position Connector**: A dashed line drawn from the entry price/time to the current price (right edge of chart) for any position still open.
- Hovering over any trade marker must display a tooltip with: strategy name, side (buy/sell), quantity, entry price, exit price (if closed), P&L amount, and timestamp.
- Trade markers must scale appropriately when zooming in/out on the chart.

### FR-TM-006: Indicator Overlays

- When a single strategy is selected (via the strategy selector), the chart must overlay the technical indicators that strategy is configured to use.
- Supported overlay types:
  - **On-chart overlays**: Moving Averages (SMA, EMA), Bollinger Bands, Supertrend, VWAP.
  - **Sub-chart panels**: RSI, MACD, Stochastic, Volume histogram.
- Indicator parameters must match the strategy's configured values (e.g., EMA period = 20 if the strategy uses EMA(20)).
- When "All Strategies" is selected, indicator overlays must be hidden to avoid clutter (or toggled off by default with an option to enable).

### FR-TM-007: Position Line

- For each open position on the currently displayed instrument, a horizontal line must be drawn at the entry price spanning the full width of the chart.
- The line must have a label displaying:
  - Side (LONG / SHORT)
  - Entry price
  - Current unrealized P&L (updated in real-time with ticks)
- The line color must be green if the position is in profit and red if in loss.
- The line must be interactive: clicking it should scroll to the entry candle.

### FR-TM-008: Stop-Loss and Target Lines

- If a position has an associated stop-loss order, a red dashed horizontal line must be drawn at the stop-loss price.
- If a position has an associated target/take-profit order, a green dashed horizontal line must be drawn at the target price.
- Each line must display a label: "SL: [price]" or "TGT: [price]".
- These lines must update in real-time if the stop-loss or target order is modified (e.g., trailing stop-loss).
- When a position is closed, all associated lines (position, SL, target) must be removed from the chart.

---

## 4. Positions Tab

### FR-TM-010: Open Positions Table

- The Positions tab must display a table of all currently open positions across all strategies.
- The table must include positions from both **live** and **paper** trading modes.
- A filter toggle must allow showing: All, Live Only, Paper Only.
- A strategy filter dropdown must allow filtering positions by a specific strategy.
- Paper trading positions must be visually distinguished (e.g., italic text, a "PAPER" badge, or a subtle background color).

### FR-TM-011: Position Table Columns

The table must display the following columns:

| Column | Description |
|--------|-------------|
| **Strategy** | Name of the strategy that opened this position |
| **Symbol** | Trading symbol (e.g., RELIANCE, NIFTY24JUNFUT) |
| **Side** | LONG or SHORT |
| **Qty** | Quantity of shares/lots held |
| **Entry Price** | Average entry price |
| **LTP** | Last Traded Price (real-time) |
| **Unrealized P&L (INR)** | `(LTP - Entry) * Qty` for long; `(Entry - LTP) * Qty` for short; displayed in INR with Indian formatting |
| **P&L (%)** | Percentage return on the position |
| **Duration** | Time elapsed since position was opened (e.g., "2h 15m", "45m") |
| **Product** | Product type: CNC, MIS, NRML, BO, CO |

- Columns must be sortable by clicking the column header.
- Column widths must be resizable.

### FR-TM-012: Real-time P&L Updates

- The **LTP**, **Unrealized P&L (INR)**, and **P&L (%)** columns must update on every incoming tick for the respective instrument via WebSocket.
- Updates must be applied to individual cells without re-rendering the entire table.
- The update frequency must be throttled to a maximum of 4 updates per second per instrument to avoid excessive DOM updates.

### FR-TM-013: Color Coding and Flash Animation

- **Unrealized P&L** and **P&L (%)** cells must be color-coded:
  - Green text for profit (P&L > 0).
  - Red text for loss (P&L < 0).
  - White/neutral text for break-even (P&L = 0).
- When P&L changes by more than 0.5% in a single tick, the cell must briefly flash (background highlight for 300ms):
  - Green flash for favorable movement.
  - Red flash for adverse movement.

### FR-TM-014: Position Actions

Each position row must have an actions column with the following buttons:

- **Close (Market)**: Immediately close the position at market price. Must show a confirmation dialog: "Close [Qty] [Symbol] at market?" with the current LTP displayed.
- **Set SL**: Open a dialog to set or modify the stop-loss price for the position. This places a SL order with the broker.
- **Set Target**: Open a dialog to set or modify the target/take-profit price. This places a limit order with the broker.

All actions must work for both live and paper positions (paper positions execute against simulated order matching).

### FR-TM-015: Position-to-Chart Navigation

- Clicking anywhere on a position row (except action buttons) must:
  - Switch the chart instrument to the position's symbol (if not already displayed).
  - Scroll the chart to the candle at the position's entry time.
  - Highlight the position on the chart with a pulsing position line.
- This navigation must be instantaneous (no full page reload).

### FR-TM-016: Summary Row

- A pinned summary row at the bottom of the positions table must display:
  - **Total Unrealized P&L**: Sum of all open positions' unrealized P&L (in INR, Indian format).
  - **Number of Positions**: Count of open positions currently displayed (respecting filters).
- The summary row must update in real-time as individual position P&Ls change.

---

## 5. Orders Tab

### FR-TM-020: Orders Table

- The Orders tab must display a table of all orders for the current trading session.
- Orders include all states: **pending**, **open** (at exchange), **filled**, **cancelled**, and **rejected**.
- Orders from both live and paper trading modes must be included.

### FR-TM-021: Order Table Columns

| Column | Description |
|--------|-------------|
| **Time** | Order placement timestamp (HH:MM:SS format) |
| **Order ID** | Unique order identifier from the broker |
| **Strategy** | Strategy that placed this order |
| **Symbol** | Trading symbol |
| **Side** | BUY or SELL |
| **Type** | Order type: MARKET, LIMIT, SL, SL-M |
| **Product** | CNC, MIS, NRML, BO, CO |
| **Qty** | Order quantity |
| **Price** | Limit price (for LIMIT and SL orders) |
| **Trigger** | Trigger price (for SL and SL-M orders) |
| **Status** | Current order status |

### FR-TM-022: Status Badges

- Each order's status must be displayed as a colored badge:
  - **Pending** (locally queued, not yet sent to broker): Amber background.
  - **Open** (at exchange, awaiting execution): Blue background.
  - **Filled** (completely executed): Green background.
  - **Cancelled** (cancelled by user or system): Gray background.
  - **Rejected** (rejected by broker/exchange): Red background.
- Partially filled orders must show "Partial" in blue with the filled/total quantity displayed (e.g., "Partial 50/100").

### FR-TM-023: Order Actions

- **Pending** and **Open** orders must display action buttons:
  - **Modify**: Opens a dialog to change price, trigger price, or quantity. Submits an order modification request to the broker.
  - **Cancel**: Cancels the order. Must show confirmation: "Cancel order [Order ID] for [Qty] [Symbol]?"
- **Filled**, **Cancelled**, and **Rejected** orders must not have action buttons.
- Modification and cancellation must work for both live orders (via broker API) and paper orders (via internal engine).

### FR-TM-024: Auto-refresh via WebSocket

- New orders must appear automatically in the table when an `order_update` WebSocket event is received.
- The table must not require manual refresh or polling.
- When a new order appears, it must be inserted at the top of the table with a brief highlight animation (background fade from accent color to transparent over 500ms).
- Status transitions (e.g., open -> filled) must update in place without row repositioning.

### FR-TM-025: Order Filters

- Filter controls above the table:
  - **Status filter**: Multi-select checkboxes for each status (default: all selected).
  - **Strategy filter**: Dropdown to select a specific strategy or "All Strategies".
- Filters must be applied client-side for instant response.
- The active filter state must be reflected in the tab label (e.g., "Orders (3 pending)").

---

## 6. Trades Tab

### FR-TM-030: Executed Trades Table

- The Trades tab must display a table of all executed trades for the current trading day.
- A "trade" is defined as a completed buy-sell or sell-buy pair. Individual order fills that are part of a position but not yet closed are shown in the Positions tab, not here.
- Both live and paper trades must be included with a mode indicator.

### FR-TM-031: Trade Table Columns

| Column | Description |
|--------|-------------|
| **Time** | Trade completion timestamp (when the position was closed) |
| **Strategy** | Strategy that executed this trade |
| **Symbol** | Trading symbol |
| **Side** | Direction of the initiating trade: LONG or SHORT |
| **Qty** | Quantity traded |
| **Entry Price** | Average entry price |
| **Exit Price** | Average exit price |
| **P&L (INR)** | Realized profit or loss in INR (Indian format) |
| **P&L (%)** | Percentage return |
| **Fees** | Total charges (brokerage + taxes) for the round trip |
| **Net P&L** | P&L after fees deduction |

### FR-TM-032: New Trade Animation

- When a new trade is received via WebSocket (`trade_executed` event), it must appear at the top of the table.
- The new row must have a brief highlight animation: a green (profit) or red (loss) background that fades to transparent over 1 second.
- If the tab is not currently active, the tab label must show a badge count of new trades since the tab was last viewed (e.g., "Trades (2 new)").

### FR-TM-033: Trade-to-Chart Navigation

- Clicking a trade row must:
  - Switch the chart to the trade's instrument (if not already displayed).
  - Navigate the chart to the trade's entry time.
  - Display both entry and exit markers on the chart with a connecting line.

### FR-TM-034: Running Totals

- A pinned summary section at the bottom (or top) of the Trades tab must display:
  - **Today's Total P&L**: Sum of all completed trade P&Ls (INR, Indian format).
  - **Today's Net P&L**: Total P&L minus total fees.
  - **Total Fees**: Sum of all fees/charges paid today.
  - **Trade Count**: Number of completed trades today.
  - **Win Rate**: Percentage of trades that were profitable.
- These totals must update in real-time as new trades arrive.

---

## 7. Strategy Log Tab

### FR-TM-040: Real-time Scrolling Log

- The Strategy Log tab must display a real-time, scrolling log of all strategy decisions and system events.
- The log must behave like a terminal/console: newest entries appear at the bottom, and the view auto-scrolls to keep the latest entry visible.
- Each log entry must be displayed as a single line (or wrapped line) with a monospace font for readability.

### FR-TM-041: Strategy Log Entries

- Strategies must be able to emit log entries via a `log()` function available in the strategy execution context.
- Log entries from the strategy include the reasoning behind decisions, indicator values, signal generation, and any custom messages the strategy author writes.
- Example entries:
  - `[INFO] EMA(20) crossed above EMA(50) — bullish signal generated`
  - `[INFO] RSI at 72 — approaching overbought, monitoring for exit`
  - `[WARN] Slippage detected: expected 1850.00, filled at 1851.20`

### FR-TM-042: System Events

- The following system events must also appear in the log:
  - **Order Placed**: `[TRADE] BUY order placed: 100 RELIANCE @ MARKET (Strategy: MeanReversion)`
  - **Order Filled**: `[TRADE] BUY order filled: 100 RELIANCE @ 1850.50`
  - **SL Triggered**: `[WARN] Stop-loss triggered: SELL 100 RELIANCE @ 1830.00 (SL hit)`
  - **Target Hit**: `[TRADE] Target hit: SELL 100 RELIANCE @ 1870.00 (Target reached)`
  - **Strategy Error**: `[ERROR] Strategy "MeanReversion" threw error: Cannot read property 'close' of undefined`
  - **Connection Event**: `[WARN] WebSocket disconnected — reconnecting...`
  - **Risk Event**: `[WARN] Daily loss limit 80% reached (₹4,000 of ₹5,000)`

### FR-TM-043: Log Entry Format

Each log entry must contain:

```
[HH:MM:SS.mmm] [StrategyName] [LEVEL] Message text
```

- **Timestamp**: High-resolution timestamp with milliseconds.
- **Strategy Name**: The name of the strategy that emitted the log (or "SYSTEM" for system events).
- **Log Level**: INFO, WARN, ERROR, or TRADE.
- **Message**: The actual log content.

### FR-TM-044: Color Coding

- Log entries must be color-coded by level:
  - **INFO**: White or light gray text (default).
  - **WARN**: Amber/yellow text.
  - **ERROR**: Red text with a subtle red background tint.
  - **TRADE** (profitable): Green text.
  - **TRADE** (loss): Red text.
- The color coding must be applied to the entire line for quick visual scanning.

### FR-TM-045: Filters

- Filter controls at the top of the log panel:
  - **Strategy filter**: Dropdown to show logs from a specific strategy or "All Strategies".
  - **Level filter**: Toggle buttons for each log level (INFO, WARN, ERROR, TRADE) — all enabled by default.
- Filters must be applied instantly (client-side) without clearing existing log entries.

### FR-TM-046: Search

- A search input field must allow text search within all log entries.
- Search must be incremental: matching entries are highlighted as the user types.
- Non-matching entries may be dimmed or hidden based on a toggle ("highlight" mode vs "filter" mode).
- Search must support basic text matching (case-insensitive).

### FR-TM-047: Auto-scroll Toggle

- An "Auto-scroll" toggle button must be available (default: ON).
- When ON: the log automatically scrolls to the newest entry as new entries arrive.
- When OFF: the log stays at the current scroll position. A "Jump to latest" button appears at the bottom.
- Auto-scroll must automatically turn OFF if the user manually scrolls up, and a visual indicator must inform the user that auto-scroll is paused.

### FR-TM-048: Entry Limit and Pagination

- The log must display a maximum of **1,000 entries** in the visible DOM at any time.
- When the limit is exceeded, the oldest entries must be removed from the DOM (but retained in memory or local storage for retrieval).
- A "Load older entries" button or scroll-to-top trigger must allow the user to view older entries.
- All log entries for the session must be retained in an in-memory buffer (up to 10,000 entries) with the option to export to a file.

---

## 8. Alerts Tab

### FR-TM-050: Alerts List

- The Alerts tab must display a chronological list of triggered alerts and notifications.
- Alerts are distinct from log entries: they represent events that require the trader's attention.
- Each alert must be displayed as a card-style entry with clear visual hierarchy.

### FR-TM-051: Alert Types

The system must generate alerts for the following event types:

| Alert Type | Severity | Description |
|-----------|----------|-------------|
| **Trade Executed** | Info | A trade (buy or sell) was executed |
| **Stop-Loss Hit** | Warning | A stop-loss order was triggered |
| **Target Hit** | Info | A take-profit target was reached |
| **Daily Limit Approaching** | Warning | Daily loss limit is at 80% or more |
| **Daily Limit Breached** | Critical | Daily loss limit has been breached; strategies paused |
| **Strategy Error** | Critical | A strategy encountered a runtime error |
| **Connection Issue** | Warning | WebSocket or broker API connection lost |
| **Connection Restored** | Info | Connection re-established after a drop |
| **Order Rejected** | Warning | An order was rejected by the broker/exchange |
| **Unusual Slippage** | Warning | Execution slippage exceeded configurable threshold |

### FR-TM-052: Alert Display Format

Each alert must display:

- **Timestamp**: When the alert was triggered (HH:MM:SS).
- **Severity Icon**: Color-coded icon — blue (info), amber (warning), red (critical).
- **Title**: Brief summary (e.g., "Stop-Loss Triggered").
- **Message**: Detailed description (e.g., "SELL 100 RELIANCE @ 1830.00 triggered by SL. Loss: -Rs.2,050").
- **Source Strategy**: The strategy that caused this alert (or "System").

### FR-TM-053: Alert Management

- Each alert must have:
  - **Mark as Read**: Clicking the alert or a "Mark Read" button changes its state from unread to read. Unread alerts must have a visual indicator (bold text, colored left border, or dot).
  - **Dismiss**: A dismiss/close button removes the alert from the list.
- A "Mark All as Read" button must be available at the top of the alerts list.
- A "Clear All" button must dismiss all alerts.
- Unread alert count must be displayed in the Alerts tab label (e.g., "Alerts (5)").

### FR-TM-054: Sound Alerts

- Critical alerts must optionally trigger a sound notification.
- Sound types:
  - **Trade Executed**: Short chime sound.
  - **Stop-Loss Hit**: Warning tone.
  - **Strategy Error**: Urgent alert sound.
  - **Connection Issue**: Connection drop sound.
- Sound preferences must be configurable in the Settings module (FR-TM-073).
- A quick mute/unmute button must be available in the top bar of the Trade Monitor.

---

## 9. Multi-Strategy View

### FR-TM-060: View Toggle

- A toggle control in the top bar must allow switching between:
  - **Single Strategy View**: The default view described above. One strategy selected, all tabs filtered to that strategy.
  - **Multi-Strategy View**: An overview of all running strategies displayed as a grid of strategy cards.
- The toggle must persist across page refreshes (stored in local storage).

### FR-TM-061: Strategy Cards

In Multi-Strategy View, each running strategy must be displayed as a card containing:

- **Strategy Name**: Prominently displayed at the top.
- **Status Indicator**: Visual status with color (see FR-TM-063).
- **Mode**: Live or Paper badge.
- **Instrument(s)**: The symbol(s) the strategy is trading.
- **Current P&L**: Today's realized + unrealized P&L (color-coded green/red).
- **Open Positions**: Count of open positions and brief summary (e.g., "2 LONG, 1 SHORT").
- **Trades Today**: Number of completed trades.
- **Win Rate**: Today's win rate percentage.
- **Last Signal**: The most recent signal or action with timestamp.

Cards must be arranged in a responsive grid (2-3 columns depending on screen width).

### FR-TM-062: Card Interaction

- Clicking a strategy card must:
  - Switch the view to Single Strategy View.
  - Set the strategy filter to the clicked strategy.
  - Load the strategy's primary instrument on the chart.
  - Filter all tabs (Positions, Orders, Trades, Log, Alerts) to that strategy.
- A "Back to Overview" button must return to the Multi-Strategy View.

### FR-TM-063: Strategy Status Indicator

Each strategy must display a status indicator:

| Status | Visual | Description |
|--------|--------|-------------|
| **Running** | Green pulsing dot | Strategy is actively processing ticks and making decisions |
| **Paused** | Amber static dot | Strategy is paused (manually or by risk rules) but retains its state |
| **Stopped** | Gray static dot | Strategy has been stopped; no longer processing |
| **Error** | Red pulsing dot | Strategy encountered an error and is not functioning |

- The pulsing animation for Running and Error states must be a subtle CSS animation (not resource-intensive).

---

## 10. Notifications

### FR-TM-070: Toast Notifications

- Toast notifications must appear in the **bottom-right corner** of the screen.
- Events that trigger toasts:
  - Order filled (with P&L if closing a position).
  - Stop-loss triggered.
  - Strategy error.
  - Connection lost / restored.
- Toast format: icon + title + brief message. Example: "[green check] Order Filled — BUY 100 RELIANCE @ 1850.50".
- Toasts must auto-dismiss after **5 seconds** (configurable).
- Toasts must stack vertically (newest on top) with a maximum of **5 visible** at a time.
- Each toast must have a manual close (X) button.
- Clicking a toast must navigate to the relevant tab and entry (e.g., clicking a trade toast navigates to the Trades tab).

### FR-TM-071: Desktop Notifications

- For critical events (strategy error, connection loss, daily limit breached), the system must send a browser desktop notification using the **Notification API**.
- The system must request notification permission on first use.
- Desktop notifications must work even when the Trade Monitor tab is not in focus (this is the primary use case).
- Desktop notification content: title, brief message, and the platform favicon as the icon.
- Clicking the desktop notification must bring the browser tab to focus and navigate to the relevant section.

### FR-TM-072: Sound Alerts

- Sound alerts must play for the following events:
  - **Trade Executed**: A short, pleasant chime (duration < 1 second).
  - **Stop-Loss Hit**: A warning tone (distinct from trade chime).
  - **Strategy Error**: An urgent alert sound (more aggressive tone).
  - **Connection Lost**: A connection-drop sound effect.
- Sounds must be played using the Web Audio API or HTML5 `<audio>` elements.
- Sound files must be bundled with the application (not loaded from external URLs).

### FR-TM-073: Sound Configuration

- In the Settings module, users must be able to configure:
  - **Master Sound Toggle**: Enable/disable all sounds.
  - **Per-Event Sound Toggle**: Enable/disable sound for each event type individually.
  - **Volume Control**: A slider for overall notification sound volume (0-100%).
- A quick mute button in the Trade Monitor top bar must toggle all sounds on/off without navigating to Settings.
- Sound preferences must be persisted in local storage and synced to the user's profile settings.

---

## 11. API / WebSocket Events Consumed

The Trade Monitor consumes the following WebSocket events from the backend. All events are received over a single persistent WebSocket connection.

### Event Catalog

| Event Name | Payload | Consumer(s) | Description |
|-----------|---------|-------------|-------------|
| `tick` | `{ symbol, ltp, timestamp, volume, open, high, low, close }` | Chart (FR-TM-002), Positions (FR-TM-012), Bottom Bar | Real-time price tick for subscribed instruments |
| `order_update` | `{ orderId, status, filledQty, avgPrice, timestamp, strategyId }` | Orders Tab (FR-TM-024) | Order status change notification |
| `trade_executed` | `{ tradeId, strategy, symbol, side, qty, entryPrice, exitPrice, pnl, fees, timestamp }` | Trades Tab (FR-TM-032), Chart Markers (FR-TM-005) | A trade (round trip) has been completed |
| `strategy_signal` | `{ strategyId, level, message, timestamp, data }` | Log Tab (FR-TM-041) | Strategy emitted a log/signal entry |
| `strategy_status` | `{ strategyId, status, message, timestamp }` | Strategy Cards (FR-TM-063), Top Bar | Strategy status changed (running/paused/stopped/error) |
| `notification` | `{ type, severity, title, message, strategyId, timestamp }` | Alerts Tab (FR-TM-050), Toast (FR-TM-070) | System notification or alert |
| `pnl_update` | `{ totalPnl, realizedPnl, unrealizedPnl, openPositions, pendingOrders }` | Bottom Bar | Periodic aggregated P&L summary |
| `connection_status` | `{ broker, status, message }` | Top Bar, Alerts Tab | Broker connection status change |

### Connection Management

- The WebSocket connection must be established when the Trade Monitor page loads.
- If the connection is lost, an exponential backoff reconnection strategy must be used (initial delay: 1s, max delay: 30s, max attempts: unlimited).
- During disconnection, a prominent "Disconnected" banner must be displayed at the top of the Trade Monitor.
- Upon reconnection, the system must:
  1. Re-subscribe to all active instrument tick streams.
  2. Fetch the latest state (positions, orders, trades) via REST API to sync any missed updates.
  3. Remove the "Disconnected" banner and show a brief "Reconnected" toast.

---

## 12. Performance Requirements

- **Tick Processing Latency**: From WebSocket message receipt to UI update must be < 50ms.
- **Chart Rendering**: The chart must maintain 60fps during normal tick updates (1-5 ticks per second).
- **Table Updates**: Position table P&L updates must be throttled to 250ms intervals per row to avoid excessive DOM operations.
- **Memory**: The Trade Monitor must not exceed 200MB of browser memory during a full trading session (6.5 hours for Indian markets).
- **Log Buffer**: The in-memory log buffer must use a circular buffer pattern to cap memory usage.

---

## 13. Accessibility and Usability

- All tables must be keyboard-navigable (arrow keys to move between rows, Enter to select).
- Color coding must be supplemented with icons or text labels for color-blind users.
- Font sizes must respect the platform's font size settings.
- All interactive elements must have appropriate ARIA labels.
- The Trade Monitor must support keyboard shortcuts:
  - `Ctrl+1` through `Ctrl+5`: Switch between tabs (Positions, Orders, Trades, Log, Alerts).
  - `Ctrl+M`: Toggle mute/unmute sounds.
  - `Escape`: Close any open dialog or modal.
  - `Ctrl+F`: Focus the log search input.
