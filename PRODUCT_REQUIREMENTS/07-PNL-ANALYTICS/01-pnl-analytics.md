# P&L Analytics — Requirements

## 1. Purpose

The P&L Analytics module provides comprehensive profit and loss reporting, analysis, and trade journaling for the Fortune Theorem trading platform. It is the primary tool traders use to evaluate their performance, identify strengths and weaknesses, understand the true cost of trading (including all Indian market charges), and maintain a disciplined trade journal.

**Core capabilities:**

- Track and visualize trading performance over any time period
- Break down P&L by strategy, instrument, segment, direction, time period, and product type
- Indian market charges breakdown for accurate tax reporting (ITR filing)
- Trade journal for personal notes, tagging, and review
- Paper vs live comparison for execution quality analysis
- Export capabilities for record-keeping and tax compliance

---

## 2. Time Period Selection

### FR-PNL-001: Quick Period Selectors

- The analytics dashboard must provide quick-select buttons for common time periods:
  - **Today**: Current trading day (from market open to now or market close).
  - **This Week**: Monday to current day (or Friday if viewing on weekend).
  - **This Month**: 1st of current month to current date.
  - **This Quarter**: Start of current calendar quarter to current date.
  - **This Year**: January 1st to current date.
  - **This Financial Year**: April 1st to March 31st (Indian financial year).
  - **All Time**: From the first recorded trade to the current date.
- The selected period must be visually highlighted.
- Selecting a period must trigger a re-calculation of all analytics on the page.

### FR-PNL-002: Custom Date Range Picker

- A custom date range picker must allow the user to select any arbitrary start and end date.
- The picker must:
  - Display a dual-month calendar view for easy range selection.
  - Allow manual date entry in DD/MM/YYYY format (Indian date format).
  - Validate that the start date is before the end date.
  - Validate that the end date is not in the future.
- Selecting a custom range must override any active quick selector.

### FR-PNL-003: Period Comparison

- A "Compare" toggle must enable side-by-side comparison of two time periods:
  - **This Month vs Last Month**: Current month's performance compared to the previous month.
  - **This Quarter vs Last Quarter**: Current quarter vs previous quarter.
  - **This Year vs Last Year**: Year-over-year comparison.
  - **Custom vs Custom**: Two arbitrary date ranges.
- In comparison mode:
  - All metrics must show values for both periods with a delta (absolute and percentage change).
  - Charts must overlay both periods (using different colors with a legend).
  - Positive deltas (improvement) must be shown in green; negative deltas (decline) in red.

### FR-PNL-004: Dynamic Re-calculation

- When the time period changes (via quick selector, custom range, or comparison toggle), all analytics components on the page must re-calculate and re-render.
- A loading indicator must be shown during calculation.
- The selected time period must be reflected in the URL (query parameters) so the view is shareable and bookmarkable.
- The last selected time period must be remembered across sessions (stored in local storage).

---

## 3. Summary Dashboard

### FR-PNL-010: Top-Level Metrics

The summary dashboard must display the following key performance metrics for the selected period in a prominently styled card layout:

| Metric | Calculation | Notes |
|--------|------------|-------|
| **Total P&L (INR)** | Sum of all realized and unrealized P&L | Displayed in INR with Indian number formatting |
| **Total P&L (%)** | Total P&L / Total capital deployed * 100 | Percentage return on deployed capital |
| **Realized P&L** | Sum of P&L from all closed trades | Only completed round-trip trades |
| **Unrealized P&L** | Sum of P&L from all currently open positions | Mark-to-market based on LTP |
| **Total Fees/Charges** | Sum of all brokerage, taxes, and charges | See Section 8 for breakdown |
| **Net P&L** | Total P&L - Total Fees | The true bottom-line profit/loss |
| **Win Rate** | (Winning trades / Total trades) * 100 | A "winning trade" is one with realized P&L > 0 |
| **Profit Factor** | Gross Profits / Gross Losses | Ratio of total gains to total losses; >1 is profitable |
| **Expectancy** | (Win Rate * Avg Win) - (Loss Rate * Avg Loss) | Expected P&L per trade |
| **Total Trades** | Count of completed round-trip trades | Does not include open positions |
| **Avg Trade Duration** | Average time between entry and exit | Displayed as "Xh Ym" or "X days" |
| **Max Drawdown** | Largest peak-to-trough decline | Both in INR and as a percentage |
| **Sharpe Ratio** | (Mean daily return - Risk-free rate) / Std dev of daily returns | Annualized; risk-free rate configurable (default 6% for India) |

- Each metric card must display the metric name, value, and a small trend indicator (up/down arrow with percentage change vs previous period).
- Metrics must be arranged in a responsive grid (4 columns on desktop, 2 on tablet, 1 on mobile).

### FR-PNL-011: Period-over-Period Comparison

- Below each metric value, a comparison with the equivalent previous period must be displayed.
  - Example: If "This Month" is selected, show comparison with last month.
  - Format: `+Rs.5,000 (+12%)` in green or `-Rs.2,000 (-8%)` in red.
- If comparison data is unavailable (e.g., first month of trading), display "N/A" or "No prior data".

### FR-PNL-012: Indian Number Formatting

- All monetary values throughout the P&L Analytics module must use the Indian number format:
  - Thousands separator after the first three digits from the right, then every two digits.
  - Example: `Rs.1,23,45,678.90` (not `Rs.12,345,678.90`).
- The Rupee symbol (`Rs.`) must prefix all monetary amounts.
- Negative amounts must be displayed as `-Rs.1,234.56` (with red color).
- Percentage values must use standard formatting with 2 decimal places (e.g., `12.34%`).

---

## 4. Cumulative P&L Chart

### FR-PNL-020: Line Chart

- A cumulative P&L line chart must display the growth of P&L over the selected time period.
- The X-axis represents time (dates or individual trades depending on resolution).
- The Y-axis represents cumulative P&L in INR.
- The line must be colored:
  - Green when the cumulative P&L is positive (above zero).
  - Red when the cumulative P&L is negative (below zero).
- The area under the curve must be lightly filled (green above zero, red below zero).
- The chart must support hover/tooltip: showing the exact date, cumulative P&L, and daily P&L at the hovered point.

### FR-PNL-021: Resolution

- For periods **greater than 1 month**: The chart must display data at **daily resolution** (one data point per trading day).
- For periods **1 month or less**: The chart must display data at **trade-by-trade resolution** (one data point per completed trade).
- The resolution must automatically switch based on the selected period. A manual override toggle ("Daily" / "Per Trade") must also be available.

### FR-PNL-022: Unrealized P&L Toggle

- A toggle switch must allow including or excluding unrealized P&L in the cumulative chart.
- When **included**: The chart extends to the current point in time with unrealized P&L added, and the current-day data point is marked as "includes unrealized" with a dashed line segment.
- When **excluded** (default): Only realized P&L from closed trades is plotted.

### FR-PNL-023: Benchmark Overlay

- A "Show Benchmark" toggle must overlay the **NIFTY 50** index returns for the same time period on the chart.
- The benchmark line must use a different color (e.g., blue dashed line) with a legend entry.
- The benchmark return must be normalized to the same starting point (Rs.0) so it is directly comparable.
- This allows traders to see if their strategy is outperforming or underperforming the market.

### FR-PNL-024: Drawdown Overlay

- A "Show Drawdown" toggle must display the drawdown as a filled area below the cumulative P&L curve.
- Drawdown is defined as the decline from the most recent peak of the cumulative P&L curve to the current point.
- The drawdown area must be filled in semi-transparent red.
- The maximum drawdown point must be annotated with a label showing the drawdown amount and percentage.

---

## 5. Daily P&L Bar Chart

### FR-PNL-030: Vertical Bar Chart

- A vertical bar chart must display one bar per trading day for the selected period.
- The X-axis represents trading days (with date labels, spaced appropriately based on the number of days).
- The Y-axis represents the day's total P&L in INR.
- This chart provides a quick visual summary of daily consistency.

### FR-PNL-031: Color Coding

- **Profitable days** (P&L > 0): Green bars.
- **Loss days** (P&L < 0): Red bars.
- **Break-even days** (P&L = 0): Gray bars.
- Bar opacity may vary based on magnitude (darker = larger absolute P&L).

### FR-PNL-032: Hover Details

- Hovering over a bar must display a tooltip with:
  - **Date**: The trading day (e.g., "Mon, 14 Feb 2026").
  - **P&L**: Exact P&L amount in INR (Indian format).
  - **Trade Count**: Number of trades completed that day.
  - **Win Rate**: Day's win rate percentage.
- Clicking a bar must navigate to a detailed view of that day's trades (filters the Trades section to that date).

---

## 6. Calendar Heatmap

### FR-PNL-040: Monthly Calendar View

- A calendar heatmap must display each month as a traditional calendar grid (7 columns for days of the week, rows for weeks).
- Each trading day's cell must be colored based on that day's P&L.
- Multiple months can be displayed in sequence (one month per grid), scrollable or paginated.
- The current month must be displayed by default, with navigation arrows to view previous months.

### FR-PNL-041: Color Scale

- The color scale must use a diverging gradient:
  - **Deep Red**: Worst loss day in the visible period.
  - **Light Red**: Minor loss.
  - **White**: Break-even (Rs.0 P&L).
  - **Light Green**: Minor profit.
  - **Deep Green**: Best profit day in the visible period.
- A color scale legend must be displayed below the calendar.
- The scale must be relative to the data range of the visible period (not absolute).

### FR-PNL-042: Day Click Interaction

- Clicking on a trading day cell must:
  - Open a popover or side panel showing the trade breakdown for that day.
  - The breakdown must include: list of trades, total P&L, fees, and trade count.
  - A "View Details" link must navigate to the full trade log filtered to that date.

### FR-PNL-043: Non-Trading Days

- **Weekends** (Saturday, Sunday) must be displayed as gray cells.
- **Market holidays** (NSE holidays) must be displayed as gray cells with a small "H" indicator.
- Non-trading days must not be clickable.

### FR-PNL-044: Period Annotations

- Each week row must display the **weekly total P&L** on the right side of the calendar grid.
- Each month grid must display the **monthly total P&L** below the grid.
- Annotations must be color-coded (green for positive, red for negative).

---

## 7. P&L Breakdown Views

### FR-PNL-050: Breakdown by Strategy

- A combined bar chart + table view must show P&L per strategy for the selected period.
- **Bar chart**: Horizontal bars, one per strategy, colored by P&L (green/red), sorted by P&L descending.
- **Table columns**: Strategy Name, Trades, Win Rate, Gross P&L, Fees, Net P&L, Avg Trade P&L, Max Win, Max Loss, Profit Factor.
- Clicking a strategy row must filter all other analytics views to that strategy.

### FR-PNL-051: Breakdown by Instrument

- A combined bar chart + table view showing P&L per trading symbol.
- **Table columns**: Symbol, Trades, Win Rate, Gross P&L, Fees, Net P&L, Avg Trade P&L.
- Sorted by Net P&L descending by default.
- Must support search/filter to find specific instruments.

### FR-PNL-052: Breakdown by Segment

- A pie chart + table showing P&L split between:
  - **Equity Cash** (delivery and intraday)
  - **Equity Futures**
  - **Equity Options**
  - **Index Futures**
  - **Index Options**
  - **Currency** (if applicable)
  - **Commodity** (if applicable)
- Each segment must show: Trades, Net P&L, Win Rate, and percentage contribution to total P&L.

### FR-PNL-053: Breakdown by Direction

- A comparison view showing:
  - **Long Trades**: Total P&L, trade count, win rate, avg P&L per trade.
  - **Short Trades**: Total P&L, trade count, win rate, avg P&L per trade.
- Displayed as two side-by-side cards or a comparison bar chart.
- This helps traders identify if they perform better on the long or short side.

### FR-PNL-054: Breakdown by Day of Week

- A bar chart showing average P&L for each day of the week (Monday through Friday).
- Each bar represents the average daily P&L for that weekday across the selected period.
- The table below must show: Day, Trading Days Count, Total P&L, Avg P&L, Win Rate, Best Day, Worst Day.
- This helps identify patterns (e.g., "Mondays are consistently profitable").

### FR-PNL-055: Breakdown by Time of Day

- An hourly bucket chart (bar chart) showing P&L by hour of the trading day.
- Hours: 9:00-10:00, 10:00-11:00, 11:00-12:00, 12:00-13:00, 13:00-14:00, 14:00-15:00, 15:00-15:30.
- Each bar represents the total or average P&L for trades entered (or exited) during that hour.
- This helps identify the most and least productive trading hours.
- The Indian market hours (9:15 AM to 3:30 PM IST) must be the reference frame.

### FR-PNL-056: Breakdown by Product Type

- A pie chart + table showing P&L split by product type:
  - **CNC**: Cash & Carry (delivery, equity)
  - **MIS**: Margin Intraday Square-off
  - **NRML**: Normal (for F&O positions carried overnight)
  - **BO**: Bracket Order
  - **CO**: Cover Order
- Each type must show: Trades, Net P&L, Win Rate, Avg Holding Duration.

---

## 8. Charges Breakdown

### FR-PNL-060: Detailed Fee Breakdown

For the selected time period, the charges breakdown must display a detailed table of all Indian market charges:

| Charge Type | Description | Calculation Basis |
|-------------|-------------|-------------------|
| **Brokerage** | Broker commission | Per order or flat fee (broker-specific) |
| **STT (Securities Transaction Tax)** | Government tax on securities transactions | Varies by segment: 0.1% delivery, 0.025% intraday sell, 0.05% options sell, 0.01% futures sell |
| **Exchange Transaction Charges** | NSE/BSE transaction fees | Varies by segment (NSE: ~0.00325% equity, ~0.05% options) |
| **SEBI Turnover Fee** | SEBI regulatory fee | Rs.10 per crore of turnover |
| **Stamp Duty** | State stamp duty on buy transactions | Varies by state, typically 0.015% on buy side |
| **GST** | 18% GST on brokerage + exchange charges | 18% * (Brokerage + Exchange Charges + SEBI Fee) |
| **DP Charges** | Depository Participant charges (delivery sell) | Flat fee per script per day (e.g., Rs.15.93 per sell scrip for CDSL) |

- Each charge type must show: total amount, percentage of turnover, and percentage of gross P&L.
- A summary row must show the total of all charges.
- A visual (stacked bar or pie chart) must illustrate the charge composition.

### FR-PNL-061: Per-Trade Charges

- In the trade detail view (when clicking any individual trade), a charges breakdown must be shown for that specific trade.
- The breakdown must itemize each charge type for the trade's buy leg and sell leg separately.
- The total charges for the round trip must be displayed alongside the gross P&L and net P&L.

### FR-PNL-062: Charges as Percentage of Turnover

- A dedicated metric must display: **Total Charges / Total Turnover * 100**.
- Turnover is defined as the sum of all buy and sell values.
- This metric helps traders understand their effective cost of trading.
- A trend line showing this ratio over time (monthly) must be available to track if costs are improving.

### FR-PNL-063: Tax Filing Data

- The charges data must be structured to facilitate Indian Income Tax Return (ITR) filing:
  - **Equity Delivery**: Separate P&L for shares held > 1 day (capital gains).
  - **Equity Intraday**: Separate P&L for intraday equity trades (speculative income).
  - **F&O**: Separate P&L for futures and options trades (business income).
- Each category must include: turnover, gross P&L, charges, and net P&L.
- STT paid must be separately reported as it may be claimed as deduction under certain conditions.
- This data feeds into the Tax Report export (FR-PNL-102).

---

## 9. Streak Analysis

### FR-PNL-070: Current Streak

- The dashboard must display the current streak:
  - **Winning Streak**: Number of consecutive profitable trades (if the current streak is winning).
  - **Losing Streak**: Number of consecutive losing trades (if the current streak is losing).
- The streak must be displayed prominently with:
  - An upward green trend icon for winning streaks.
  - A downward red trend icon for losing streaks.
  - The streak count (e.g., "5 wins in a row").
  - The cumulative P&L of the current streak.

### FR-PNL-071: Historical Streaks

- For the selected period, the system must calculate and display:
  - **Max Winning Streak**: Longest sequence of consecutive winning trades, with dates and P&L.
  - **Max Losing Streak**: Longest sequence of consecutive losing trades, with dates and P&L.
  - **Avg Winning Streak Length**: Average number of consecutive wins.
  - **Avg Losing Streak Length**: Average number of consecutive losses.

### FR-PNL-072: Streak Distribution Chart

- A histogram must show the distribution of streak lengths:
  - X-axis: Streak length (1, 2, 3, 4, 5, 6+).
  - Y-axis: Frequency (number of occurrences).
  - Two series: winning streaks (green) and losing streaks (red).
- This chart helps traders understand the clustering pattern of their wins and losses.

---

## 10. Trade Journal

### FR-PNL-080: Trade Notes

- Each completed trade must have a text area for adding personal notes.
- The notes field must:
  - Support rich text: bold, italic, bullet lists (using a simple markdown or WYSIWYG editor).
  - Auto-save as the user types (debounced save after 1 second of inactivity).
  - Display a "Saved" indicator after successful save.
  - Support up to 2,000 characters per trade note.
- Notes are editable at any time after the trade is completed.

### FR-PNL-081: Trade Tags

- Each trade must support multiple tags (labels) for categorization.
- Pre-defined tag suggestions must include:
  - "Setup Worked", "Setup Failed", "Emotional Trade", "Revenge Trade", "Should Have Held", "Exited Too Early", "Exited Too Late", "Perfect Execution", "Oversized Position", "News-Driven", "Gap Play", "Breakout", "Mean Reversion", "Scalp".
- Users must be able to create custom tags.
- Tags must be displayed as colored chips/badges on the trade row.
- Tags must be stored per trade and searchable/filterable.

### FR-PNL-082: Filter by Tags

- A tag filter must be available in the trade list view.
- Selecting one or more tags must filter the trade list to only show trades with those tags.
- The filter must support AND/OR logic (configurable): "show trades with ALL selected tags" vs "show trades with ANY selected tag".
- Tag-based filtering must also affect the analytics metrics (i.e., filtering by "Emotional Trade" shows the P&L metrics only for trades tagged as emotional).

### FR-PNL-083: Journal Timeline View

- A dedicated "Journal" view must display trades chronologically with notes inline.
- Each entry in the timeline must show:
  - Trade summary: date, symbol, side, P&L (compact format).
  - Tags displayed as chips.
  - The full note text displayed below the trade summary.
  - Chart thumbnail (small candlestick snippet around the trade entry/exit) if available.
- The timeline must be scrollable and filterable by date range and tags.
- Only trades with notes or tags must be displayed by default (toggle to show all).

### FR-PNL-084: Screenshot Attachment

- Each trade must support attaching one or more chart screenshots.
- The attachment workflow:
  - A "Attach Screenshot" button on the trade detail view.
  - Opens a file picker accepting image files (PNG, JPG, WEBP; max 5MB per file).
  - Images are stored locally (IndexedDB or local file system).
  - A maximum of 5 screenshots per trade.
- Attached screenshots must be displayed as thumbnails in the trade detail view and journal timeline.
- Clicking a thumbnail must open a full-size lightbox view.
- A "Delete" option must be available for each attached screenshot.

---

## 11. Paper vs Live Comparison

### FR-PNL-090: Side-by-Side Metrics

- For any strategy that has run in both paper and live modes, a comparison view must display metrics side by side:
  - Left column: Paper trading results.
  - Right column: Live trading results.
  - Delta column: Difference between paper and live.
- Metrics compared: Total P&L, Win Rate, Avg Trade P&L, Profit Factor, Max Drawdown, Avg Trade Duration, Total Trades.
- The comparison must be for the same time period (selected at the top).

### FR-PNL-091: Execution Slippage Analysis

- The system must calculate and display execution slippage:
  - **Slippage per trade**: Difference between the paper execution price and the live execution price for the same signal.
  - **Average Slippage**: Mean slippage across all comparable trades (in INR and basis points).
  - **Slippage Distribution**: Histogram showing the distribution of slippage amounts.
- Slippage must be broken down by:
  - **Entry Slippage**: Difference at entry.
  - **Exit Slippage**: Difference at exit.
  - **Total Round-Trip Slippage**: Combined entry + exit slippage.
- A trend chart showing average slippage over time (weekly) must be available to identify if execution quality is improving.

### FR-PNL-092: Missed Trades Analysis

- The system must track signals that the strategy generated in paper mode but could not execute in live mode.
- Reasons for missed trades must be categorized:
  - **Insufficient Margin**: Not enough funds to place the order.
  - **Order Rejected**: Broker rejected the order (with reason).
  - **Connectivity Issue**: WebSocket or API was down when the signal fired.
  - **Risk Limit**: Daily loss limit or position limit prevented execution.
  - **Manual Override**: The trader manually paused or stopped the strategy.
- A table must list all missed trades with: timestamp, signal details, reason, and the P&L the trade would have generated (from paper results).
- A summary metric must show: "Missed Opportunity P&L" — the total P&L of all missed trades.

---

## 12. Export

### FR-PNL-100: CSV Export

- An "Export CSV" button must export the complete trade log for the selected period.
- The CSV must include the following columns:
  - Trade ID, Date, Time, Strategy, Symbol, Segment, Product Type, Side, Quantity, Entry Price, Exit Price, Gross P&L, Brokerage, STT, Exchange Charges, SEBI Fee, Stamp Duty, GST, DP Charges, Total Charges, Net P&L, Duration, Tags, Notes (truncated to 200 chars).
- The CSV must use UTF-8 encoding with BOM for Excel compatibility.
- Column headers must be human-readable.
- Monetary values must be exported as plain numbers (without Rs. symbol or formatting) for spreadsheet compatibility.
- The filename must follow the pattern: `Fortune-Theorem_Trades_[FROM]_to_[TO].csv`.

### FR-PNL-101: PDF Export

- An "Export PDF" button must generate a formatted PDF report for the selected period.
- The PDF must include:
  - **Cover page**: Report title, date range, generated date/time.
  - **Summary section**: All metrics from FR-PNL-010 in a formatted table.
  - **Charts**: Cumulative P&L chart, daily P&L bar chart, and calendar heatmap rendered as images.
  - **Breakdown tables**: P&L by strategy, by instrument (top 10).
  - **Charges summary**: Total charges breakdown table.
  - **Trade log**: Complete list of trades with key columns.
- The PDF must use a clean, professional layout with the Fortune Theorem branding.
- The PDF must be generated client-side (using a library like jsPDF or html2pdf) or server-side (via a dedicated API endpoint).
- The filename must follow the pattern: `Fortune-Theorem_Report_[FROM]_to_[TO].pdf`.

### FR-PNL-102: Tax Report Export

- A dedicated "Tax Report" export must generate a report formatted for Indian Income Tax Return (ITR) filing.
- The report must segregate P&L into:
  - **Equity Delivery (Capital Gains)**:
    - Short-Term Capital Gains (STCG): Shares held < 12 months.
    - Long-Term Capital Gains (LTCG): Shares held >= 12 months.
    - Separate listing of each scrip: buy date, sell date, buy value, sell value, P&L.
  - **Equity Intraday (Speculative Income)**:
    - Total turnover (sum of absolute P&L of each trade).
    - Total P&L.
    - Charges breakdown.
  - **Futures & Options (Business Income)**:
    - Total turnover (as per ICAI guidance: sum of absolute P&L + premium received for options).
    - Total P&L.
    - Charges breakdown.
- STT paid must be reported separately for each category.
- The report must be available as both CSV and PDF.
- A disclaimer must note: "This report is for reference purposes. Please consult a Chartered Accountant for tax filing."

### FR-PNL-103: Bulk Export for Financial Year

- A "Financial Year Export" option must allow exporting all trades for a complete Indian financial year (April 1 to March 31).
- The user must select the financial year from a dropdown (e.g., "FY 2025-26: Apr 2025 - Mar 2026").
- The export must include:
  - Complete trade log (CSV).
  - Monthly P&L summary.
  - Tax report (as per FR-PNL-102).
- All files must be packaged in a single ZIP archive.
- The filename must follow the pattern: `Fortune-Theorem_FY[YEAR]_Export.zip` (e.g., `Fortune-Theorem_FY2025-26_Export.zip`).

---

## 13. API Endpoints

The P&L Analytics module relies on the following REST API endpoints. All endpoints require authentication. All date parameters use ISO 8601 format (YYYY-MM-DD). The `mode` parameter accepts `live`, `paper`, or `all`.

### Analytics Endpoints

#### `GET /api/analytics/summary`

Returns aggregated P&L summary metrics for a given period.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `from` | string (date) | Yes | Start date (YYYY-MM-DD) |
| `to` | string (date) | Yes | End date (YYYY-MM-DD) |
| `mode` | string | No | `live`, `paper`, or `all` (default: `all`) |
| `strategy` | string | No | Filter by strategy ID |

**Response:** JSON object with all metrics from FR-PNL-010.

---

#### `GET /api/analytics/daily`

Returns daily P&L data for charts (cumulative and bar chart).

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `from` | string (date) | Yes | Start date |
| `to` | string (date) | Yes | End date |
| `mode` | string | No | `live`, `paper`, or `all` |
| `strategy` | string | No | Filter by strategy ID |

**Response:** Array of objects: `{ date, pnl, cumulativePnl, trades, winRate, fees }`.

---

#### `GET /api/analytics/calendar`

Returns calendar heatmap data for a given month.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `month` | number | Yes | Month (1-12) |
| `year` | number | Yes | Year (e.g., 2026) |
| `mode` | string | No | `live`, `paper`, or `all` |

**Response:** Array of objects: `{ date, pnl, trades, isHoliday, holidayName }`.

---

#### `GET /api/analytics/breakdown/:dimension`

Returns P&L broken down by a specified dimension.

**Path Parameters:**
| Parameter | Values |
|-----------|--------|
| `dimension` | `strategy`, `instrument`, `segment`, `direction`, `dayOfWeek`, `timeOfDay`, `productType` |

**Query Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `from` | string (date) | Yes | Start date |
| `to` | string (date) | Yes | End date |
| `mode` | string | No | `live`, `paper`, or `all` |

**Response:** Array of objects, each containing the dimension value and associated metrics (trades, winRate, grossPnl, fees, netPnl, avgPnl, profitFactor).

---

#### `GET /api/analytics/charges`

Returns detailed charges breakdown for a given period.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `from` | string (date) | Yes | Start date |
| `to` | string (date) | Yes | End date |
| `mode` | string | No | `live`, `paper`, or `all` |

**Response:** JSON object with totals for each charge type (brokerage, stt, exchangeCharges, sebiFee, stampDuty, gst, dpCharges) plus total turnover and charges-to-turnover ratio.

---

#### `GET /api/analytics/streaks`

Returns streak analysis data.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `from` | string (date) | Yes | Start date |
| `to` | string (date) | Yes | End date |
| `mode` | string | No | `live`, `paper`, or `all` |
| `strategy` | string | No | Filter by strategy ID |

**Response:** JSON object: `{ currentStreak: { type, length, pnl }, maxWinStreak: { length, pnl, startDate, endDate }, maxLossStreak: { length, pnl, startDate, endDate }, avgWinStreakLength, avgLossStreakLength, distribution: [{ length, winCount, lossCount }] }`.

---

### Trade Endpoints

#### `GET /api/trades`

Returns a paginated list of trades with filters.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `from` | string (date) | Yes | Start date |
| `to` | string (date) | Yes | End date |
| `strategy` | string | No | Filter by strategy ID |
| `mode` | string | No | `live`, `paper`, or `all` |
| `symbol` | string | No | Filter by trading symbol |
| `tags` | string | No | Comma-separated tag names |
| `minPnl` | number | No | Minimum P&L filter |
| `maxPnl` | number | No | Maximum P&L filter |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Results per page (default: 50, max: 200) |
| `sort` | string | No | Sort field (default: `time`) |
| `order` | string | No | `asc` or `desc` (default: `desc`) |

**Response:** Paginated array of trade objects with full details including charges breakdown.

---

#### `PUT /api/trades/:id/notes`

Updates journal notes and tags for a specific trade.

**Path Parameters:**
| Parameter | Description |
|-----------|-------------|
| `id` | Trade ID |

**Request Body:**
```json
{
  "notes": "string (max 2000 chars)",
  "tags": ["string"]
}
```

**Response:** Updated trade object with notes and tags.

---

### Export Endpoints

#### `GET /api/analytics/export/csv`

Generates and returns a CSV file of the trade log.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `from` | string (date) | Yes | Start date |
| `to` | string (date) | Yes | End date |
| `mode` | string | No | `live`, `paper`, or `all` |
| `strategy` | string | No | Filter by strategy ID |

**Response:** CSV file download with `Content-Type: text/csv` and `Content-Disposition: attachment; filename="..."`.

---

#### `GET /api/analytics/export/pdf`

Generates and returns a formatted PDF report.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `from` | string (date) | Yes | Start date |
| `to` | string (date) | Yes | End date |
| `mode` | string | No | `live`, `paper`, or `all` |

**Response:** PDF file download with `Content-Type: application/pdf`.

---

#### `GET /api/analytics/tax-report`

Generates the Indian tax report.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `year` | string | Yes | Financial year in format "2025-26" |
| `format` | string | No | `csv` or `pdf` (default: `pdf`) |

**Response:** Tax report file download in the requested format.

---

## 14. Performance Requirements

- **Summary Calculation**: P&L summary for up to 10,000 trades must complete in < 2 seconds.
- **Chart Rendering**: All charts must render within 1 second of data availability.
- **Export Generation**: CSV export must complete in < 5 seconds for up to 50,000 trades. PDF export must complete in < 15 seconds.
- **Page Load**: The P&L Analytics page must be fully interactive within 3 seconds of navigation.
- **Caching**: API responses for historical periods (not including today) must be cached client-side (IndexedDB) and server-side (Redis) to avoid redundant calculations.

---

## 15. Accessibility and Usability

- All charts must have data table alternatives accessible via screen readers.
- Color scales must be supplemented with patterns or labels for color-blind users.
- All monetary values must use ARIA labels with full text (e.g., aria-label="Rupees one lakh twenty-three thousand").
- Export buttons must be clearly labeled with file format and estimated size.
- The module must support keyboard navigation for all interactive elements.
- Date pickers must be keyboard-accessible.
