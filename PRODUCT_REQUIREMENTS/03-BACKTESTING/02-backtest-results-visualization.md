# Backtest Results Visualization Requirements

> **Module:** 03-BACKTESTING | **File:** 02-backtest-results-visualization.md
> **Last Updated:** 2026-02-14

---

## 1. Overview

This document defines the frontend display requirements for backtest output. The visualization layer consumes data produced by the backtesting engine (see `01-backtesting-engine.md`) and presents it through interactive charts, summary metrics, and a detailed trade log. The goal is to give traders a clear, comprehensive, and actionable understanding of how their strategy performed.

---

## 2. Page Layout

### 2.1 Overall Structure

The backtest results page follows a top-to-bottom layout:

| Section | Position | Description |
|---|---|---|
| **Header Bar** | Top | Backtest name, strategy name, date range, status badge, and action buttons (Re-run, Export, Delete) |
| **Summary Metrics Panel** | Below header | Grid of metric cards showing key performance numbers at a glance |
| **Chart Tabs** | Middle | Tabbed interface for switching between chart views |
| **Trade Log Table** | Bottom | Sortable, filterable table of all trades |

- The page shall be scrollable with the header bar sticky at the top.
- Responsive: on screens narrower than 1024px, metric cards stack to 2 per row; charts go full-width.

---

## 3. Summary Metrics Panel

**FR-BRV-001:** Metric cards grid layout.
- Display metric cards in a grid: **4 cards per row** on desktop (>= 1280px), **3 per row** on medium screens (1024-1279px), **2 per row** on smaller screens (< 1024px).
- Total of **2-3 rows** of cards (8-12 metrics visible).
- Cards shall have equal width within their row and consistent height.
- Card layout: metric name (top, smaller font), metric value (center, large bold font), comparison indicator (bottom, small font).

**FR-BRV-002:** Comparison indicator on each card.
- Show the strategy metric value compared to the buy-and-hold benchmark.
- Format: up/down arrow with the difference value.
  - Example: "Total Return: 45.2%" with an upward arrow and "+12.3% vs buy-and-hold" below it.
- If the strategy outperforms the benchmark on that metric, show the arrow and difference in green.
- If the strategy underperforms, show in red.
- If no benchmark data is available, hide the comparison indicator.

**FR-BRV-003:** Key metrics displayed in the panel.
- The following metrics shall be shown as cards (in this order):

| Card Position | Metric | Format |
|---|---|---|
| 1 | Total Return | Rs.X,XX,XXX (XX.X%) |
| 2 | CAGR | XX.X% |
| 3 | Sharpe Ratio | X.XX |
| 4 | Max Drawdown | -XX.X% (Rs.X,XX,XXX) |
| 5 | Win Rate | XX.X% |
| 6 | Profit Factor | X.XX |
| 7 | Total Trades | N |
| 8 | Total Fees | Rs.X,XXX (X.X% of turnover) |
| 9 | Sortino Ratio | X.XX |
| 10 | Calmar Ratio | X.XX |
| 11 | Avg Holding Period | Xd Xh Xm |
| 12 | Expectancy | Rs.X,XXX per trade |

- If the backtest produced no trades, cards 5-12 display "N/A" and cards 1-4 show flat values (0% return, N/A Sharpe, 0% drawdown).

**FR-BRV-004:** Color coding for metric values.
- Apply color to the metric value based on whether it is "good" or "concerning":

| Metric | Green (Good) | Red (Concerning) | Neutral |
|---|---|---|---|
| Total Return | > 0% | < 0% | = 0% |
| CAGR | > risk-free rate (6%) | < 0% | 0% to 6% |
| Sharpe Ratio | > 1.0 | < 0 | 0 to 1.0 |
| Max Drawdown | > -10% | < -30% | -10% to -30% |
| Win Rate | > 55% | < 40% | 40% to 55% |
| Profit Factor | > 1.5 | < 1.0 | 1.0 to 1.5 |
| Sortino Ratio | > 1.5 | < 0 | 0 to 1.5 |
| Calmar Ratio | > 2.0 | < 0.5 | 0.5 to 2.0 |

- Colors: green = `#22c55e` (or theme success color), red = `#ef4444` (or theme error color), neutral = default text color.

**FR-BRV-005:** Tooltip on each metric card.
- On hover (desktop) or tap (mobile), display a tooltip explaining the metric.
- Tooltip content for each metric:

| Metric | Tooltip Text |
|---|---|
| Total Return | "Net profit/loss after all fees, expressed in rupees and as a percentage of initial capital." |
| CAGR | "Compound Annual Growth Rate. The annualized rate of return, accounting for compounding." |
| Sharpe Ratio | "Risk-adjusted return. Measures excess return per unit of volatility. Higher is better. Above 1.0 is good, above 2.0 is very good." |
| Max Drawdown | "The largest peak-to-trough decline in portfolio value. Measures the worst-case scenario an investor would have experienced." |
| Win Rate | "Percentage of trades that were profitable. A high win rate alone does not guarantee profitability if average losses exceed average wins." |
| Profit Factor | "Ratio of gross profits to gross losses. Above 1.0 means the strategy is profitable overall. Above 2.0 is considered good." |
| Total Trades | "Number of completed round-trip trades (entry + exit). More trades generally provide more statistical confidence in results." |
| Total Fees | "Sum of all trading fees including brokerage, STT, exchange charges, GST, stamp duty, SEBI fees, and DP charges." |
| Sortino Ratio | "Similar to Sharpe but only penalizes downside volatility. More appropriate for strategies with asymmetric return distributions." |
| Calmar Ratio | "CAGR divided by maximum drawdown. Measures return relative to the worst drawdown experienced." |
| Avg Holding Period | "Average time a position is held from entry to exit. Indicates whether the strategy is scalping, intraday, or positional." |
| Expectancy | "Expected profit per trade. Calculated as (win rate x avg win) - (loss rate x avg loss). Must be positive for a viable strategy." |

---

## 4. Chart Tabs

The middle section uses a tabbed interface. Tabs are displayed horizontally with the active tab highlighted. Each tab loads its chart view on selection (lazy loading for performance).

**Tabs:**
1. Equity Curve (default active tab)
2. Price Chart & Trades
3. Drawdown
4. Monthly Returns
5. Trade Distribution

---

## 5. Equity Curve Chart

**FR-BRV-010:** Line chart implementation.
- Use **Recharts** (React charting library) for the equity curve.
- X-axis: date/time (auto-formatted based on date range: show dates for multi-month, show date+time for single-day).
- Y-axis: portfolio value in Rs. (formatted with Indian comma notation, e.g., Rs.1,23,456).
- Line color: primary theme color (e.g., blue `#3b82f6`).
- Fill area under the curve with a subtle gradient (light blue to transparent).
- Responsive: chart fills available width, minimum height 400px.

**FR-BRV-011:** Interactive hover tooltip.
- On hover, display a vertical crosshair line at the cursor position.
- Tooltip shows: date/time, portfolio value, daily return %, cumulative return %, and any open position details.
- Tooltip follows the cursor horizontally and positions vertically to avoid going off-screen.

**FR-BRV-012:** Zoom functionality.
- Click and drag on the chart to select a date range and zoom in.
- When zoomed, display a "Reset Zoom" button in the chart's top-right corner.
- Support mouse scroll wheel zoom (optional, can be toggled).
- The X-axis and Y-axis auto-scale to fit the zoomed data range.

**FR-BRV-013:** Benchmark overlay.
- Toggle switches (checkboxes) above the chart:
  - "Show Buy & Hold [instrument]" (default: off)
  - "Show NIFTY 50 Buy & Hold" (default: off)
- When enabled, draw additional lines on the same chart in different colors:
  - Buy & Hold: dashed line, color `#f59e0b` (amber).
  - NIFTY 50: dashed line, color `#8b5cf6` (purple).
- All curves normalized to start at the same initial capital value for visual comparability.
- Legend: display in the top-left corner of the chart with color keys and labels.

**FR-BRV-014:** Drawdown overlay toggle.
- Toggle switch: "Show Drawdown" (default: off).
- When enabled, display drawdown as a **filled area chart** below the equity curve, inverted (drawdown grows downward from the baseline).
- Use a semi-transparent red fill (`#ef4444` with 20% opacity).
- The drawdown overlay shares the X-axis with the equity curve but uses a separate Y-axis (right side) showing drawdown percentage.

**FR-BRV-015:** Trade markers on equity curve.
- Small circular dots on the equity curve at the exact timestamps of trade entries and exits.
- Entry markers: green dots (filled circle, 4px radius).
- Exit markers: red dots (filled circle, 4px radius).
- On hover over a marker, show a tooltip: trade side, entry/exit price, P&L.
- Toggle switch: "Show Trade Markers" (default: on). Can be turned off if too many trades clutter the chart.

---

## 6. Price Chart with Trade Markers

**FR-BRV-020:** Candlestick chart implementation.
- Use **TradingView Lightweight Charts** library for the candlestick chart.
- Display OHLC candles for the backtested instrument over the backtest date range.
- Candle colors: green for bullish (close >= open), red for bearish (close < open).
- Volume bars at the bottom of the chart (semi-transparent, matching candle color).
- The chart shall load candle data from the same TimescaleDB source used by the backtest, at the same interval.

**FR-BRV-021:** Buy entry markers.
- Green upward-pointing triangle marker placed at the candle where the buy entry occurred.
- Marker position: at the entry price level on the candle.
- Marker size: 12px, clearly visible but not obscuring the candle.

**FR-BRV-022:** Sell/exit markers.
- Red downward-pointing triangle marker placed at the candle where the sell/exit occurred.
- Marker position: at the exit price level on the candle.
- Marker size: 12px.
- For short trades: entry marker is red (sell to open), exit marker is green (buy to close).

**FR-BRV-023:** Indicator overlays.
- Display the technical indicators that the strategy used, overlaid on the price chart.
- **Price overlays** (drawn on the main chart): SMA, EMA, Bollinger Bands, VWAP, Supertrend, etc.
  - Each indicator in a distinct color with a legend entry.
  - Line width: 1px for indicators, 1px for candle wicks.
- **Oscillator panels** (drawn below the main chart in separate sub-charts): RSI, MACD, Stochastic, ADX, etc.
  - Each oscillator in its own panel with its own Y-axis.
  - Panel height: 100px each.
  - Reference lines where applicable (e.g., RSI 30/70, MACD zero line).
- The strategy must expose which indicators it uses (via metadata) for this feature to work. If no indicator metadata is available, this section is hidden.

**FR-BRV-024:** Navigate from trade log to chart.
- Clicking on a trade row in the trade log table (Section 9) shall scroll/pan the candlestick chart to center on that trade's entry date.
- The chart shall zoom to show a reasonable window around the trade (e.g., 50 candles before entry to 50 candles after exit).
- The corresponding entry and exit markers shall be highlighted (pulsing animation or larger size).

---

## 7. Drawdown Chart

**FR-BRV-030:** Drawdown area chart.
- Standalone area chart showing drawdown percentage over time.
- X-axis: date/time (same scale as equity curve).
- Y-axis: drawdown percentage (0% at top, max drawdown at bottom; inverted so drawdowns "dip" below the baseline).
- Fill color: red gradient (`#ef4444` at 40% opacity).
- Border line: solid red (`#ef4444`).

**FR-BRV-031:** Maximum drawdown annotation.
- Identify the point of maximum drawdown and annotate it on the chart.
- Annotation: a labeled marker showing "Max DD: -XX.X%" with a line pointing to the trough.
- Also annotate the preceding peak and the recovery point (if applicable) with dashed vertical lines connecting them.
- The region between peak and recovery shall have a subtle background highlight.

**FR-BRV-032:** Drawdown recovery periods.
- Each drawdown period (from new peak to recovery) shall be visually distinguishable.
- The top 3 deepest drawdowns shall be annotated with their depth percentage and duration.
- On hover, show tooltip: drawdown depth (%), drawdown amount (Rs.), peak date, trough date, recovery date, recovery duration.
- If a drawdown has not recovered by backtest end, annotate as "Not Recovered" with duration as "ongoing."

---

## 8. Monthly Returns Heatmap

**FR-BRV-040:** Calendar heatmap layout.
- Rows represent **years** (e.g., 2023, 2024, 2025).
- Columns represent **months** (Jan through Dec).
- Each cell represents one month's total return percentage.
- If the backtest does not cover a full month (e.g., starts mid-March), that cell shows the partial month's return with an asterisk (*) and a tooltip noting "Partial month."

**FR-BRV-041:** Cell color coding.
- **Positive returns:** Green gradient.
  - 0% to 2%: light green (`#dcfce7`).
  - 2% to 5%: medium green (`#86efac`).
  - 5% to 10%: strong green (`#22c55e`).
  - > 10%: dark green (`#15803d`).
- **Negative returns:** Red gradient.
  - 0% to -2%: light red (`#fee2e2`).
  - -2% to -5%: medium red (`#fca5a5`).
  - -5% to -10%: strong red (`#ef4444`).
  - < -10%: dark red (`#b91c1c`).
- **Zero or near-zero:** Neutral gray (`#f3f4f6`).

**FR-BRV-042:** Cell value display.
- Each cell displays the monthly return as a percentage (e.g., "+3.2%", "-1.8%").
- Font size: small enough to fit within the cell but still readable (10-12px).
- Font color: dark on light backgrounds, white on dark backgrounds (auto-contrast).

**FR-BRV-043:** Annual return (row totals).
- Rightmost column shows the **annual return** for each year.
- Calculated as the compounded monthly returns for that year (not simple sum).
- Same color coding as individual months but applied to the annual figure.
- Label: "Year" or the year number in a header column.

**FR-BRV-044:** Average monthly return (column totals).
- Bottom row shows the **average return** for each month across all years.
- Calculated as the arithmetic mean of that month's returns across all years in the dataset.
- Same color coding applied.
- Label: "Avg" in the year column.
- This helps identify seasonal patterns (e.g., historically strong or weak months).

---

## 9. Trade Distribution

**FR-BRV-050:** P&L histogram.
- Bar chart (histogram) showing the distribution of trade P&L amounts.
- X-axis: P&L amount buckets (Rs.). Auto-determine bucket size based on the range of P&L values (aim for 15-25 buckets).
- Y-axis: number of trades (count) in each bucket.
- Bar color: green for positive P&L buckets, red for negative P&L buckets.

**FR-BRV-051:** Distribution shape annotation.
- Below the histogram, display a text note describing the distribution shape:
  - "Approximately normal" if skewness is between -0.5 and +0.5.
  - "Positively skewed (right tail)" if skewness > 0.5.
  - "Negatively skewed (left tail)" if skewness < -0.5.
  - "Fat-tailed (leptokurtic)" if kurtosis > 3.0.
- Display skewness and kurtosis values alongside the note.

**FR-BRV-052:** Mean and median lines.
- Draw a vertical dashed line at the **mean P&L** position on the histogram. Label: "Mean: Rs.X,XXX".
- Draw a vertical dashed line (different dash pattern) at the **median P&L** position. Label: "Median: Rs.X,XXX".
- If mean and median diverge significantly, this indicates skew in the distribution (note in tooltip).

**FR-BRV-053:** Separate win/loss histograms.
- Toggle to switch between:
  - **Combined view** (default): all trades in one histogram, green/red bars.
  - **Split view:** two histograms stacked vertically.
    - Top histogram: winning trades only (green bars). X-axis: positive P&L amounts.
    - Bottom histogram: losing trades only (red bars). X-axis: negative P&L amounts (shown as absolute values).
  - Each sub-histogram has its own Y-axis scale.
- Display summary stats on each sub-histogram: count, mean, median, std deviation.

---

## 10. Trade Log Table

**FR-BRV-060:** Sortable and filterable table.
- Use a data table component (e.g., TanStack Table / React Table) with sorting and filtering capabilities.
- Default sort: by entry time ascending (chronological order).
- Click any column header to sort ascending/descending (toggle on click, with sort indicator arrow).
- Filter controls:
  - **Side filter:** dropdown with options All, Long, Short.
  - **P&L filter:** dropdown with options All, Winners, Losers, Breakeven.
  - **Date range filter:** date pickers for entry time range.
  - **Search:** free-text search on symbol name.
- Filters are applied client-side for loaded data; server-side for paginated data beyond the loaded page.

**FR-BRV-061:** Table columns.

| Column | Description | Format | Sortable |
|---|---|---|---|
| # | Trade number (sequential) | Integer | Yes |
| Entry Time | Timestamp of entry fill | DD-MMM-YYYY HH:mm | Yes |
| Exit Time | Timestamp of exit fill | DD-MMM-YYYY HH:mm | Yes |
| Symbol | Instrument symbol | Text | Yes |
| Side | LONG or SHORT | Badge (green/red) | Yes |
| Quantity | Shares/lots traded | Integer | Yes |
| Entry Price | Fill price at entry | Rs.X,XXX.XX | Yes |
| Exit Price | Fill price at exit | Rs.X,XXX.XX | Yes |
| P&L (Rs.) | Net profit/loss in rupees | Rs.+X,XXX or Rs.-X,XXX | Yes |
| P&L (%) | Net profit/loss as percentage | +X.XX% or -X.XX% | Yes |
| Fees | Total fees for this trade | Rs.X,XXX.XX | Yes |
| Duration | Holding period | Xd Xh Xm | Yes |
| Exit Reason | Why the trade was closed | Text | Yes |

- Column widths: auto-fit with minimum widths to prevent text wrapping on key columns (Entry Price, Exit Price, P&L).
- Sticky first column (#) and last two columns (P&L Rs., P&L %) so they remain visible when scrolling horizontally on narrow screens.

**FR-BRV-062:** Color-coded rows.
- Winning trades (net P&L > 0): light green background (`#f0fdf4`).
- Losing trades (net P&L < 0): light red background (`#fef2f2`).
- Breakeven trades (net P&L = 0): no background highlight (default).
- The color is subtle enough to not impair readability of the text.

**FR-BRV-063:** Trade detail expansion.
- Clicking on a trade row expands an inline detail panel below that row (accordion style).
- Detail panel contents:
  - **Order details:** Entry order type (Market/Limit/SL/SL-M), exit order type, limit price (if applicable), trigger price (if applicable).
  - **Fee breakdown table:** Brokerage, STT, Exchange charges, SEBI fees, Stamp duty, GST, DP charges (each as a row with Rs. amount).
  - **Indicator values:** Values of the strategy's indicators at the time of entry and exit (if available from strategy metadata). For example: "RSI at entry: 28.5, RSI at exit: 72.1."
  - **Notes:** Any special notes (e.g., "Auto-squareoff at 3:15 PM", "Expiry exit").
- Clicking the expanded row again collapses the detail panel.
- Only one row can be expanded at a time (expanding a new row collapses the previous one).

**FR-BRV-064:** Export to CSV button.
- A "Download CSV" button positioned above the table (top-right).
- Exports **all** trades (not just the current page) to a CSV file.
- CSV columns match the table columns plus the full fee breakdown (individual fee columns instead of a single "Fees" column).
- File name format: `backtest_[strategy_name]_[date_range]_trades.csv`.
- Include a header row with column names.
- Use Indian number formatting in the CSV (or raw numbers, user preference in settings).

**FR-BRV-065:** Pagination.
- Display **50 trades per page** by default.
- Page size selector: 25, 50, 100, All.
- Page navigation: Previous, Next, page number buttons, and a "Go to page" input.
- Display: "Showing trades 1-50 of 342."
- When "All" is selected and there are more than 500 trades, show a warning: "Loading all trades may slow down the page."

**FR-BRV-066:** Summary row.
- A sticky bottom row (below the table data, above pagination) showing aggregated totals:

| Column | Summary Value |
|---|---|
| # | Total trade count |
| P&L (Rs.) | Sum of all trade P&L |
| P&L (%) | Total return % (sum P&L / initial capital) |
| Fees | Sum of all fees |
| Duration | Average holding period |

- The summary row is styled differently (bold text, slightly darker background) to distinguish it from data rows.
- The summary row always reflects the **filtered** data (if filters are active, it shows totals for filtered trades only).

---

## 11. Comparison View

**FR-BRV-070:** Compare multiple backtest runs.
- Accessible via a "Compare" button on the backtests list page or from within a backtest result page.
- The user selects 2 or more backtest runs to compare (minimum 2, maximum 5).
- The comparison view opens as a dedicated page (not a modal) at URL `/backtests/compare?ids=1,2,3`.

**FR-BRV-071:** Backtest selection for comparison.
- Selection interface: checkboxes on the backtests list, or a multi-select dropdown on the comparison page.
- Valid comparisons: same strategy with different parameters, same strategy with different date ranges, different strategies on the same instrument, or any arbitrary combination.
- Display a warning if comparing backtests with different date ranges: "These backtests cover different time periods. Metrics are not directly comparable."

**FR-BRV-072:** Comparison metrics table.
- Rows: all performance metrics (same metrics as the summary panel: Total Return, CAGR, Sharpe, Max Drawdown, Win Rate, Profit Factor, Total Trades, Fees, Sortino, Calmar, Avg Holding Period, Expectancy, Alpha, Beta).
- Columns: one column per selected backtest run.
- Column header: backtest name or "Run #X" with strategy name and key parameters shown below.
- Each cell shows the metric value.

**FR-BRV-073:** Overlaid equity curves.
- A single Recharts line chart with all selected backtests' equity curves overlaid.
- Each curve in a distinct color (from a predefined palette of 5 colors).
- Legend showing which color corresponds to which backtest run.
- All curves normalized to the same starting capital for fair comparison.
- Hover tooltip shows values for all curves at the hovered timestamp.

**FR-BRV-074:** Highlight differences.
- In the comparison table, the **best** value for each metric is highlighted in bold green text.
- The **worst** value is highlighted in red text.
- For metrics where lower is better (Max Drawdown, Total Fees): invert the highlighting logic.
- A small icon (trophy or star) next to the best value for each row.
- At the bottom of the table, a "Summary" row counting how many metrics each backtest "won" (had the best value).

---

## 12. Export Capabilities

**FR-BRV-080:** Export full report as PDF.
- "Export PDF" button in the header bar.
- PDF contents:
  - **Page 1:** Title page with strategy name, backtest date range, configuration summary.
  - **Page 2:** Summary metrics (all 12 metrics from FR-BRV-003, laid out in a clean table format).
  - **Page 3:** Equity curve chart (rendered as a static image, high resolution).
  - **Page 4:** Drawdown chart (static image).
  - **Page 5:** Monthly returns heatmap (static image).
  - **Page 6:** Trade distribution histogram (static image).
  - **Pages 7+:** Trade log table (paginated across pages, ~30 trades per page).
  - **Last page:** Disclaimer: "Past performance does not guarantee future results. Backtesting results are simulated and may not reflect actual trading conditions."
- PDF generation: use a server-side PDF library (e.g., Puppeteer for chart rendering, or jsPDF for table rendering).
- File name: `backtest_report_[strategy_name]_[date_range].pdf`.
- Show a loading spinner while PDF is being generated; estimated time 5-15 seconds.

**FR-BRV-081:** Export trade log as CSV.
- Same as FR-BRV-064 but accessible from the header bar for quick access.
- Includes the full fee breakdown columns.
- All trades, regardless of current filter/sort state in the UI (export always includes all trades).

**FR-BRV-082:** Export equity curve data as CSV.
- "Export Equity Curve CSV" option in an export dropdown menu.
- CSV columns: `timestamp`, `portfolio_value`, `cash`, `invested_value`, `drawdown_percent`.
- One row per equity curve data point.
- File name: `backtest_equity_curve_[strategy_name]_[date_range].csv`.

**FR-BRV-083:** Export metrics as JSON.
- "Export Metrics JSON" option in the export dropdown menu.
- JSON structure:
  ```json
  {
    "backtest_id": "...",
    "strategy_name": "...",
    "date_range": { "from": "...", "to": "..." },
    "initial_capital": 100000,
    "final_value": 145200,
    "metrics": {
      "total_return_amount": 45200,
      "total_return_percent": 45.2,
      "cagr": 18.5,
      "sharpe_ratio": 1.82,
      "sortino_ratio": 2.15,
      "calmar_ratio": 2.4,
      "max_drawdown_percent": -7.7,
      "max_drawdown_amount": -8500,
      "max_drawdown_duration_days": 23,
      "win_rate": 58.3,
      "profit_factor": 1.95,
      "total_trades": 342,
      "average_win": 1850,
      "average_loss": 980,
      "avg_win_loss_ratio": 1.89,
      "expectancy": 670,
      "avg_holding_period_minutes": 345,
      "max_consecutive_wins": 8,
      "max_consecutive_losses": 4,
      "alpha": 12.3,
      "beta": 0.65,
      "fees_total": 8540,
      "fees_breakdown": {
        "brokerage": 3420,
        "stt": 2100,
        "exchange_charges": 890,
        "sebi_fees": 45,
        "stamp_duty": 650,
        "gst": 1200,
        "dp_charges": 235
      }
    }
  }
  ```
- File name: `backtest_metrics_[strategy_name]_[date_range].json`.

---

## 13. API Endpoints (Data Fetching)

All endpoints require authentication. All return JSON responses. Error responses follow standard format: `{ "error": true, "message": "...", "code": "ERROR_CODE" }`.

### 13.1 Metrics

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/backtests/:id/metrics` | Returns all computed performance metrics for the backtest. Response includes every metric defined in Section 6 of `01-backtesting-engine.md`. |

**Response format:**
```json
{
  "backtest_id": "uuid",
  "computed_at": "ISO8601 timestamp",
  "metrics": { ... }
}
```

### 13.2 Equity Curve

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/backtests/:id/equity-curve` | Returns equity curve data points. Supports query parameter `?resolution=full|sampled` (default: sampled). |

**Response format:**
```json
{
  "backtest_id": "uuid",
  "initial_capital": 100000,
  "data_points": [
    { "timestamp": "ISO8601", "portfolio_value": 100000, "cash": 100000, "invested": 0 },
    ...
  ],
  "benchmarks": {
    "buy_and_hold": [ { "timestamp": "ISO8601", "value": 100000 }, ... ],
    "nifty50": [ { "timestamp": "ISO8601", "value": 100000 }, ... ]
  }
}
```

### 13.3 Drawdown

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/backtests/:id/drawdown` | Returns drawdown series data. |

**Response format:**
```json
{
  "backtest_id": "uuid",
  "max_drawdown_percent": -7.7,
  "max_drawdown_amount": -8500,
  "max_drawdown_peak_date": "ISO8601",
  "max_drawdown_trough_date": "ISO8601",
  "max_drawdown_recovery_date": "ISO8601 or null",
  "series": [
    { "timestamp": "ISO8601", "drawdown_percent": 0, "drawdown_amount": 0, "peak_value": 100000 },
    ...
  ],
  "top_drawdowns": [
    { "rank": 1, "depth_percent": -7.7, "peak_date": "...", "trough_date": "...", "recovery_date": "...", "duration_days": 23 },
    { "rank": 2, "depth_percent": -5.2, "peak_date": "...", "trough_date": "...", "recovery_date": "...", "duration_days": 15 },
    { "rank": 3, "depth_percent": -4.1, "peak_date": "...", "trough_date": "...", "recovery_date": "...", "duration_days": 8 }
  ]
}
```

### 13.4 Monthly Returns

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/backtests/:id/monthly-returns` | Returns monthly return data formatted for the heatmap. |

**Response format:**
```json
{
  "backtest_id": "uuid",
  "years": [
    {
      "year": 2024,
      "months": [
        { "month": 1, "return_percent": 2.3, "is_partial": false },
        { "month": 2, "return_percent": -1.1, "is_partial": false },
        ...
      ],
      "annual_return": 18.5
    },
    ...
  ],
  "monthly_averages": [
    { "month": 1, "avg_return": 1.8 },
    { "month": 2, "avg_return": -0.5 },
    ...
  ]
}
```

### 13.5 Trade Distribution

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/backtests/:id/trade-distribution` | Returns P&L histogram data and distribution statistics. |

**Response format:**
```json
{
  "backtest_id": "uuid",
  "histogram": {
    "bucket_size": 500,
    "buckets": [
      { "range_start": -5000, "range_end": -4500, "count": 2, "type": "loss" },
      { "range_start": -4500, "range_end": -4000, "count": 5, "type": "loss" },
      ...
      { "range_start": 0, "range_end": 500, "count": 15, "type": "win" },
      ...
    ]
  },
  "statistics": {
    "mean": 670,
    "median": 450,
    "std_deviation": 1850,
    "skewness": 0.45,
    "kurtosis": 3.2,
    "distribution_description": "Approximately normal with slight positive skew"
  },
  "wins": { "count": 200, "mean": 1850, "median": 1200, "std_deviation": 1400 },
  "losses": { "count": 142, "mean": -980, "median": -750, "std_deviation": 850 }
}
```

### 13.6 Paginated Trade Log

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/backtests/:id/trades` | Returns paginated trade log. Supports query parameters: `?page=1&limit=50&sort=entry_time&order=asc&side=long&pnl_filter=winners`. |

**Response format:**
```json
{
  "backtest_id": "uuid",
  "pagination": {
    "page": 1,
    "limit": 50,
    "total_trades": 342,
    "total_pages": 7
  },
  "summary": {
    "total_pnl": 45200,
    "total_fees": 8540,
    "avg_holding_period_minutes": 345
  },
  "trades": [
    {
      "trade_id": "uuid",
      "trade_number": 1,
      "symbol": "RELIANCE",
      "side": "LONG",
      "quantity": 10,
      "entry_time": "ISO8601",
      "exit_time": "ISO8601",
      "entry_price": 2450.50,
      "exit_price": 2510.75,
      "entry_order_type": "MARKET",
      "exit_order_type": "LIMIT",
      "gross_pnl": 602.50,
      "net_pnl": 567.30,
      "pnl_percent": 2.32,
      "fees": {
        "brokerage": 40,
        "stt": 12.55,
        "exchange_charges": 1.58,
        "sebi_fees": 0.05,
        "stamp_duty": 0.74,
        "gst": 7.58,
        "dp_charges": 0,
        "total": 62.50
      },
      "holding_duration_minutes": 285,
      "holding_duration_display": "4h 45m",
      "exit_reason": "Strategy signal"
    },
    ...
  ]
}
```

### 13.7 Export Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/backtests/:id/export/pdf` | Generate and download backtest report as PDF. Returns binary PDF with `Content-Type: application/pdf`. May take 5-15 seconds; consider returning 202 Accepted with a polling URL for status. |
| `GET` | `/api/backtests/:id/export/csv` | Download trade log as CSV. Returns CSV with `Content-Type: text/csv`. Includes all trades regardless of filters. |
| `GET` | `/api/backtests/:id/export/equity-csv` | Download equity curve as CSV. Returns CSV with `Content-Type: text/csv`. |
| `GET` | `/api/backtests/:id/export/metrics-json` | Download metrics as JSON file. Returns JSON with `Content-Disposition: attachment`. |

---

## 14. Loading States and Error Handling

### 14.1 Loading States

- While backtest results are loading, display skeleton placeholders for each section (metric cards, chart area, table).
- Charts display a centered spinner with "Loading chart data..." text.
- If a specific chart's data fails to load, show an error message within that chart area without affecting other sections.

### 14.2 Empty States

- **No trades:** Display a centered message in the trade log area: "No trades were generated during this backtest. Review your strategy's entry conditions."
- **Partial results (cancelled/error backtest):** Display a banner at the top: "This backtest was [cancelled/stopped due to error]. Results shown are partial, covering data up to [last processed date]."
- **Missing benchmark data:** If NIFTY 50 data is not available for the backtest period, the benchmark toggle is disabled with a tooltip: "NIFTY 50 data not available for this date range."

### 14.3 Performance Considerations

- Equity curve chart: if more than 10,000 data points, downsample for rendering (every Nth point) while keeping the full dataset available for zoom.
- Trade log: use virtualized scrolling (react-window or similar) if displaying more than 100 rows on a single page.
- Lazy-load chart tabs: only fetch data for a chart when its tab is activated.
- Cache API responses client-side; invalidate cache only when the backtest is re-run.
