# Dashboard Home Page Requirements

> **Module:** Dashboard
> **Page:** Home / Landing Page
> **Last Updated:** 2026-02-14
> **Status:** Draft
> **Priority:** P0 (Core Feature)

---

## 1. Overview

The Dashboard Home is the main landing page of the Fortune Theorem trading platform. Upon login, every user lands here. It provides a comprehensive, real-time overview of portfolio performance, active strategy statuses, recent trade activity, and market data. The page is designed for at-a-glance monitoring during live trading hours, with all critical data surfaced without requiring navigation to sub-pages.

---

## 2. Page Layout

The Dashboard Home follows a structured grid layout optimized for 1920x1080 and larger displays, with responsive breakpoints for smaller screens.

```
+------------------------------------------------------------------+
|  Header Bar: Logo | Navigation | Broker Status | Notifications   |
+------------------------------------------------------------------+
| Card 1: Total    | Card 2: Today's | Card 3: Overall | Card 4:  |
| Portfolio Value  | P&L             | P&L             | Win Rate |
+------------------------------------------------------------------+
| Active Strategies List          | Real-time P&L Curve Chart      |
| (scrollable, ~40% width)       | (interactive, ~60% width)      |
|                                 |                                |
+------------------------------------------------------------------+
| Recent Trades Feed              | Market Overview Panel          |
| (live-updating, ~50% width)    | (indices + watchlist, ~50%)    |
|                                 |                                |
+------------------------------------------------------------------+
| Quick Actions: FAB / Command Palette (Ctrl+K)                    |
+------------------------------------------------------------------+
```

---

## 3. Functional Requirements

### 3.1 Portfolio Summary Cards

The top section displays four summary cards in a horizontal row. These cards provide the most critical financial metrics at a glance.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-DASH-001** | **Total Portfolio Value Card** | Display the total portfolio value calculated as the sum of available cash balance plus the current market value of all open positions across all connected broker accounts. Show the absolute day change in rupees (e.g., +₹12,345.00) and the percentage day change (e.g., +1.23%) directly below the total value. The day change compares the current portfolio value against the portfolio value at market open (9:15 AM IST). If multiple brokers are connected, aggregate values from all brokers. |
| **FR-DASH-002** | **Today's P&L Card** | Display today's combined profit and loss, calculated as the sum of realized P&L (from closed trades today) plus unrealized P&L (from currently open positions marked to market). Color-code the entire card: green background tint when P&L is positive, red background tint when P&L is negative, neutral/gray when zero. Show the breakdown tooltip on hover: "Realized: ₹X, Unrealized: ₹Y". Reset to zero at market open each day. |
| **FR-DASH-003** | **Overall P&L Card** | Display the all-time cumulative P&L since the user's first trade on the platform. This is the sum of all realized P&L from closed trades across the account's lifetime plus the current unrealized P&L of open positions. Show the overall return percentage calculated against the total capital deployed. Include a small trend arrow indicator (up/down) comparing to the previous trading day's overall P&L. |
| **FR-DASH-004** | **Win Rate Card** | Display the win rate as a percentage of profitable trades. By default, show today's win rate. Include a configurable period selector dropdown (Today, This Week, This Month, All Time). Win rate formula: (Number of trades with positive P&L / Total number of closed trades) * 100. Show the absolute counts below: "15 wins / 20 trades". Trades with zero P&L (breakeven) are excluded from both numerator and denominator. |
| **FR-DASH-005** | **Indian Number System Formatting** | All monetary values across the entire Dashboard page must be formatted in the Indian numbering system using the rupee symbol. Format: ₹1,23,456.78 (lakhs and crores separators). Specifically: no separator below 1,000; comma after thousands (1,000); comma after lakhs (1,00,000); comma after crores (1,00,00,000). Negative values displayed as -₹1,23,456.78 with red color. Percentages use standard formatting with two decimal places (e.g., 12.34%). |
| **FR-DASH-006** | **Real-Time Card Updates via WebSocket** | All four portfolio summary cards must update in real-time via WebSocket connections. When a new tick is received for any instrument in the portfolio, recalculate the affected values (portfolio value, unrealized P&L) and update the card immediately without page refresh. Implement optimistic UI updates with a subtle fade animation on value change. If the WebSocket connection drops, show a "stale data" indicator on each card with the timestamp of the last update. Reconnect automatically with exponential backoff. |
| **FR-DASH-007** | **Card Loading States** | Each card must display a skeleton loading animation (pulsing placeholder) while initial data is being fetched on page load. If data fails to load after 10 seconds, show an error state with a "Retry" button. Cards should render independently so that one card's data failure does not block the others. |
| **FR-DASH-008** | **Card Click Navigation** | Clicking on any portfolio summary card navigates to the relevant detailed view. Total Portfolio Value card navigates to the PnL Analytics page. Today's P&L card navigates to Trade Monitor filtered to today. Overall P&L card navigates to PnL Analytics with all-time view. Win Rate card navigates to PnL Analytics with trade statistics tab. |

### 3.2 Active Strategies Section

The middle-left section displays a scrollable list of all user strategies and their current operational status.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-DASH-010** | **Strategy List Display** | Display a scrollable list of all strategies belonging to the user, regardless of their current status. Each strategy occupies a single row in the list. Sort by: running live strategies first, then paper trading, then stopped, then errored. Within each group, sort alphabetically by name. Show a count badge at the top: "5 strategies (2 live, 1 paper, 2 stopped)". |
| **FR-DASH-011** | **Per-Strategy Information Row** | Each strategy row must display the following fields in a compact layout: (1) Strategy name as the primary label, (2) Mode badge: "LIVE" (green), "PAPER" (blue), "STOPPED" (gray), (3) Bound instrument symbol (e.g., "NIFTY 24FEB FUT"), (4) Today's P&L for that strategy in rupees (green/red colored), (5) Current open position if any (e.g., "Long 50 @ ₹21,500.00" or "No Position"), (6) Running duration (e.g., "Running for 2h 15m"). |
| **FR-DASH-012** | **Status Indicators** | Each strategy row must have a status dot indicator on the left side. Green pulsing/animated dot: strategy is running in LIVE mode and actively processing ticks. Blue solid dot: strategy is running in PAPER TRADE mode. Gray solid dot: strategy is STOPPED (not running). Red pulsing dot: strategy encountered an ERROR and stopped unexpectedly. Yellow dot: strategy is in STARTING state (initializing). The pulsing animation should be subtle (opacity oscillation between 0.4 and 1.0, 2-second cycle). |
| **FR-DASH-013** | **Quick Actions Per Strategy** | Each strategy row must have quick action buttons that appear on hover (or always visible on touch devices). Available actions: (1) "Start" button (visible when stopped): starts the strategy in its last-used mode, (2) "Stop" button (visible when running): stops the strategy with confirmation, (3) "Monitor" button (always visible): navigates to the Trade Monitor page filtered to this strategy, (4) "Edit" button (visible when stopped): opens the strategy in the Strategy Builder. Disable Start/Stop during state transitions and show a spinner. |
| **FR-DASH-014** | **New Strategy Button** | Display a prominent "New Strategy" button at the top of the strategies section. Clicking it navigates to the Strategy Builder page with a blank canvas. The button should use a "+" icon and primary action color. Additionally, if the user has zero strategies, show an empty state illustration with text: "No strategies yet. Create your first strategy to get started." with a large call-to-action button. |
| **FR-DASH-015** | **Strategy Count Limit Warning** | If the user has more than 10 active (running) strategies simultaneously, display a warning message: "Running many strategies simultaneously may impact performance. Consider stopping unused strategies." This is a soft warning only and does not block the user. |
| **FR-DASH-016** | **Strategy Error Details** | When a strategy is in ERROR state (red dot), hovering over the status dot shows a tooltip with the error message and timestamp. Clicking the strategy row when in error state opens a dialog showing the full error stack trace and a "Restart" button. Log all strategy errors to the `strategy_logs` table. |

### 3.3 Real-Time P&L Curve

The middle-right section displays an interactive chart showing portfolio value or P&L over time.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-DASH-020** | **Intraday P&L Line Chart** | Render a line chart using Recharts library showing the portfolio P&L (or portfolio value) over the current trading day. The chart area should fill the available space (~60% of middle row width, minimum 500px wide, 300px tall). Use anti-aliased smooth lines with a gradient fill below the line (green gradient when P&L positive, red gradient when negative). The line thickness should be 2px. Include a horizontal zero line (dashed) for P&L mode. |
| **FR-DASH-021** | **Axis Configuration** | X-axis: display time from 9:15 AM to 3:30 PM IST (Indian market hours) with tick marks at 30-minute intervals. Format: "9:15", "9:45", "10:15", etc. Y-axis: P&L in rupees (Indian format) or portfolio value depending on toggle. Y-axis should auto-scale with 10% padding above and below the data range. Show grid lines (light gray, dashed) for both axes. During pre-market (9:00-9:15 AM), show a shaded region indicating pre-open session. |
| **FR-DASH-022** | **P&L View Toggle** | Provide a toggle control above the chart with options: (1) "Combined P&L" — single line showing total portfolio P&L, (2) "Per Strategy" — multiple colored lines, one per active strategy, with a legend showing strategy names and colors. When in per-strategy mode, hovering over a line highlights that line and dims others. The legend should be interactive: clicking a strategy name toggles its visibility on the chart. |
| **FR-DASH-023** | **Real-Time Chart Updates** | The chart must update with new data points approximately every 5 seconds. Data source: recalculate portfolio P&L from the latest tick data received via WebSocket. New data points should animate smoothly onto the chart (line extends to new point). Buffer incoming ticks and batch-update the chart to avoid excessive re-renders. If WebSocket is disconnected, stop extending the line and show a gap indicator. |
| **FR-DASH-024** | **Historical Period Selector** | Provide a period selector control (tabs or dropdown) above the chart to switch between time views: (1) "Today" — intraday view as described above (default), (2) "1 Week" — daily closing P&L for the last 5 trading days, (3) "1 Month" — daily closing P&L for the last ~22 trading days, (4) "3 Months" — daily closing P&L, (5) "All Time" — daily closing P&L since inception. For non-intraday views, X-axis shows dates and the data comes from the `daily_pnl` materialized view or aggregated from `trade_history`. |
| **FR-DASH-025** | **Chart Tooltip** | On mouse hover over any point on the chart, display a tooltip showing: timestamp, P&L value (in rupees), portfolio value, and (if per-strategy mode) strategy name. The tooltip should follow the cursor smoothly and disappear when the mouse leaves the chart area. On touch devices, tap-and-hold to show tooltip. |
| **FR-DASH-026** | **Chart Crosshair** | Display a vertical crosshair line that follows the mouse cursor horizontally across the chart. The crosshair snaps to the nearest data point. Show the corresponding time value on the X-axis where the crosshair intersects. |
| **FR-DASH-027** | **Empty State** | If there is no trading data for the selected period (e.g., new user or no trades today), display a message centered in the chart area: "No trading data yet. Start a strategy to see your P&L curve here." with a subtle illustration. |

### 3.4 Recent Trades Feed

The bottom-left section displays a live-updating feed of the most recent trades executed by the platform.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-DASH-030** | **Trade Feed Display** | Display a scrollable, live-updating list showing the last 20 trades executed across all strategies. Newest trades appear at the top with a slide-in animation. Each trade is a compact row. The feed auto-scrolls to show new trades unless the user has manually scrolled up (in which case, show a "New trades" badge at the top to jump to latest). |
| **FR-DASH-031** | **Per-Trade Information** | Each trade row must display: (1) Timestamp in HH:MM:SS format, (2) Instrument symbol (e.g., "NIFTY24FEB23500CE"), (3) Side indicator: "B" for buy (green badge) or "S" for sell (red badge), (4) Quantity traded, (5) Execution price in rupees, (6) P&L if this trade closed a position (green/red colored, in rupees), (7) Strategy name that generated this trade (small label). If the trade is an entry (opening a position), the P&L column shows "—" instead of a value. |
| **FR-DASH-032** | **Color Coding** | Apply consistent color coding to trade rows: trades that closed a position with positive P&L get a subtle green background tint on the entire row; trades that closed with negative P&L get a subtle red background tint. Entry trades (no P&L yet) have no background tint. The side badge (B/S) always uses green for buy and red for sell regardless of P&L. |
| **FR-DASH-033** | **Trade Click Navigation** | Clicking on any trade row navigates to the Trade Monitor page with that specific trade selected and highlighted. The Trade Monitor should show the full context: the strategy that generated it, the entry/exit pair, and the order details. Pass the trade ID as a URL parameter: `/trade-monitor?tradeId={id}`. |
| **FR-DASH-034** | **Paper Trade Distinction** | Paper trades must be visually distinguishable from live trades. Display a "PAPER" badge next to the strategy name for paper trades. Apply a dashed left border (instead of solid) on paper trade rows. Use slightly muted colors for paper trade text. Provide a toggle filter at the top of the feed: "All Trades" / "Live Only" / "Paper Only". |
| **FR-DASH-035** | **Empty State** | If no trades have been executed today, display: "No trades executed today. Your trades will appear here as strategies execute orders." with a clock icon. |
| **FR-DASH-036** | **Trade Feed WebSocket** | New trades are pushed to the feed in real-time via WebSocket events. When the backend executes a trade (via order update from broker), it emits a `trade_executed` event. The frontend listens for this event and prepends the trade to the feed. No polling required. |

### 3.5 Market Overview

The bottom-right section provides a quick view of major market indices and the user's watchlist.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-DASH-040** | **Index Strip** | Display a horizontal strip showing four key Indian market indices: NIFTY 50, BANK NIFTY, SENSEX, and INDIA VIX. For each index, show: (1) Index name, (2) Current value (live), (3) Day change in points (e.g., +125.50), (4) Day change percentage (e.g., +0.57%), (5) Color: green text for positive change, red for negative. Values update in real-time via WebSocket tick subscription to index instruments. |
| **FR-DASH-041** | **Mini Sparkline Charts** | Below each index value in the strip, render a small sparkline chart (approximately 80px wide, 30px tall) showing the index value movement over the last 1 hour. The sparkline uses a thin line (1px) colored green or red based on overall direction. No axis labels or tooltips on sparklines (they are purely visual). Data source: 1-minute candle data for the index from the WebSocket feed, buffered locally. |
| **FR-DASH-042** | **Watchlist Display** | Below the index strip, display the user's default watchlist items in a compact table. Columns: Symbol, LTP (Last Traded Price), Change (absolute), Change %, Volume. All values update in real-time via WebSocket. LTP and change are color-coded green/red based on direction. Limit display to 10 items with a "View All" link that navigates to the Market Data/Research page. If the user has no watchlist items, show: "Add instruments to your watchlist" with a link to the Market Data page. |
| **FR-DASH-043** | **Quick Action: Open Terminal** | Each watchlist row must have a small "Terminal" icon button on hover. Clicking it opens the Trading Terminal page pre-filled with that instrument. This allows the user to quickly place manual orders on a watchlist instrument without navigating through multiple pages. |
| **FR-DASH-044** | **Market Status Indicator** | Display a prominent market status badge in the Market Overview section header. Statuses: (1) "Pre-Open" (yellow badge, 9:00-9:15 AM), (2) "Market Open" (green badge, 9:15 AM-3:30 PM), (3) "Market Closed" (gray badge, after 3:30 PM and before 9:00 AM), (4) "Holiday" (orange badge, on exchange holidays). The status must auto-update based on the current IST time and a holiday calendar (stored in configuration). |
| **FR-DASH-045** | **Index Click Navigation** | Clicking on any index in the strip opens the Market Data/Research page filtered to that index, showing its full chart, option chain (if applicable), and related instruments. |

### 3.6 Broker Connection Status

The header bar displays real-time connection status for all integrated brokers.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-DASH-050** | **Zerodha Connection Status** | Display in the header bar a Zerodha status indicator showing one of: (1) "Connected" (green dot + text): active session, API token valid, WebSocket connected, (2) "Disconnected" (red dot + text): API token expired or WebSocket dropped, (3) "Expired" (orange dot + text): session token expired and needs re-authentication. The status is determined by periodically pinging the Zerodha API (every 60 seconds) and monitoring the WebSocket connection state. |
| **FR-DASH-051** | **Flattrade Connection Status** | Display in the header bar a Flattrade status indicator with the same states and behavior as the Zerodha indicator (Connected/Disconnected/Expired). Flattrade uses its own API token and WebSocket connection, so its status is independent of Zerodha. Both indicators are always visible if the user has configured both brokers. If a broker is not configured, show "Not Configured" (gray) with a "Setup" link. |
| **FR-DASH-052** | **Status Click Navigation** | Clicking on either broker status indicator navigates to the Settings page, specifically to the Broker Connections tab. If the status is "Expired" or "Disconnected", the Settings page should highlight the relevant broker section and show a "Re-Login" or "Reconnect" button prominently. |
| **FR-DASH-053** | **Disconnection Banner** | If any connected broker's session is disconnected or expired, display a prominent, non-dismissible banner at the top of the Dashboard (below the header). Banner text: "Zerodha connection lost. Live trading is paused. [Reconnect Now]". The banner should be red/orange colored to attract attention. The "Reconnect Now" button attempts automatic reconnection first; if that fails, navigates to Settings. The banner disappears automatically when the connection is restored. |
| **FR-DASH-054** | **Connection Recovery** | When a broker WebSocket disconnects unexpectedly, the system must attempt automatic reconnection with exponential backoff (1s, 2s, 4s, 8s, max 30s). During reconnection attempts, the status indicator shows "Reconnecting..." with a spinning icon. After 5 failed attempts, stop auto-reconnecting and prompt the user with the banner. Log all connection/disconnection events to `system_logs`. |

### 3.7 Quick Actions

Global shortcuts and quick action mechanisms accessible from the Dashboard.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-DASH-060** | **Command Palette / Quick Actions** | Implement a command palette accessible via Ctrl+K (or Cmd+K on Mac) from any page in the application. The palette is a modal overlay with a search input at the top. Available commands: (1) "New Strategy" — navigate to Strategy Builder, (2) "Run Backtest" — navigate to Backtest page, (3) "Open Terminal" — navigate to Trading Terminal, (4) "Open AI Assistant" — navigate to AI Assistant page, (5) "Go to Dashboard" — navigate to Dashboard, (6) "Go to Trade Monitor" — navigate to Trade Monitor, (7) "Go to Settings" — navigate to Settings. Filter commands as the user types. Select with Enter, navigate with arrow keys. Also accessible via a floating action button (FAB) in the bottom-right corner of the Dashboard with a "+" icon that expands to show the same actions. |
| **FR-DASH-061** | **Dashboard Keyboard Shortcut** | The keyboard shortcut Ctrl+D (or Cmd+D on Mac) must navigate the user to the Dashboard Home page from any page in the application. If the user is already on the Dashboard, this shortcut has no effect. This shortcut should be registered globally at the application shell level. Display a keyboard shortcut hint in the navigation sidebar next to "Dashboard". |
| **FR-DASH-062** | **Notification Bell** | Display a notification bell icon in the header bar. Clicking it opens a dropdown with recent notifications: strategy errors, trade executions, broker disconnections, system alerts. Unread notifications show a red badge count on the bell icon. Each notification is timestamped and clickable (navigates to relevant page). Maximum 50 notifications stored; older ones are archived. |

### 3.8 Data Refresh & Real-Time Behavior

Requirements governing how data flows to the Dashboard in real-time.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-DASH-070** | **Portfolio Data Real-Time Updates** | Portfolio values (total value, P&L) must update in real-time via WebSocket. The frontend subscribes to tick data for all instruments held in the portfolio. On each tick, recalculate: position market value = quantity * LTP, unrealized P&L = (LTP - entry_price) * quantity, total portfolio value = cash + sum(position market values). Debounce recalculations to at most once per 500ms to prevent excessive CPU usage. |
| **FR-DASH-071** | **Strategy Status Real-Time Updates** | The strategy list must reflect status changes in real-time. The backend emits WebSocket events: `strategy_started`, `strategy_stopped`, `strategy_error`, `strategy_position_update`. The frontend listens for these events and updates the corresponding strategy row immediately. No polling. Event payload includes: strategy_id, new_status, error_message (if error), position details (if position update). |
| **FR-DASH-072** | **Market Index Live Updates** | The frontend subscribes to WebSocket tick streams for NIFTY 50, BANK NIFTY, SENSEX, and INDIA VIX index instruments. On each tick, update the index values, change calculations, and sparkline chart data. Subscription is established on Dashboard mount and torn down on unmount (or maintained if the app uses persistent subscriptions). |
| **FR-DASH-073** | **Trade Execution Push Events** | When any strategy executes a trade (order filled at broker), the backend emits a `trade_executed` WebSocket event containing the full trade details (instrument, side, quantity, price, P&L, strategy name, mode). The Dashboard's Recent Trades Feed listens for this event and immediately prepends the new trade to the feed. Simultaneously, the portfolio summary cards are recalculated to reflect the trade's impact. |
| **FR-DASH-074** | **Fallback Polling** | If WebSocket connection is unavailable or degraded, fall back to HTTP polling every 5 seconds for portfolio data and every 10 seconds for strategy statuses. Display a warning indicator when in fallback mode: "Real-time updates unavailable. Using periodic refresh." Resume WebSocket when connection is re-established. |
| **FR-DASH-075** | **Initial Data Load** | On page mount, fetch all Dashboard data via REST API calls (not WebSocket) to populate the initial state. Required API calls: (1) GET /api/portfolio/summary, (2) GET /api/strategies?status=all, (3) GET /api/trades/recent?limit=20, (4) GET /api/market/indices, (5) GET /api/watchlist/default. All calls execute in parallel (Promise.all). After initial load, switch to WebSocket for real-time updates. Show skeleton loading state for each section until its data loads. |

### 3.9 Responsive Design

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-DASH-080** | **Desktop Layout (>=1280px)** | Full grid layout as described in Section 2. Four cards in a row, two-column middle section, two-column bottom section. |
| **FR-DASH-081** | **Tablet Layout (768px-1279px)** | Portfolio cards: 2x2 grid. Middle section: strategies and chart stack vertically. Bottom section: trades and market stacked vertically. All sections full width. |
| **FR-DASH-082** | **Mobile Layout (<768px)** | All sections stack vertically in single column. Portfolio cards: horizontal scroll or 2x2 grid. Charts reduced in height. Market overview shows index strip only (watchlist collapsed behind "Show Watchlist" button). The primary use case is monitoring, not trading, on mobile. |

---

## 4. Non-Functional Requirements

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **NFR-DASH-001** | **Page Load Performance** | Dashboard must reach First Contentful Paint (FCP) within 1.5 seconds and full interactive state within 3 seconds on a standard broadband connection. Use code splitting to lazy-load chart libraries. |
| **NFR-DASH-002** | **Memory Usage** | Dashboard page must not exceed 150MB browser memory usage even with real-time updates running for the full trading day (6+ hours). Implement data windowing for sparklines and trade feeds to prevent memory leaks. |
| **NFR-DASH-003** | **Accessibility** | All interactive elements must be keyboard navigable. ARIA labels on status indicators and charts. Color coding must not be the sole indicator (use icons/text alongside colors for red/green differentiation). |
| **NFR-DASH-004** | **Browser Support** | Chrome 90+, Firefox 90+, Edge 90+, Safari 15+. WebSocket support required. |

---

## 5. Dependencies

| Dependency | Description |
|------------|-------------|
| WebSocket Service | Real-time data delivery for ticks, trade events, strategy status |
| Portfolio API | REST endpoint for initial portfolio summary data |
| Strategy Engine | Backend service managing strategy lifecycle and emitting events |
| Broker Integration | Zerodha and Flattrade API connections for live data |
| Market Data Service | Index and watchlist tick data subscriptions |
| Recharts Library | Charting library for P&L curve and sparklines |

---

## 6. Open Questions

1. Should the Dashboard support user-customizable layouts (drag-and-drop widget rearrangement)?
2. Should there be a "dark mode" toggle or is dark mode the default theme?
3. What is the maximum number of strategies a user can run simultaneously?
4. Should portfolio value include funds across both brokers or only the active broker?
