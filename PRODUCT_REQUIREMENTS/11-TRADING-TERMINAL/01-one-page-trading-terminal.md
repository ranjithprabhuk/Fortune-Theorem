# One-Page Trading Terminal

## 1. Overview

The One-Page Trading Terminal is the primary interface for manual and discretionary trading within the Fortune Theorem platform. It consolidates every tool a trader needs — charting, order entry, position management, order book, and market depth — into a single unified screen. The terminal operates in two distinct modes (Live and Paper) and offers two layout configurations (Compact and Advanced) to suit different trading workflows.

This terminal is designed for speed, clarity, and safety. Every interaction is optimized for minimal clicks, keyboard-driven workflows, and real-time data responsiveness.

---

## 2. Mode Toggle — Live vs. Paper

### FR-TT-001: Mode Toggle Switch

The top bar of the trading terminal SHALL display a prominent toggle switch with two states:

- **LIVE** — rendered with a green background and white text
- **PAPER** — rendered with a blue background and white text

The toggle SHALL be positioned at the far-left or center of the top bar so it is always visible regardless of scroll state. The currently active mode label SHALL be bold and the inactive mode SHALL appear muted.

### FR-TT-002: Mode Behavior

The selected mode SHALL determine how all orders placed from the terminal are routed:

- **LIVE mode**: All orders are submitted to the Flattrade broker API. These are real orders using real capital. The backend SHALL call the Flattrade `PlaceOrder`, `ModifyOrder`, and `CancelOrder` endpoints. Position and order data SHALL be sourced from the Flattrade `PositionBook` and `OrderBook` APIs.
- **PAPER mode**: All orders are processed by the local paper trading engine. No external broker API calls are made. The paper engine SHALL simulate fills based on live market data ticks (LTP crossing limit price). Position and order data SHALL be sourced from the local paper trading database tables.

### FR-TT-003: Visual Mode Distinction

The entire terminal container SHALL display a visible border that changes color based on the active mode:

- **LIVE mode**: A 2px solid green border (`#00C853` or equivalent) around the terminal viewport
- **PAPER mode**: A 2px solid blue border (`#2979FF` or equivalent) around the terminal viewport

Additionally, the top bar background SHALL carry a subtle tint matching the mode color (green or blue at 10% opacity) to reinforce the current mode at all times.

### FR-TT-004: Session-Based Mode Persistence

The active mode SHALL be stored as a session-level value. On every application restart, browser refresh, or new session initiation, the mode SHALL default to **PAPER** for safety. This prevents accidental live order placement after restarts.

The session storage key SHALL be `terminal_mode` with values `"live"` or `"paper"`.

### FR-TT-005: Live Mode Confirmation Dialog

When the user switches from PAPER to LIVE mode, the system SHALL display a confirmation dialog before the switch takes effect:

- **Dialog title**: "Switch to LIVE Trading"
- **Dialog body**: "You are switching to LIVE mode. Real orders will be placed using real capital through your connected broker. Are you sure?"
- **Actions**: "Cancel" (closes dialog, stays in Paper) and "Confirm — Go LIVE" (switches to Live)
- The confirm button SHALL be styled in red or orange to indicate a consequential action
- No confirmation is required when switching from LIVE back to PAPER

### FR-TT-006: Mode Configuration Value

The default mode and mode availability SHALL be governed by a configuration value accessible in the Settings page (see Settings & Configuration document). The configuration key SHALL be `terminal.default_mode` with possible values `"paper"` and `"live"`. An additional configuration key `terminal.live_mode_enabled` (boolean) SHALL control whether the LIVE toggle option is available at all. If `live_mode_enabled` is `false`, the LIVE option SHALL be greyed out with a tooltip: "Live trading is disabled. Enable it in Settings."

---

## 3. Layout Toggle — Compact vs. Advanced

### FR-TT-010: Layout Toggle Button

The top bar SHALL include a toggle button (or segmented control) with two options:

- **Compact** — simplified layout focused on rapid order entry
- **Advanced** — full-featured layout with all panels visible

The button SHALL clearly indicate the active layout. Switching layouts SHALL re-render the terminal panels without losing any in-progress order form data or current instrument selection.

### FR-TT-011: Layout Preference Persistence

The selected layout SHALL be persisted in the browser's `localStorage` under the key `terminal_layout` with values `"compact"` or `"advanced"`. On page load, the terminal SHALL read this value and render the corresponding layout. If no stored value exists, the default SHALL be `"compact"`.

---

## 4. Compact Layout

The Compact Layout is designed for traders who need a streamlined interface focused on fast order entry with minimal distractions. It consists of four primary zones arranged on a single screen.

### FR-TT-020: Instrument Selector (Top Bar)

The top bar SHALL contain an instrument selector with the following features:

1. **Search / Autocomplete Field**: A text input field that accepts partial instrument names, trading symbols, or underlying names. As the user types, a dropdown SHALL display matching instruments from the master instrument list. Results SHALL be grouped by exchange (NSE, NFO, BSE) and show: symbol name, exchange, lot size (for F&O), and expiry (for F&O). Selecting an instrument SHALL update the entire terminal (chart, order form, depth, positions filter) to that instrument.

2. **Recent Instruments Bar**: Below or beside the search field, a horizontal row of clickable chips/buttons SHALL display the last 5 instruments traded or viewed in the current session. Clicking a chip SHALL switch the terminal to that instrument instantly.

3. **Current Instrument Display**: Once an instrument is selected, the top bar SHALL prominently display:
   - **Instrument name** and exchange (e.g., "RELIANCE-EQ (NSE)" or "NIFTY 27FEB25 22500 CE (NFO)")
   - **Last Traded Price (LTP)**: large font, color-coded (green if above previous close, red if below)
   - **Change**: absolute change and percentage change from previous close (e.g., "+12.50 (+0.52%)")
   - **Day High / Day Low**: displayed as a horizontal range bar with the current price marked

### FR-TT-021: Mini Chart (Center, ~60% Width)

The center area of the Compact Layout SHALL display a mini candlestick chart:

1. **Chart Type**: Japanese candlestick chart (OHLC candles) with volume bars at the bottom
2. **Default Indicators**: Simple Moving Average (SMA) with period 20 overlaid on the price chart, and volume bars with average volume line
3. **Timeframe Quick Switch**: A row of buttons above the chart for rapid timeframe switching: `1m`, `5m`, `15m`. The active timeframe SHALL be visually highlighted. Clicking a timeframe SHALL reload the chart data for the selected interval.
4. **Trade Markers**: All trades executed in the current session for the displayed instrument SHALL appear as markers on the chart:
   - **BUY entries**: upward green arrow below the candle
   - **SELL entries**: downward red arrow above the candle
   - **Exit trades**: a circle marker (green for profitable exit, red for loss)
5. **Interactivity**: The chart SHALL support zoom (scroll wheel), pan (click-drag), and crosshair cursor showing price/time at the pointer position.
6. **Data Source**: Chart data SHALL be sourced from historical candle data stored locally. The latest candle SHALL be built in real-time from incoming WebSocket ticks.

### FR-TT-022: Order Entry Panel (Right Side, ~40% Width)

The right portion of the Compact Layout SHALL display the order entry form:

1. **BUY / SELL Buttons**: Two large, prominent buttons at the top of the panel:
   - **BUY**: green background, white text, fills the left half
   - **SELL**: red background, white text, fills the right half
   - Clicking BUY or SELL SHALL set the transaction type and visually highlight the selected side. The selected button SHALL appear "pressed" or have an active indicator.

2. **Quantity Input**:
   - A numeric input field labeled "Qty"
   - For equity (CNC/MIS): allows any positive integer
   - For F&O: SHALL display the lot size next to the input. The quantity SHALL be constrained to multiples of the lot size. A "Lots" selector (dropdown or stepper) SHALL be provided that automatically calculates shares (e.g., 2 lots of NIFTY = 100 shares). The input SHALL show both lot count and share count.

3. **Order Type Selector**: Tabs or a dropdown to select the order type:
   - **Market (MKT)**: no price input needed; order executes at best available price
   - **Limit (LMT)**: price input field becomes active; user specifies exact price
   - **SL-Limit (SL)**: both trigger price and limit price inputs become active
   - **SL-Market (SL-M)**: trigger price input becomes active; no limit price
   - Selecting an order type SHALL show/hide the relevant price input fields dynamically.

4. **Price Input** (visible for Limit, SL-Limit):
   - Numeric input labeled "Price"
   - SHALL default to the current LTP when the order type is switched to Limit
   - SHALL respect the tick size of the instrument (e.g., 0.05 for equities)

5. **Trigger Price Input** (visible for SL-Limit, SL-Market):
   - Numeric input labeled "Trigger Price"
   - For SL-Limit: trigger price must be set such that buy trigger >= limit price, sell trigger <= limit price (validation enforced)

6. **Product Type**: Radio buttons or a segmented control:
   - **MIS** (Margin Intraday Square-off) — default for intraday
   - **CNC** (Cash and Carry) — for delivery equity
   - **BO** (Bracket Order) — shows additional target and stop-loss fields
   - **CO** (Cover Order) — shows additional stop-loss field
   - For F&O instruments: **NRML** SHALL replace CNC

7. **Bracket Order Fields** (visible when BO is selected):
   - **Target**: numeric input for target profit in absolute points
   - **Stop-loss**: numeric input for stop-loss in absolute points
   - **Trailing SL** (optional): numeric input for trailing stop-loss in points

8. **Cover Order Fields** (visible when CO is selected):
   - **Stop-loss**: numeric input for the compulsory stop-loss price

9. **Place Order Button**:
   - A prominent button at the bottom: "Place BUY Order" (green) or "Place SELL Order" (red) depending on the selected side
   - Below the button: estimated margin required for the order, calculated based on the instrument, quantity, and product type
   - Clicking this button SHALL open the Order Preview modal (FR-TT-071)

### FR-TT-023: Positions Mini-Table (Bottom)

Below the chart and order panel, a compact positions table SHALL display:

1. **Columns** (compact): Symbol, Side (B/S), Qty, P&L (in rupees, color-coded green/red)
2. **Rows**: Only currently open positions for the active session
3. **Quick Close Button**: Each row SHALL have a small "X" or "Close" button. Clicking it SHALL trigger a market order to close the position (with a brief confirmation tooltip: "Close position? [Yes/No]").
4. **Total P&L Footer**: A footer row SHALL show the total unrealized P&L across all open positions, updated in real-time.
5. **Empty State**: If no positions are open, display: "No open positions"

### FR-TT-024: Order Status Strip (Below Positions)

A thin status strip below the positions table SHALL display:

1. **Pending Orders Count**: "X pending orders" with a count badge
2. **Quick Cancel All Button**: A "Cancel All" button (with confirmation dialog: "Cancel all pending orders? [Yes/No]") that cancels all open/pending orders for the current session
3. **Last Order Status**: Brief text showing the last order's result (e.g., "SELL 1 RELIANCE @ 2,450.00 — Filled" or "BUY rejected: Insufficient margin")

---

## 5. Advanced Layout

The Advanced Layout extends the Compact Layout with additional panels for comprehensive trading analysis. All Compact Layout features remain available; the following panels are added or expanded.

### FR-TT-030: Full Chart (~50% of Screen)

The chart in Advanced Layout SHALL be expanded and enhanced:

1. **Size**: The chart SHALL occupy approximately 50% of the screen area (top-left quadrant or full-width top section)
2. **Full Indicator Suite**: All indicators available in the Market Data & Research charting module SHALL be accessible, including but not limited to: SMA, EMA, Bollinger Bands, RSI, MACD, Stochastic, VWAP, Supertrend, ATR, and custom indicators
3. **Drawing Tools**: A toolbar SHALL provide drawing tools: trend lines, horizontal lines, Fibonacci retracement, rectangles, text annotations
4. **Multiple Timeframes**: Extended timeframe options: `1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `4h`, `1D`, `1W`
5. **Trade Markers with Detail**: Entry and exit arrows (as in Compact) plus:
   - Hovering over a trade marker SHALL show a tooltip with: order ID, fill price, quantity, time, and P&L (for exits)
6. **Position Line**: A dashed horizontal line SHALL mark the average entry price of the current open position for the displayed instrument. The line SHALL be labeled with the average price and colored green for long positions, red for short.
7. **SL and Target Lines**: If stop-loss or target orders are active for the current position, dashed lines SHALL be drawn at those price levels, labeled "SL" and "TGT" respectively.
8. **Chart Persistence**: The chart state (selected indicators, drawn objects, timeframe) SHALL persist across instrument switches and be restored when returning to a previously viewed instrument within the session.

### FR-TT-031: Market Depth Panel

The Advanced Layout SHALL include a dedicated Market Depth panel:

1. **Bid/Ask Table**: Top 5 levels of bids (buy orders) and asks (sell orders), showing:
   - Price level
   - Quantity at that level
   - Number of orders at that level
   - Cumulative quantity (running total from best bid/ask)

2. **Depth Visualization**: Horizontal bars extending from the center:
   - **Bid bars** (blue or green): extend to the left, width proportional to quantity relative to max quantity in the visible levels
   - **Ask bars** (red or orange): extend to the right, width proportional to quantity
   - This creates a visual "depth wall" showing where large orders sit

3. **Summary Metrics**:
   - **Total Bid Qty**: sum of all 5 bid level quantities
   - **Total Ask Qty**: sum of all 5 ask level quantities
   - **Bid-Ask Spread**: difference between best ask and best bid, shown in absolute and percentage terms
   - **Bid-Ask Ratio**: total bid qty / total ask qty, displayed as a percentage bar (e.g., "Buyers 62% | Sellers 38%")

4. **Data Source**: Market depth data SHALL be sourced from WebSocket tick subscription with `touchlineonly=False` (full depth mode). The panel SHALL update in real-time as new depth data arrives.

### FR-TT-032: Full Order Entry

The order entry panel in Advanced Layout SHALL include all Compact Layout fields (FR-TT-022) plus:

1. **Disclosed Quantity**: A numeric input for the disclosed quantity (the visible portion of the order in the market). Must be at least 10% of total quantity per exchange rules.

2. **Validity Selector**: A dropdown or radio buttons:
   - **DAY**: order valid for the full trading day (default)
   - **IOC** (Immediate or Cancel): order must fill immediately or the unfilled portion is cancelled

3. **AMO Toggle** (After Market Order): A checkbox or toggle:
   - When enabled, the order is tagged as an AMO and will be submitted to the exchange at market open
   - AMO orders can only be placed outside market hours (9:15 AM – 3:30 PM IST). The toggle SHALL be disabled during market hours with a tooltip: "AMO is only available outside market hours."

4. **Market Protection**: For MARKET order type, a numeric input labeled "Market Protection %" SHALL be displayed. This limits the maximum deviation from LTP that the market order can fill at. Default value SHALL be sourced from settings (`settings.trading_defaults.market_protection_pct`).

### FR-TT-033: Full Positions Table

The Advanced Layout SHALL display an expanded positions table:

1. **Columns**: Symbol, Side (LONG/SHORT), Quantity, Average Entry Price, LTP, P&L (absolute in rupees), P&L (percentage), Product Type (MIS/CNC/NRML), Duration (time since entry)
2. **Sorting**: Clicking column headers SHALL sort the table by that column (ascending/descending toggle)
3. **Actions per Row**:
   - **Close**: Market order to close the entire position (confirmation required)
   - **Modify SL**: Opens a small inline form to set/modify a stop-loss order for this position
   - **Add to Position**: Opens the order form pre-filled with the same instrument and side, allowing the user to increase position size
4. **Summary Row**: Footer showing total unrealized P&L, total realized P&L (from closed positions today), and combined total
5. **Color Coding**: Rows with positive P&L SHALL have a subtle green background; negative P&L rows SHALL have a subtle red background

### FR-TT-034: Order Book Table

The Advanced Layout SHALL include a full order book:

1. **Scope**: All orders placed today, including pending (open), filled (complete), cancelled, and rejected orders
2. **Columns**: Order ID, Time, Symbol, Side (BUY/SELL), Order Type, Qty, Price, Trigger Price, Status, Filled Qty, Average Fill Price, Rejection Reason (if rejected)
3. **Status Badges**: Each order status SHALL be displayed as a colored badge:
   - **Open/Pending**: yellow/amber badge
   - **Filled/Complete**: green badge
   - **Cancelled**: grey badge
   - **Rejected**: red badge
4. **Actions** (for open/pending orders only):
   - **Modify**: Opens an edit form allowing changes to price, trigger price, and quantity
   - **Cancel**: Cancels the order (confirmation required)
5. **Filtering**: Tabs or a filter dropdown to show: All, Pending, Filled, Cancelled, Rejected
6. **Auto-Scroll**: When a new order is placed, the table SHALL auto-scroll to show the newest order

### FR-TT-035: Option Chain Quick-View

When the selected instrument is a Futures & Options (F&O) instrument, the Advanced Layout SHALL display an Option Chain Quick-View panel:

1. **Strike Display**: Show 5 strikes above and 5 strikes below the current ATM (At-The-Money) strike for the nearest expiry
2. **Columns**: Strike Price, CE LTP, CE Change%, CE OI, CE Volume, | Strike | PE LTP, PE Change%, PE OI, PE Volume
3. **ATM Highlighting**: The ATM strike row SHALL be highlighted with a distinct background color
4. **Click-to-Trade**: Clicking on any CE or PE cell SHALL pre-fill the order entry form with:
   - The corresponding option instrument (e.g., "NIFTY 27FEB25 22500 CE")
   - The side set to BUY (user can toggle to SELL)
   - The quantity set to 1 lot
5. **Expiry Selector**: A dropdown to switch between available expiries (weekly, monthly)
6. **Visibility**: This panel SHALL only be visible when the selected instrument is an index (NIFTY, BANKNIFTY, etc.) or an F&O underlying. For plain equity instruments, this panel SHALL be hidden.

### FR-TT-036: Strategy Quick-Deploy

The Advanced Layout SHALL include a Strategy Quick-Deploy panel:

1. **Strategy List**: A compact list of all saved strategies (from the Strategy Builder module), showing: strategy name, type (momentum, mean-reversion, etc.), and status (idle/running)
2. **One-Click Deploy**: Each strategy SHALL have a "Deploy" button that:
   - Sets the strategy's instrument to the currently selected terminal instrument
   - Opens a confirmation dialog showing the strategy parameters
   - On confirm, starts the strategy in the selected mode (Live or Paper, matching the terminal mode)
3. **Running Strategies**: If a strategy is already running for the current instrument, its row SHALL show a "Running" badge and a "Stop" button instead of "Deploy"
4. **Empty State**: If no strategies are saved, display: "No strategies available. Create one in Strategy Builder."

---

## 6. Keyboard Shortcuts

All keyboard shortcuts SHALL be active when the trading terminal is in focus and no modal dialog is open. Shortcuts SHALL be disabled when the user is typing in a text input field (except for explicitly bound field-specific shortcuts).

### FR-TT-040: B — Focus BUY Button

Pressing `B` SHALL focus and select the BUY side. The BUY button SHALL be visually highlighted as active. Pressing `Enter` after `B` SHALL proceed to place the order (opening the preview modal).

### FR-TT-041: S — Focus SELL Button

Pressing `S` SHALL focus and select the SELL side. The SELL button SHALL be visually highlighted as active. Pressing `Enter` after `S` SHALL proceed to place the order.

### FR-TT-042: M — Switch to Market Order Type

Pressing `M` SHALL switch the order type to MARKET. The order type selector SHALL update to reflect this, and the price input field SHALL be hidden (as no price is needed for market orders).

### FR-TT-043: L — Switch to Limit Order Type

Pressing `L` SHALL switch the order type to LIMIT. The price input field SHALL appear and be auto-populated with the current LTP. The cursor SHALL be placed in the price field for immediate editing.

### FR-TT-044: Escape — Cancel / Close

Pressing `Escape` SHALL:

- If an order preview modal is open: close the modal without placing the order
- If a confirmation dialog is open: close the dialog (equivalent to "Cancel")
- If the instrument search dropdown is open: close the dropdown
- Otherwise: reset the order entry form to its default state (clear price, reset quantity to default)

### FR-TT-045: Ctrl+Enter — Place Order

Pressing `Ctrl+Enter` SHALL submit the current order form, opening the order preview modal (FR-TT-071). If the preview modal is already open, `Ctrl+Enter` SHALL confirm and place the order. This allows fully keyboard-driven order placement: fill form -> Ctrl+Enter (preview) -> Ctrl+Enter (confirm).

### FR-TT-046: +/- — Adjust Quantity

Pressing `+` (or `=` on standard keyboards) SHALL increase the quantity by 1 lot (or 1 share for equity). Pressing `-` SHALL decrease the quantity by 1 lot (minimum 1). For F&O instruments, adjustment SHALL be in lot increments.

### FR-TT-047: Up/Down Arrow in Price Field

When the cursor is in the price input field, pressing the `Up Arrow` SHALL increase the price by one tick size (e.g., 0.05 for equities, 0.05 for NIFTY options). Pressing the `Down Arrow` SHALL decrease by one tick size. Holding `Shift` while pressing arrows SHALL adjust by 5 tick sizes.

### FR-TT-048: Ctrl+X — Close All Positions

Pressing `Ctrl+X` SHALL trigger the "Close All Positions" action. A confirmation dialog SHALL appear: "Close all open positions at market price? This cannot be undone. [Cancel / Confirm]". On confirmation, market orders SHALL be placed to close every open position.

### FR-TT-049: Tab — Cycle Order Entry Fields

Pressing `Tab` SHALL cycle focus through the order entry fields in logical order: Side (BUY/SELL) -> Quantity -> Order Type -> Price (if applicable) -> Trigger Price (if applicable) -> Product Type -> Place Order button. `Shift+Tab` SHALL cycle in reverse order.

### FR-TT-050: / or Ctrl+K — Focus Instrument Search

Pressing `/` or `Ctrl+K` SHALL immediately focus the instrument search field and select any existing text for quick replacement. This enables rapid instrument switching without using the mouse.

---

## 7. Real-Time Data

### FR-TT-060: Instrument Tick Data

The terminal SHALL subscribe to WebSocket tick data for the currently selected instrument. The subscription SHALL request full mode (touchline + depth) to support both LTP display and market depth panel:

- **LTP** (Last Traded Price): updated on every tick; displayed in the instrument bar and used for P&L calculations
- **Best Bid / Best Ask**: displayed in the order entry panel next to the price field for reference
- **Market Depth** (5 levels): fed into the Market Depth panel (Advanced Layout)
- **Open, High, Low, Close, Volume**: used for the instrument info display and chart

When the instrument is switched, the terminal SHALL unsubscribe from the previous instrument's ticks and subscribe to the new instrument's ticks within 100ms.

### FR-TT-061: Live Chart Candle Building

The chart SHALL build the current (latest) candle in real-time from incoming tick data:

1. On each tick, update the candle's high (if tick price > candle high), low (if tick price < candle low), close (to tick price), and volume (increment by tick volume)
2. When the candle period ends (e.g., every 1 minute for 1m chart), finalize the current candle and start a new one
3. The chart SHALL visually update on every tick — the current candle SHALL animate smoothly as price moves
4. Volume bars SHALL update in real-time alongside the candle

### FR-TT-062: Position P&L Recalculation

All position P&L values SHALL be recalculated on every incoming tick for the relevant instruments:

- **Unrealized P&L** = (LTP - Average Entry Price) x Quantity (for long) or (Average Entry Price - LTP) x Quantity (for short)
- **P&L %** = Unrealized P&L / (Average Entry Price x Quantity) x 100
- The P&L display SHALL update in real-time with color transitions (smooth green/red color interpolation)
- The total P&L footer SHALL also update on every tick

### FR-TT-063: Order Status Updates

Order statuses SHALL be updated in near real-time:

- **Primary method**: Polling the broker's OrderBook API every 2 seconds for status changes
- **Secondary method** (if available): WebSocket-based order update events from the broker
- When an order status changes (e.g., from "Open" to "Filled"), the order book table SHALL update, a toast notification SHALL appear, and a sound alert SHALL play (if enabled)
- The positions table SHALL be refreshed whenever an order is filled (as it may have opened or closed a position)

---

## 8. Order Placement Flow

### FR-TT-070: Order Form Submission

The order placement flow begins when the user clicks the "Place BUY/SELL Order" button or presses `Ctrl+Enter`. Before proceeding, the system SHALL validate:

1. An instrument is selected
2. A side (BUY or SELL) is selected
3. Quantity is greater than 0 and (for F&O) is a multiple of the lot size
4. For Limit orders: price is a valid positive number at a valid tick size
5. For SL orders: trigger price is valid and logically consistent with the limit price
6. For BO: target and stop-loss values are positive
7. For CO: stop-loss price is within the allowed range

If validation fails, the relevant field SHALL be highlighted in red with an inline error message. The order SHALL NOT proceed.

### FR-TT-071: Order Preview Modal

Upon successful validation, an order preview modal SHALL appear displaying:

1. **Order Summary**:
   - Side: BUY or SELL (color-coded)
   - Instrument: full name and exchange
   - Quantity: number of shares/lots
   - Order Type: MKT / LMT / SL / SL-M
   - Price: specified price or "Market"
   - Product: MIS / CNC / NRML / BO / CO

2. **Estimated Margin Required**: calculated based on the instrument's margin requirement, quantity, and product type. For MIS, the margin is typically a fraction of the full margin.

3. **Estimated Charges**: a breakdown showing:
   - Brokerage
   - STT (estimated based on order value)
   - Exchange charges
   - GST
   - Total estimated charges

4. **Available Margin**: the user's current available margin (from broker or paper account)

5. **Confirm / Cancel buttons**: "Confirm Order" (green for BUY, red for SELL) and "Cancel" (grey)

### FR-TT-072: Order Confirmation

When the user clicks "Confirm Order" in the preview modal:

1. The modal SHALL show a brief loading state ("Placing order...")
2. The order payload SHALL be sent to the backend API: `POST /api/terminal/order`
3. The modal SHALL remain open until a response is received (with a timeout of 10 seconds)

### FR-TT-073: Backend Order Routing

The backend `POST /api/terminal/order` endpoint SHALL route the order based on the current mode:

- **LIVE mode**: The backend SHALL construct the Flattrade PlaceOrder API request with the appropriate parameters (`uid`, `actid`, `exch`, `tsym`, `qty`, `prc`, `trgprc`, `dscqty`, `prd`, `trantype`, `prctyp`, `ret`) and submit it. The response (order number or rejection) SHALL be returned to the frontend.
- **PAPER mode**: The backend SHALL pass the order to the paper trading engine, which SHALL:
  1. Validate the order against the paper account's available capital
  2. For market orders: fill immediately at current LTP (with simulated slippage if configured)
  3. For limit orders: add to the paper order book and fill when LTP crosses the limit price
  4. Return a simulated order ID and status

### FR-TT-074: Success Notification

On successful order placement, the terminal SHALL display a toast notification:

- **Format**: "[SIDE] [QTY] [SYMBOL] @ [PRICE/MKT] — [STATUS] [Order ID: XXXXX]"
- **Example**: "BUY 1 INFY-EQ @ MKT — Submitted [Order ID: 123456]"
- **Color**: Green background for BUY, red background for SELL
- **Duration**: Configurable via settings (default 5 seconds)
- The toast SHALL be clickable — clicking it SHALL scroll to and highlight the order in the Order Book table

### FR-TT-075: Error Notification

On order rejection or failure, the terminal SHALL display an error toast:

- **Format**: "Order rejected: [REASON]"
- **Examples**:
  - "Order rejected: Insufficient margin. Required: ₹12,500, Available: ₹8,200"
  - "Order rejected: Price out of circuit limit range"
  - "Order rejected: Market is closed"
- **Color**: Red background with white text
- **Duration**: Persistent until manually dismissed (for errors)
- **Logging**: All rejections SHALL be logged in the application log with full request/response details

### FR-TT-076: Order Sound Alerts

If sound alerts are enabled in settings (FR-SET-050), the terminal SHALL play audio cues:

- **Order Placed**: A brief confirmation chime (e.g., a soft "ding")
- **Order Filled**: A distinct fill sound (e.g., a cash register "cha-ching")
- **Order Rejected**: An error sound (e.g., a low buzzer)
- Sound files SHALL be bundled with the application and selectable in settings
- The volume SHALL respect the global sound volume setting (FR-SET-052)

---

## 9. API Endpoints

### 9.1 Place Order

```
POST /api/terminal/order
```

**Request Body:**

```json
{
  "mode": "live" | "paper",
  "exchange": "NSE" | "NFO" | "BSE",
  "symbol": "RELIANCE-EQ",
  "token": "2885",
  "side": "BUY" | "SELL",
  "quantity": 1,
  "order_type": "MKT" | "LMT" | "SL" | "SL-M",
  "price": 2450.00,
  "trigger_price": null,
  "product": "MIS" | "CNC" | "NRML" | "BO" | "CO",
  "disclosed_qty": 0,
  "validity": "DAY" | "IOC",
  "amo": false,
  "bracket_target": null,
  "bracket_stoploss": null,
  "bracket_trailing_sl": null,
  "cover_stoploss": null
}
```

**Response (Success):**

```json
{
  "status": "success",
  "order_id": "123456789",
  "message": "Order placed successfully",
  "order_status": "PENDING"
}
```

**Response (Error):**

```json
{
  "status": "error",
  "message": "Insufficient margin",
  "details": {
    "required_margin": 12500,
    "available_margin": 8200
  }
}
```

### 9.2 Modify Order

```
PUT /api/terminal/order/:id
```

**Request Body:**

```json
{
  "mode": "live" | "paper",
  "price": 2455.00,
  "trigger_price": null,
  "quantity": 2
}
```

**Response:** Same structure as Place Order.

### 9.3 Cancel Order

```
DELETE /api/terminal/order/:id
```

**Request Body:**

```json
{
  "mode": "live" | "paper"
}
```

**Response:**

```json
{
  "status": "success",
  "message": "Order cancelled successfully"
}
```

### 9.4 Close Specific Position

```
POST /api/terminal/close-position
```

**Request Body:**

```json
{
  "mode": "live" | "paper",
  "exchange": "NSE",
  "symbol": "RELIANCE-EQ",
  "token": "2885",
  "quantity": 1,
  "side": "SELL",
  "product": "MIS"
}
```

**Response:**

```json
{
  "status": "success",
  "order_id": "987654321",
  "message": "Position close order placed"
}
```

### 9.5 Close All Positions

```
POST /api/terminal/close-all
```

**Request Body:**

```json
{
  "mode": "live" | "paper"
}
```

**Response:**

```json
{
  "status": "success",
  "closed_count": 3,
  "orders": [
    { "symbol": "RELIANCE-EQ", "order_id": "111111" },
    { "symbol": "INFY-EQ", "order_id": "222222" },
    { "symbol": "NIFTY 27FEB25 FUT", "order_id": "333333" }
  ]
}
```

### 9.6 Market Depth Data

```
GET /api/terminal/depth/:token
```

**Query Parameters:** `exchange` (required)

**Response:**

```json
{
  "status": "success",
  "data": {
    "token": "26000",
    "symbol": "NIFTY",
    "ltp": 22450.50,
    "bids": [
      { "price": 22450.00, "quantity": 1500, "orders": 45 },
      { "price": 22449.50, "quantity": 2200, "orders": 67 },
      { "price": 22449.00, "quantity": 1800, "orders": 52 },
      { "price": 22448.50, "quantity": 3100, "orders": 89 },
      { "price": 22448.00, "quantity": 2700, "orders": 73 }
    ],
    "asks": [
      { "price": 22451.00, "quantity": 1300, "orders": 38 },
      { "price": 22451.50, "quantity": 1900, "orders": 55 },
      { "price": 22452.00, "quantity": 2400, "orders": 61 },
      { "price": 22452.50, "quantity": 2000, "orders": 48 },
      { "price": 22453.00, "quantity": 3500, "orders": 92 }
    ],
    "total_bid_qty": 11300,
    "total_ask_qty": 11100,
    "spread": 1.00,
    "spread_pct": 0.0045
  }
}
```

---

## 10. Non-Functional Requirements

### FR-TT-080: Performance

- The order entry form SHALL respond to user input within 50ms
- WebSocket tick updates SHALL be processed and reflected in the UI within 100ms of receipt
- Order placement round-trip (submit to confirmation/rejection) SHALL complete within 2 seconds under normal network conditions
- Chart rendering SHALL maintain 30fps or higher during live candle updates
- The terminal SHALL handle at least 10 tick updates per second per instrument without UI lag

### FR-TT-081: Error Handling

- If the WebSocket connection drops, the terminal SHALL display a "Disconnected" banner at the top and attempt automatic reconnection every 5 seconds
- If the broker API is unreachable, order placement SHALL fail gracefully with a clear error message; no silent failures
- All API errors SHALL be caught and displayed to the user; no unhandled promise rejections in the frontend

### FR-TT-082: Accessibility

- All interactive elements SHALL be keyboard-accessible
- Color coding SHALL not be the sole indicator of information (e.g., P&L SHALL show + or - sign in addition to green/red color)
- Font sizes SHALL be configurable or at minimum 14px for trading data

### FR-TT-083: Responsiveness

- The terminal is designed for desktop screens (minimum 1366x768)
- At resolutions below 1366px width, the Compact Layout SHALL be forced
- The Advanced Layout SHALL use a responsive grid that adapts panel sizes proportionally to the viewport
