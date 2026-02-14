# Market Status & System Health Requirements

> **Module:** Market Status & System Health
> **Page:** Combined Status Dashboard
> **Last Updated:** 2026-02-14
> **Status:** Draft
> **Priority:** P1 (Essential Infrastructure)

---

## 1. Overview

The Market Status & System Health page is a unified, one-stop diagnostic and monitoring page designed to answer the question: "Is everything working?" before and during trading. It combines real-time market phase information (pre-open, open, closed, holiday), live index data, sector performance, and FII/DII activity with comprehensive system health monitoring covering broker connections, WebSocket feeds, database status, and server resources.

This page serves as the first checkpoint a trader visits before starting strategies, and as a diagnostic tool when something appears wrong. Every system component that could affect trading is surfaced here with clear, color-coded health indicators.

---

## 2. Page Layout

The page is divided into two primary sections — Market Status (left/top) and System Health (right/bottom) — with a persistent Status Summary Bar at the top.

```
+------------------------------------------------------------------+
|  Status Summary Bar: [Green/Amber/Red] All Systems Operational    |
+------------------------------------------------------------------+
|                                                                    |
|  MARKET STATUS SECTION                                             |
|  +------------------------------------------------------------+  |
|  |  Market Phase Indicator (large, centered)                    |  |
|  |  "Market Open" — Closes in 2h 15m                           |  |
|  +------------------------------------------------------------+  |
|  |  Index Cards Row                                             |  |
|  |  [NIFTY 50] [BANK NIFTY] [FINNIFTY] [SENSEX] [INDIA VIX]   |  |
|  +------------------------------------------------------------+  |
|  |  Advance/Decline Bar          |  Sector Heatmap             |  |
|  |  (NIFTY 50 breadth)           |  (sized by cap, colored by  |  |
|  |                               |   day change %)              |  |
|  +------------------------------------------------------------+  |
|  |  FII/DII Activity Panel       |  Holiday Calendar            |  |
|  |  (today + 30-day trend)       |  (upcoming holidays)         |  |
|  +------------------------------------------------------------+  |
|                                                                    |
|  SYSTEM HEALTH SECTION                                             |
|  +------------------------------------------------------------+  |
|  |  [Zerodha Status Card]   |   [Flattrade Status Card]        |  |
|  +------------------------------------------------------------+  |
|  |  [WebSocket Health]      |   [Database Health]               |  |
|  +------------------------------------------------------------+  |
|  |  [System Resources]      |   [Exchange Messages Feed]        |  |
|  +------------------------------------------------------------+  |
|                                                                    |
+------------------------------------------------------------------+
```

---

## 3. Functional Requirements — Market Status Section

### 3.1 Market Phase Indicator

A large, prominent, centrally-positioned indicator that immediately communicates the current state of the Indian equity market.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-001** | **Market Phase Display** | Display a large, prominent indicator at the top of the Market Status section showing the current market phase. The indicator must occupy significant visual space (minimum 200px height) and be instantly readable. The indicator consists of three elements: (1) a colored status badge/pill, (2) a descriptive phase label, and (3) a contextual sub-label. The phases and their visual treatments are as follows: **Pre-Open** (9:00 AM - 9:08 AM IST): Amber/yellow background indicator with text "Pre-Open Auction" and sub-label "Order collection in progress". **Pre-Open Order Matching** (9:08 AM - 9:12 AM IST): Amber/yellow indicator with text "Pre-Open Order Matching" and sub-label "Equilibrium price discovery". **Buffer Period** (9:12 AM - 9:15 AM IST): Amber/yellow indicator with text "Buffer Period" and sub-label "Transitioning to continuous trading". **Market Open** (9:15 AM - 3:30 PM IST): Green indicator with text "Market Open" and a live countdown timer sub-label showing time remaining until market close (e.g., "Closes in 2h 15m 30s"). **Closing Session** (3:30 PM - 3:40 PM IST): Amber/yellow indicator with text "Closing Session" and sub-label "Closing price determination". **Market Closed** (3:40 PM - 9:00 AM IST next trading day): Gray indicator with text "Market Closed" and sub-label showing countdown to next market open (e.g., "Opens in 17h 35m"). **Market Holiday**: Red indicator with text "Market Holiday" and sub-label showing the holiday name (e.g., "Republic Day"). The phase must auto-transition in real-time as the clock crosses each boundary. Use smooth CSS transitions when switching between phases. |
| **FR-MS-002** | **Countdown Timer** | Display a live countdown timer as part of the market phase indicator that shows the time remaining until the next phase change. The timer must update every second with a smooth digit transition animation. During Market Open phase, show: "Market closes in Xh Ym Zs". During Market Closed phase, show: "Market opens in Xh Ym Zs" (accounting for weekends and holidays — skip to the next actual trading day). During Pre-Open, Buffer, and Closing Session phases, show the countdown to the end of that specific sub-phase. The countdown must account for IST timezone regardless of the user's local timezone. If the user's system clock is significantly skewed (>30 seconds from server time), display a warning: "System clock may be inaccurate. Showing server time." |
| **FR-MS-003** | **Next Trading Day Display** | When the market is closed (after hours, weekends, or holidays), prominently display the next trading date and time. Format: "Next trading session: Monday, 17 February 2026 at 9:00 AM IST". If the next day is a holiday, skip to the following trading day. The calculation must reference the holiday calendar maintained in settings (see FR-MS-040 through FR-MS-043). On Fridays after market close, the display should show Monday (or the next non-holiday weekday). During extended holiday periods (e.g., consecutive holidays), show all skipped dates with their holiday names: "Skipping: Sat 15 Feb (Weekend), Sun 16 Feb (Weekend), Mon 17 Feb (Mahashivratri)". |

### 3.2 Index Overview

Live market index cards providing an at-a-glance view of major Indian market indices.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-010** | **Live Index Cards** | Display five index cards in a horizontal row, one for each of the following indices: NIFTY 50, BANK NIFTY, NIFTY FINNIFTY, SENSEX, and INDIA VIX. Each card must be a self-contained visual unit with a minimum width of 200px. Cards should be rendered as elevated card components with subtle shadows. During market hours, data updates in real-time via WebSocket tick subscriptions to the respective index instruments. Outside market hours, display the last closing values with a "Closed" badge. If WebSocket data is unavailable, fall back to polling the REST API every 10 seconds. Each card must independently handle loading and error states. |
| **FR-MS-011** | **Index Card Data Points** | Each index card must display the following data points: (1) **Index Name** as the card header (e.g., "NIFTY 50"), (2) **Last Traded Price (LTP)** as the primary large-font value formatted in Indian number system (e.g., ₹22,456.75), (3) **Absolute Change** in rupees/points with directional arrow icon (e.g., "+125.50" or "-89.30"), (4) **Percentage Change** (e.g., "+0.57%" or "-0.40%"), color-coded green for positive and red for negative, (5) **Day High** and **Day Low** displayed as a compact range (e.g., "H: 22,510 / L: 22,380"), (6) **52-Week High** and **52-Week Low** displayed below the day range in smaller font, (7) **Sparkline chart** showing the index movement over the last 1 hour, rendered as a small inline chart (approximately 180px wide, 40px tall) using a thin line (1.5px) colored green or red based on overall direction. The sparkline must update with each new tick during market hours. For INDIA VIX specifically, also show the previous close value and the percentage change from previous close, as VIX interpretation differs from price indices. |
| **FR-MS-012** | **Advance/Decline Ratio** | Below the index cards row, display the advance/decline statistics specifically for the NIFTY 50 index. Show three counters: (1) **Advancing** — count of NIFTY 50 constituent stocks trading above their previous close, displayed in green (e.g., "32 Advancing"), (2) **Declining** — count of stocks trading below their previous close, displayed in red (e.g., "15 Declining"), (3) **Unchanged** — count of stocks trading at exactly their previous close, displayed in gray (e.g., "3 Unchanged"). These counters must update in real-time as constituent stock prices change. Data source: subscribe to tick data for all 50 NIFTY constituent stocks and compare each LTP against previous close. |
| **FR-MS-013** | **Market Breadth Bar** | Render a horizontal proportional bar (market breadth indicator) that visually represents the advance/decline ratio. The bar must be full-width (matching the index cards row width) with a fixed height of 12px. The green portion represents advancing stocks, the red portion represents declining stocks, and a thin gray sliver represents unchanged stocks. The proportions update in real-time as the advance/decline counts change. On hover, show a tooltip with exact counts and percentages: "32 Advancing (64%), 15 Declining (30%), 3 Unchanged (6%)". The bar must use smooth CSS transitions when proportions change (300ms ease). |

### 3.3 Sector Performance

A visual heatmap showing sector-wise performance for quick identification of market themes and rotations.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-020** | **Sector Heatmap** | Render an interactive treemap-style sector heatmap where each sector is represented as a rectangular block. Block sizing must be proportional to each sector's approximate market capitalization contribution to the broader market (e.g., Banking gets the largest block, Media gets a smaller block). Block coloring is determined by the sector's aggregate day change percentage: dark green for >2% gain, light green for 0-2% gain, light red for 0-2% loss, dark red for >2% loss. Use a continuous color gradient rather than discrete steps for more nuanced visualization. Each block displays: (1) Sector name in bold, (2) Day change percentage, (3) A small directional arrow. The heatmap must resize responsively to fill the available container width. Minimum block size of 80x60px; if screen is too narrow, switch to a vertical stacked bar layout instead of treemap. |
| **FR-MS-021** | **Sector Coverage** | The heatmap must include the following sectors with their approximate NIFTY sectoral index mappings: (1) **IT** (NIFTY IT), (2) **Banking** (NIFTY Bank), (3) **Pharma** (NIFTY Pharma), (4) **Auto** (NIFTY Auto), (5) **FMCG** (NIFTY FMCG), (6) **Metal** (NIFTY Metal), (7) **Energy** (NIFTY Energy), (8) **Realty** (NIFTY Realty), (9) **Infrastructure** (NIFTY Infra), (10) **Media** (NIFTY Media). The sector data is derived from subscribing to the respective NIFTY sectoral index instruments via WebSocket. If a sectoral index is not available via the broker feed, calculate the sector performance from the constituent stocks' weighted average change. The list of sectors and their constituent stocks must be configurable in the application settings. |
| **FR-MS-022** | **Sector Drill-Down** | Clicking on any sector block in the heatmap must expand an inline panel (or modal) showing the constituent stocks of that sector. The constituent list must display: (1) Stock symbol, (2) LTP, (3) Day change (absolute and percentage), (4) Day high/low, (5) Volume. Sort constituents by day change percentage (best performers first). Provide a toggle to switch sorting: "By Change" / "By Market Cap" / "By Volume". Each stock row must be clickable and navigate to the Trading Terminal page pre-filled with that instrument. Include a "Close" button or click-outside-to-dismiss behavior to collapse the drill-down panel. |

### 3.4 FII/DII Activity

Foreign Institutional Investor and Domestic Institutional Investor flow data providing insight into institutional market sentiment.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-030** | **Today's FII/DII Data** | Display today's provisional FII (Foreign Institutional Investor) and DII (Domestic Institutional Investor) buy and sell data. Show as a compact two-row card: Row 1 — FII: Buy Value, Sell Value, Net Value (green if positive/buying, red if negative/selling). Row 2 — DII: Buy Value, Sell Value, Net Value (same color logic). All values in Indian number system with crore denomination (e.g., "₹2,345.67 Cr"). Data source: if available from exchange broadcast messages via the Flattrade ExchMsg API, parse and display. If not available from API, show "Data not yet available — typically published after 6:00 PM" with a "Refresh" button. Mark the data as "Provisional" with a small label if it is intraday provisional data, and "Final" once end-of-day data is published. |
| **FR-MS-031** | **Net Flow Summary** | Display a prominent summary showing the net FII flow and net DII flow for the current trading day. Net flow = Buy Value - Sell Value. Render as two large value displays side by side: "FII Net: +₹1,234.56 Cr" (green) and "DII Net: -₹567.89 Cr" (red). Below each net value, show a small contextual label: "Bought ₹X Cr, Sold ₹Y Cr". Include directional arrow icons (up arrow for net buying, down arrow for net selling). If both FII and DII are net buyers, show a bullish sentiment label. If both are net sellers, show a bearish sentiment label. If they diverge, show "Mixed signals". |
| **FR-MS-032** | **Historical FII/DII Trend Chart** | Render a dual-axis bar chart showing FII and DII net flows for the last 30 trading days. X-axis: dates. Y-axis: net flow value in crores. FII bars in blue, DII bars in orange. Positive bars extend upward (net buying), negative bars extend downward (net selling). Include a cumulative line overlay showing running total of FII and DII net flows over the 30-day period. The chart must support: (1) hover tooltip showing exact values for that date, (2) zoom/pan for exploring specific date ranges, (3) period selector: 10 days, 30 days, 60 days, 90 days. Data source: historical FII/DII data stored in the database (must be collected daily by a background job that fetches and persists exchange data). If historical data is not yet available, show empty state: "Historical FII/DII data will accumulate over time as the system collects daily exchange data." |

### 3.5 Trading Holiday Calendar

A reference calendar showing all NSE trading holidays for the current year, enabling traders to plan around non-trading days.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-040** | **Holiday List Display** | Display a complete list of NSE trading holidays for the current calendar year (2026) in a clean table format. Columns: (1) **Date** — formatted as "Monday, 26 January 2026", (2) **Holiday Name** — e.g., "Republic Day", (3) **Day of Week**, (4) **Status** — "Upcoming" (amber badge) for future holidays, "Passed" (gray badge, strikethrough text) for holidays already elapsed. Sort holidays chronologically with the nearest upcoming holiday at the top of the visible area (auto-scroll to it). Show total count: "X holidays this year (Y remaining)". |
| **FR-MS-041** | **Upcoming Holiday Highlight** | The next upcoming holiday must be visually highlighted with a distinct background color (e.g., light amber) and a countdown badge: "In X days" (e.g., "In 3 days"). If the next holiday is tomorrow, show a more prominent alert: "Market closed tomorrow — {Holiday Name}". If today is a holiday, the entire holiday row pulses gently with a "TODAY" badge. This highlight must be visible without scrolling — if the next holiday is far down the list, pin it to the top as a separate "Next Holiday" card above the full list. |
| **FR-MS-042** | **Editable Holiday Calendar** | The holiday calendar data must be user-editable through the application Settings page. Users can: (1) Add a new holiday (date + name), (2) Remove a holiday (e.g., if NSE announces a previously scheduled holiday is now a trading day), (3) Edit a holiday name or date. Changes are persisted to the database and immediately reflected on the Market Status page. Provide a "Reset to NSE Default" button that reloads the official NSE holiday list for the current year. The default holiday list is seeded during application setup and can be updated by the user at any time. Validation: prevent duplicate dates, require both date and name fields, prevent adding holidays in the past. |
| **FR-MS-043** | **Special Trading Sessions** | Mark special trading sessions distinctly in the calendar: (1) **Muhurat Trading** (Diwali): marked with a special gold/festive icon and label "Muhurat Trading Session — Evening". Show the specific timing (typically 6:15 PM - 7:15 PM IST) as Muhurat trading has non-standard hours. (2) **Special Saturday Sessions**: if NSE announces a Saturday trading session (rare), mark it with a blue "Special Session" badge. The market phase indicator (FR-MS-001) must correctly handle Muhurat trading hours — showing "Market Open" during the Muhurat window even though it is outside regular hours. All special sessions must be configurable via the holiday calendar editor. |

---

## 4. Functional Requirements — System Health Section

### 4.1 Broker Connection Status

Detailed connection health cards for each integrated broker, providing more depth than the header bar status indicators.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-050** | **Zerodha Status Card** | Display a comprehensive Zerodha connection health card showing the following metrics: (1) **Connection State** — a large status badge showing one of: "Connected" (green), "Disconnected" (red), "Token Expired" (amber), "Not Configured" (gray). (2) **Enctoken Status** — last refreshed timestamp (e.g., "Refreshed: 14 Feb 2026, 8:45 AM"), estimated expiry time (enctoken typically expires at midnight or after ~24 hours), and a progress bar showing token lifetime remaining. (3) **WebSocket Status** — connected/disconnected badge, number of instruments currently subscribed (e.g., "245 / 3,000 instruments"), timestamp of the last tick received (e.g., "Last tick: 2 seconds ago"), and a green/red pulse animation indicating live data flow. (4) **API Latency** — rolling average response time of the last 10 API calls to Zerodha (e.g., "Avg latency: 145ms"), with color coding: green <200ms, amber 200-500ms, red >500ms. Show a mini sparkline of the last 10 latency measurements. (5) **Reconnect Button** — a prominent button labeled "Reconnect" that triggers a manual reconnection attempt for both the API session and WebSocket. The button should show a loading spinner during the reconnection attempt. Disable the button for 10 seconds after each click to prevent rapid re-clicks. Show success/failure toast notification after the attempt completes. |
| **FR-MS-051** | **Flattrade Status Card** | Display a comprehensive Flattrade connection health card showing the following metrics: (1) **Connection State** — a large status badge showing one of: "Connected" (green), "Disconnected" (red), "Token Expired" (amber), "Not Configured" (gray). (2) **jKey Status** — last obtained timestamp (e.g., "Obtained: 14 Feb 2026, 9:00 AM"), valid until approximately 5:00 AM the next day. Show a progress bar of token lifetime remaining. Display a warning banner when the jKey is within 2 hours of expected expiry. (3) **API Latency** — rolling average response time of the last 10 API calls to Flattrade (e.g., "Avg latency: 210ms"), with the same color-coded thresholds as Zerodha. Show mini latency sparkline. (4) **Last Successful API Call** — timestamp of the last API call that returned a successful response (e.g., "Last success: 14 Feb 2026, 2:15:30 PM"). If the last successful call was more than 5 minutes ago during market hours, show an amber warning: "No successful API calls in the last 5 minutes". (5) **Re-Login Button** — a button labeled "Re-Login" that initiates the Flattrade OAuth re-authentication flow. Clicking opens the Flattrade auth URL in a new browser tab/window. After the user completes authentication, the card auto-refreshes to show the new connection state. Include helper text below the button: "Opens Flattrade login page. Complete login to refresh your session." |

### 4.2 WebSocket Health

Detailed metrics for all WebSocket connections managed by the platform.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-060** | **Zerodha WebSocket Metrics** | Display a detailed WebSocket health panel for the Zerodha KiteConnect WebSocket with the following metrics: (1) **Connection State** — one of: CONNECTING (amber, pulsing), CONNECTED (green, steady), DISCONNECTED (red), RECONNECTING (amber, spinning icon). Show the state as both a colored badge and descriptive text. (2) **Uptime** — duration since the last successful connection was established (e.g., "Connected for 4h 23m"). Reset to zero on reconnection. (3) **Reconnection Count** — total number of reconnection events that occurred today (e.g., "Reconnected 2 times today"). If count > 5, show an amber warning: "Frequent reconnections detected — check network stability". (4) **Instruments Subscribed** — current count vs. maximum allowed (e.g., "245 / 3,000"). Show as a progress bar filled proportionally. If approaching 90% of the limit (>2,700), show an amber warning. (5) **Ticks Per Second** — current throughput rate calculated as a rolling average over the last 10 seconds (e.g., "~350 ticks/sec"). Show a small real-time throughput chart (last 60 seconds). (6) **Last Tick Timestamp** — the exact timestamp of the most recently received tick (e.g., "14 Feb 2026, 2:15:30.456 PM"). If the last tick is more than 5 seconds old during market hours, show a red warning: "No ticks received in X seconds — possible data interruption". (7) **Average Tick Latency** — calculated as the difference between the exchange timestamp embedded in the tick and the local system time when the tick was received, averaged over the last 100 ticks (e.g., "Avg latency: 45ms"). This helps detect data delivery delays. Show amber warning if latency > 500ms, red warning if > 2000ms. |
| **FR-MS-061** | **Frontend WebSocket Metrics** | Display health metrics for the internal WebSocket connection between the backend server and the frontend browser client: (1) **Connection State** — CONNECTED (green) or DISCONNECTED (red). This is the WebSocket that delivers processed data to the browser UI. (2) **Messages Per Second** — outbound message throughput from the backend to the frontend (e.g., "~25 msgs/sec"). High throughput (>100 msgs/sec) should show a note: "Consider increasing debounce interval to reduce frontend load". (3) **Connected Clients** — number of active browser tabs/sessions connected to the backend WebSocket (e.g., "2 clients connected"). Each client is a separate browser tab or device. If zero clients are connected, show: "No frontend clients connected". (4) **Message Queue Depth** — if the backend buffers messages, show the current queue depth. If depth > 1000, show amber warning: "Message backlog detected — frontend may be receiving delayed data". |

### 4.3 Database Health

Health monitoring for the TimescaleDB database that stores all historical data, candles, trades, and system state.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-070** | **Database Connection Status** | Display the TimescaleDB connection status as a prominent badge: "Connected" (green) or "Disconnected" (red). If disconnected, show the error message from the last failed connection attempt. Include a "Test Connection" button that executes a lightweight query (e.g., `SELECT 1`) and reports success/failure with response time. If the database connection pool is in use, show: "Pool: X active / Y idle / Z max connections". |
| **FR-MS-071** | **Database Response Time** | Display the current database response time measured by executing a simple ping query (`SELECT 1` or equivalent) at regular intervals. Show the latest measurement (e.g., "Response time: 3ms") with color coding: green <10ms, amber 10-50ms, red >50ms. Include a small sparkline showing the last 20 measurements to visualize trends. If response time degrades significantly (>100ms), show a warning: "Database performance degraded — consider checking server resources". |
| **FR-MS-072** | **Disk Usage Breakdown** | Display the database storage consumption broken down by category: (1) **Total Database Size** — the overall size of the TimescaleDB database (e.g., "Total: 2.4 GB"), (2) **Candles Table Size** — size of the hypertable storing OHLCV candle data (e.g., "Candles: 1.8 GB"), (3) **Other Tables Size** — combined size of all other tables (trades, strategies, settings, logs, etc.) (e.g., "Other: 600 MB"). Render as a stacked horizontal bar or pie chart showing proportions. If total disk usage exceeds a configurable threshold (e.g., 80% of allocated storage), show a red warning: "Disk usage high — consider archiving old data or expanding storage". Show growth rate: "Growing ~50 MB/day" estimated from the last 7 days of measurements. |
| **FR-MS-073** | **Candle Data Statistics** | Display aggregate statistics about the stored candle data: (1) **Total Candle Count** — total number of candle rows in the hypertable (e.g., "12,345,678 candles"), (2) **Date Range Coverage** — earliest and latest candle dates (e.g., "Coverage: 01 Jan 2024 — 14 Feb 2026"), (3) **Instruments with Data** — count of unique instruments for which candle data exists (e.g., "245 instruments"), (4) **Timeframes Stored** — list of candle timeframes available (e.g., "1m, 5m, 15m, 1h, 1d"). This helps the user understand the completeness of their historical data. |
| **FR-MS-074** | **Active Fetch Jobs** | Display the status of any currently running historical data fetch jobs: (1) **Active Jobs Count** — number of fetch jobs currently in progress (e.g., "3 active jobs"), (2) **Job Details** — for each active job, show: instrument name, timeframe, date range being fetched, progress percentage, and estimated time remaining. If no jobs are active, show: "No active fetch jobs". If a job has been running for an unusually long time (>30 minutes for intraday data), show an amber warning. Include a link to the Historical Data Management page for full job management. |
| **FR-MS-075** | **Last Backup Timestamp** | Display the timestamp of the last successful database backup (e.g., "Last backup: 14 Feb 2026, 2:00 AM"). If no backup has been recorded, show: "No backup recorded — configure automated backups in Settings". If the last backup is older than 24 hours, show an amber warning: "Last backup was more than 24 hours ago". If older than 72 hours, escalate to red warning. The backup timestamp is updated by the backup process (external script or scheduled job) writing to a status record in the database. |

### 4.4 System Resources

Lightweight server-side resource monitoring to ensure the trading platform runtime is healthy.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-080** | **Server Process Memory Usage** | Display the memory consumption of the Bun server runtime process: (1) **Heap Used** — current JavaScript heap memory usage (e.g., "Heap: 128 MB / 512 MB"), (2) **RSS (Resident Set Size)** — total memory allocated by the OS for the process (e.g., "RSS: 256 MB"), (3) **Heap Usage Percentage** — rendered as a progress bar with color coding: green <60%, amber 60-85%, red >85%. If memory usage exceeds 85% of the configured limit, show a warning: "High memory usage — consider restarting the server or investigating memory leaks". Include a trend note: "Stable" if usage is consistent over the last hour, "Increasing" if there is a sustained upward trend (potential memory leak indicator), "Decreasing" if usage has recently dropped (e.g., after garbage collection). |
| **FR-MS-081** | **Server Uptime** | Display the total uptime of the server process since it was last started (e.g., "Uptime: 3 days, 14 hours, 22 minutes"). Format as human-readable duration. If uptime is less than 5 minutes, show an amber note: "Server recently restarted". Include the server start timestamp: "Started: 11 Feb 2026, 10:00 AM". If the server has been running for more than 7 days without restart, show an informational note: "Consider periodic restarts to clear accumulated memory". |
| **FR-MS-082** | **Active Strategies Count** | Display a summary of currently active trading strategies: (1) **Live Strategies** — count of strategies running in live trading mode (e.g., "2 Live"), displayed in green, (2) **Paper Strategies** — count of strategies running in paper trading mode (e.g., "3 Paper"), displayed in blue, (3) **Total Active** — combined count (e.g., "5 Active Strategies"). If zero strategies are active, show: "No strategies currently running". This provides a quick cross-reference to confirm expected strategies are operational. Clicking on the count navigates to the Dashboard Home strategies section. |
| **FR-MS-083** | **Active WebSocket Connections** | Display the total count of active WebSocket connections managed by the server, broken down by type: (1) **Broker WebSocket** — count of active connections to broker APIs (e.g., "Zerodha: 1, Flattrade: 0"), (2) **Frontend Clients** — count of browser clients connected (e.g., "2 browser sessions"), (3) **Total Connections** — aggregate total (e.g., "3 active connections"). This helps identify connection leaks or unexpected disconnections. |

### 4.5 Exchange Messages

Display official exchange and broker messages that may contain important trading notifications, circuit filter alerts, or system announcements.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-090** | **Exchange Messages Display** | Fetch and display the latest exchange messages from the Flattrade ExchMsg API. Render messages in a scrollable feed with newest messages at the top. Each message must display: (1) **Timestamp** — when the message was received (HH:MM:SS format), (2) **Exchange** — which exchange sent the message (NSE, BSE, NFO, etc.), (3) **Message Text** — the full content of the exchange message, (4) **Priority Indicator** — visual badge for message importance. Limit the visible feed to the 50 most recent messages with a "Load More" button for older messages. If no messages are available, show: "No exchange messages received today". |
| **FR-MS-091** | **Broker Messages Display** | Fetch and display broker-level messages from the Flattrade GetBrokerMsg API in a separate sub-section or tab within the exchange messages panel. Broker messages may include: account-specific notices, margin updates, segment-specific announcements, or broker maintenance notifications. Display format is identical to exchange messages but with a distinct "Broker" source label in blue (vs. "Exchange" in amber). |
| **FR-MS-092** | **Auto-Refresh Interval** | Automatically refresh exchange and broker messages every 15 minutes during market hours (9:00 AM - 3:40 PM IST). Outside market hours, reduce refresh frequency to every 60 minutes. Each refresh must be seamless — append new messages to the existing feed without clearing the view. Show a small "Last refreshed: X minutes ago" label at the top of the messages panel. Provide a manual "Refresh Now" button for on-demand fetching. During each refresh, show a subtle loading indicator (spinning icon) without disrupting the existing message list. |
| **FR-MS-093** | **Important Message Highlighting** | Automatically identify and highlight important messages based on keyword matching. Messages containing any of the following keywords must be visually elevated with a red/amber border and bold text: "circuit", "halt", "suspension", "segment closure", "margin", "penalty", "auction", "ASM" (Additional Surveillance Measure), "GSM" (Graded Surveillance Measure), "trade-to-trade". Highlighted messages must also trigger a notification badge on the Status Summary Bar (FR-MS-100) if the user is not currently on the Market Status page. Maintain a configurable list of alert keywords in settings so users can add or remove keywords based on their needs. |

---

## 5. Status Summary Bar

A compact, always-visible status indicator that provides at-a-glance health assessment from anywhere in the application.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-100** | **Status Summary Bar** | Render a compact, horizontal status bar that appears in two locations: (1) at the top of the Market Status page as a prominent summary, and (2) in the global application header bar as a small indicator visible on every page. The status bar aggregates all health checks into a single overall status: **Healthy** (green checkmark icon + "All Systems Operational"): all brokers connected, all WebSockets connected, database connected, no warnings. **Warning** (amber triangle icon + "{N} warnings"): one or more non-critical issues detected — e.g., high API latency, high memory usage, stale data, reconnection in progress, approaching instrument subscription limit. **Critical** (red circle icon + "{N} critical issues"): one or more critical failures — e.g., broker disconnected, database unreachable, WebSocket down, token expired, no ticks received for >30 seconds during market hours. The status is computed by evaluating all individual health metrics and taking the worst status. For example, if everything is green except one amber warning, the overall status is amber. If any single metric is red, the overall status is red. The header bar version must be compact (icon + short text) while the Market Status page version can be expanded to show a brief summary of issues. |
| **FR-MS-101** | **Status Bar Navigation** | Clicking the status bar in the global header must navigate the user to the Market Status & System Health page. If the status is amber or red, the page should auto-scroll to the first section containing an issue (e.g., if the broker is disconnected, scroll to the Broker Connection Status section). Include a URL hash for direct linking: `/market-status#broker-status`, `/market-status#websocket`, `/market-status#database`, etc. The navigation should include a subtle highlight animation on the problematic card to draw the user's attention to the specific issue. |

---

## 6. Auto-Refresh & Polling Intervals

Requirements governing data freshness and the refresh cadence for each data category on the page.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-MS-110** | **Market Phase Timer** | The market phase indicator and countdown timer must update every second (1-second interval). This is a client-side timer based on the current IST time. No server polling is required for the countdown — the client calculates the phase from the clock. However, the client must sync its clock with the server on page load and every 10 minutes thereafter to prevent drift. Clock sync endpoint: `GET /api/status/market` returns server timestamp along with market phase. |
| **FR-MS-111** | **Index Data — Real-Time** | Index card data (LTP, change, high, low, sparkline) must update in real-time via WebSocket tick subscriptions. The frontend subscribes to tick streams for all five indices on page mount and receives updates as they occur (no polling interval). If the WebSocket connection is lost, fall back to polling `GET /api/status/market` every 10 seconds until the WebSocket is restored. |
| **FR-MS-112** | **Broker Status Check** | Broker connection health data must be refreshed every 60 seconds by polling `GET /api/status/brokers`. Each poll executes a lightweight health check on each broker: verify API token validity, check WebSocket state, measure API latency. If a critical status change is detected (e.g., broker transitions from connected to disconnected), the backend must push an immediate WebSocket notification rather than waiting for the next poll cycle. |
| **FR-MS-113** | **Database Health Check** | Database health metrics must be refreshed every 120 seconds (2 minutes) by polling `GET /api/status/database`. Each poll executes: connection ping, disk usage query, active job count query. Disk usage and candle statistics are heavier queries and should be cached on the backend with a 5-minute TTL to avoid unnecessary database load. |
| **FR-MS-114** | **Exchange Message Refresh** | Exchange and broker messages must auto-refresh every 15 minutes during market hours (9:00 AM - 3:40 PM IST). Outside market hours, reduce to every 60 minutes. Endpoint: `GET /api/status/exchange-messages`. On each refresh, the API returns only messages newer than the last-fetched timestamp (incremental fetch) to minimize payload size. |

---

## 7. API Endpoints

All REST API endpoints required by the Market Status & System Health page.

| Endpoint | Method | Description | Response Summary |
|----------|--------|-------------|------------------|
| `/api/status/market` | GET | Returns the current market phase, server timestamp, countdown values, and next trading session date/time. | `{ phase: "market_open", serverTime: "2026-02-14T14:15:30+05:30", nextPhaseChange: "2026-02-14T15:30:00+05:30", nextTradingDay: null, countdown: { hours: 1, minutes: 14, seconds: 30 } }` |
| `/api/status/brokers` | GET | Returns connection health for all configured brokers (Zerodha and Flattrade). Includes token status, WebSocket state, API latency, and last successful call. | `{ zerodha: { state: "connected", enctoken: { refreshedAt: "...", expiresAt: "..." }, websocket: { state: "connected", instrumentsSubscribed: 245, lastTick: "..." }, latencyMs: 145 }, flattrade: { ... } }` |
| `/api/status/websocket` | GET | Returns detailed WebSocket health metrics for all managed connections (broker WebSocket and frontend WebSocket). | `{ zerodha: { state: "CONNECTED", uptime: "4h23m", reconnections: 2, instruments: "245/3000", ticksPerSec: 350, lastTick: "...", avgLatencyMs: 45 }, frontend: { state: "CONNECTED", msgsPerSec: 25, clients: 2 } }` |
| `/api/status/database` | GET | Returns TimescaleDB health including connection status, response time, disk usage breakdown, candle statistics, active jobs, and last backup timestamp. | `{ connected: true, responseTimeMs: 3, disk: { total: "2.4GB", candles: "1.8GB", other: "600MB" }, candles: { count: 12345678, from: "2024-01-01", to: "2026-02-14", instruments: 245 }, activeJobs: 3, lastBackup: "..." }` |
| `/api/status/system` | GET | Returns server-side system resource metrics including memory usage, uptime, active strategy count, and active connections. | `{ memory: { heapUsed: 128, heapTotal: 512, rss: 256, unit: "MB" }, uptime: "3d14h22m", startedAt: "...", strategies: { live: 2, paper: 3 }, connections: { zerodhaWs: 1, flattradeWs: 0, frontendClients: 2 } }` |
| `/api/status/exchange-messages` | GET | Returns latest exchange and broker messages. Supports `?since={timestamp}` query parameter for incremental fetching. | `{ exchangeMessages: [{ timestamp: "...", exchange: "NSE", message: "...", priority: "normal" }], brokerMessages: [...], lastFetched: "..." }` |
| `/api/status/holidays` | GET | Returns the trading holiday calendar for the current year. Supports `?year={YYYY}` query parameter. | `{ year: 2026, holidays: [{ date: "2026-01-26", name: "Republic Day", dayOfWeek: "Monday", status: "passed", special: null }], nextHoliday: { date: "...", name: "...", daysUntil: 15 } }` |
| `/api/status/health` | GET | Combined lightweight health check endpoint optimized for the header status bar. Returns a single overall status and brief issue list. No heavy queries. | `{ status: "healthy", issues: [], checkedAt: "..." }` or `{ status: "warning", issues: ["High API latency on Zerodha (avg 450ms)"], checkedAt: "..." }` or `{ status: "critical", issues: ["Zerodha WebSocket disconnected", "Database response time >100ms"], checkedAt: "..." }` |

---

## 8. Non-Functional Requirements

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **NFR-MS-001** | **Page Load Performance** | The Market Status page must reach First Contentful Paint (FCP) within 2 seconds. The Status Summary Bar health check (`/api/status/health`) must respond within 500ms since it is called on every page load for the header indicator. All other status endpoints must respond within 2 seconds. Use code splitting to lazy-load the sector heatmap and FII/DII chart components. |
| **NFR-MS-002** | **Minimal System Impact** | Health check endpoints must be lightweight and must not degrade the system they are monitoring. Database health checks must use simple queries (no full table scans). Broker health checks must not consume API rate limits excessively. All polling intervals are chosen to balance freshness with system load. |
| **NFR-MS-003** | **Graceful Degradation** | If any individual section fails to load (e.g., FII/DII data unavailable, exchange messages API down), the rest of the page must still render fully. Each section handles its own loading, error, and empty states independently. Show a clear error message with a "Retry" button per section, never a full-page error. |
| **NFR-MS-004** | **Timezone Handling** | All timestamps displayed on the Market Status page must be in IST (Indian Standard Time, UTC+5:30) regardless of the user's browser timezone. The market phase calculation must always use IST. Server timestamps must be returned in ISO 8601 format with timezone offset (e.g., `2026-02-14T14:30:00+05:30`). |
| **NFR-MS-005** | **Accessibility** | All status indicators must use both color and icon/text to convey state (not color alone). Screen readers must be able to announce the current market phase, system health status, and any warnings/errors. The countdown timer must have an ARIA live region so screen readers announce significant changes (e.g., "Market closes in 1 hour"). All interactive elements must be keyboard navigable. |
| **NFR-MS-006** | **Responsive Design** | **Desktop (>=1280px):** Full two-column layout as described in Section 2. All sections visible. **Tablet (768-1279px):** Single-column stacked layout. Index cards wrap to two rows. Heatmap switches to simplified list view. **Mobile (<768px):** Status Summary Bar and Market Phase Indicator always visible. Remaining sections collapsed into expandable accordions to conserve vertical space. System Health section collapsed by default on mobile. |
| **NFR-MS-007** | **Memory Efficiency** | The page must not exceed 100MB browser memory even when left open for the full trading day (6+ hours) with all real-time updates active. Implement data windowing for sparklines (keep only last 60 data points), exchange message feeds (keep only last 100 messages in DOM), and FII/DII trend charts (limit to requested date range). Detach WebSocket subscriptions and clear intervals on page unmount. |

---

## 9. Dependencies

| Dependency | Description |
|------------|-------------|
| Broker Integration Layer | Provides API connectivity to Zerodha and Flattrade for health checks and data |
| WebSocket Infrastructure | Manages broker WebSocket connections and frontend WebSocket delivery |
| TimescaleDB | Database storing candle data, trade history, holiday calendar, and system state |
| Flattrade ExchMsg API | Source of exchange broadcast messages and broker messages |
| Flattrade GetBrokerMsg API | Source of broker-level notifications |
| Holiday Calendar (Settings) | User-configurable holiday list stored in database |
| Recharts Library | Charting library for sparklines, FII/DII trend chart, and market breadth bar |
| Server Process Metrics | Bun runtime APIs for memory usage, uptime, and connection tracking |

---

## 10. Open Questions

1. Should the FII/DII data be sourced exclusively from exchange messages, or should we integrate with an external data provider (e.g., NSE website scraping or a third-party API) for more reliable and timely data?
2. Should the Market Status page be the default landing page instead of the Dashboard when the market is closed, to provide immediate system health visibility?
3. Should broker health check pings count against the broker's API rate limits? If so, should we reduce polling frequency or use a separate health-check mechanism?
4. Should the sector heatmap weighting (block sizes) be static (predefined approximate weights) or dynamically calculated from live market cap data?
5. What is the retention policy for exchange messages — keep all messages indefinitely, or purge messages older than N days?
6. Should the Status Summary Bar in the header support desktop notifications (browser push notifications) for critical alerts, in addition to the in-app indicator?
7. Should the system support multiple holiday calendars for different exchanges (NSE, BSE, MCX) or a single unified calendar?
