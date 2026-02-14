# Multi-Expiry OI Analysis Requirements

> **Module:** OI Analysis
> **Page:** Multi-Expiry OI Analysis
> **Last Updated:** 2026-02-14
> **Status:** Draft
> **Priority:** P1 (High)

---

## 1. Purpose

Multi-Expiry Analysis provides tools to compare Open Interest across different expiry dates (weekly and monthly) to understand rollover patterns, concentration shifts, and time-decay dynamics that influence market direction and volatility.

In the Indian derivatives market, multiple expiry series trade simultaneously. NIFTY, for example, may have the current weekly, next weekly, current monthly, and next monthly contracts all active at the same time. Institutional traders continuously roll positions from expiring series to the next, and the pace and direction of this rollover provides critical insight into market conviction and positioning. This module surfaces these dynamics through cross-expiry comparison tables, rollover tracking dashboards, IV term structure analysis, and expiry-day specific tools.

The Multi-Expiry Analysis page is the third tab within the OI Analysis section, complementing the raw OI Chain & Change data (tab 1) and the PCR/Max Pain/Buildup analytics (tab 2) with a temporal dimension -- comparing how OI distributes and migrates across time.

---

## 2. Indian Market Expiry Structure

### 2.1 Expiry Schedule

The NSE derivatives segment follows a structured weekly and monthly expiry calendar. Each index and stock has specific expiry rules:

| Underlying | Expiry Frequency | Expiry Day | Notes |
|---|---|---|---|
| **NIFTY 50** | Weekly + Monthly | Thursday | Weekly expiries every Thursday; monthly expiry on the last Thursday of the month. If Thursday is a holiday, expiry shifts to the previous trading day (typically Wednesday). |
| **BANK NIFTY** | Weekly + Monthly | Wednesday | Weekly expiries shifted to Wednesday (as of recent NSE changes). Monthly expiry on the last Wednesday of the month. Verify current schedule against NSE circulars. |
| **FINNIFTY** | Weekly + Monthly | Tuesday | Weekly expiries every Tuesday. Monthly expiry on the last Tuesday of the month. |
| **Stock Options** | Monthly only | Thursday | Last Thursday of the month. No weekly expiries for individual stock options. |
| **Index Futures** | Monthly | Last Thursday | Monthly expiry aligning with option expiry for the same index. |
| **Stock Futures** | Monthly | Last Thursday | Monthly expiry aligning with stock option expiry. |

### 2.2 Expiry Naming Convention

| Label | Definition | Example (as of 2026-02-14, Saturday) |
|---|---|---|
| **Near** (Current Week) | The nearest upcoming weekly expiry | Thu 2026-02-19 (NIFTY) |
| **Next** (Next Week) | The second upcoming weekly expiry | Thu 2026-02-26 (NIFTY) |
| **Monthly** (Current Month) | The last Thursday of the current month | Thu 2026-02-26 (NIFTY) -- coincides with "Next" if this is the last week |
| **Far** (Next Month) | The last Thursday of the next month | Thu 2026-03-26 (NIFTY) |

When the "Next" weekly expiry coincides with the monthly expiry (i.e., the last week of the month), the system labels it as "Monthly" and shows the subsequent week's expiry (first week of next month) as "Next Week".

### 2.3 Functional Requirements -- Expiry Detection

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-ME-001** | **Auto-Detect Available Expiries from Instrument Master** | On page load or underlying change, query the NFO instrument master data to extract all unique expiry dates for the selected underlying. Filter for option instruments only (`instrument_type IN ('CE', 'PE')`). Sort chronologically. Group into categories: weekly expiries (those that are NOT the last Thursday/Wednesday/Tuesday of their month) and monthly expiries (those that ARE the last expiry day of their month). Cache the expiry list for 1 hour as new expiries are listed only at the start of a new series. Handle the case where a new weekly series has just been listed and may have zero OI initially. |
| **FR-ME-002** | **Support Up to 4 Expiry Dates for Comparison** | The multi-expiry comparison interface supports selecting 2 to 4 expiry dates simultaneously. Default selection: Near (current week) + Next (next week). If only monthly expiries exist (stock options), default to current month + next month. Provide a multi-select control (checkbox list or pill selector) allowing the user to pick any combination of available expiries, up to a maximum of 4. If the user attempts to select a 5th expiry, display a toast: "Maximum 4 expiries can be compared simultaneously. Deselect one to add another." Persist the selection in localStorage keyed by underlying. |
| **FR-ME-003** | **Clearly Label Weekly vs Monthly Expiries** | Each expiry date displayed anywhere in the interface must include a label indicating its type. Format: "19 Feb 2026 (Thu) -- Weekly" or "26 Feb 2026 (Thu) -- Monthly". Use a small badge/pill: blue for "Weekly", purple for "Monthly". In the expiry selector, group weekly and monthly expiries under separate headings. On expiry day, add a pulsing red dot indicator next to the expiring series label: "19 Feb 2026 (Thu) -- Weekly -- EXPIRING TODAY". |

---

## 3. Cross-Expiry OI Comparison

### 3.1 Comparison Table

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-ME-010** | **Side-by-Side Comparison Table** | Render a data table showing OI data for the same strikes across all selected expiries (2-4 expiries). The table has a central strike column with grouped columns for each expiry on alternating sides. Each expiry group contains: CE OI, PE OI, CE OI Change, PE OI Change, CE LTP, PE LTP. The table supports the same configurable strike range as the main OI chain (ATM +/- N strikes, default: +/- 15). Use `@tanstack/react-table` for headless table logic with virtualized rendering via `@tanstack/react-virtual` for performance with large strike ranges. Column headers show the expiry date and type badge (Weekly/Monthly). |
| **FR-ME-011** | **Highlight Highest OI Across Expiries** | For each strike row, identify which expiry has the highest CE OI and which has the highest PE OI. Apply a bold border and subtle background highlight (green-50 for highest CE OI, red-50 for highest PE OI) to the cell containing the maximum value. This helps traders instantly see where the dominant positioning is concentrated for each strike. If two expiries have OI within 5% of each other, highlight both. |
| **FR-ME-012** | **Strike Row Formatting** | Rows display strike prices from ATM - N to ATM + N. ATM strike row has a yellow-50 background highlight and bold text. ITM regions are subtly shaded (cream for CE ITM on the left, cream for PE ITM on the right). All OI values use Indian number formatting (e.g., 12,45,600). OI Change values are color-coded: green for positive (new positions), red for negative (unwinding). LTP values show rupee symbol with 2 decimal places. |
| **FR-ME-013** | **Column Toggle and Reordering** | Provide a column visibility toggle (gear icon in table header) allowing users to show/hide specific columns per expiry group. Default visible: CE OI, PE OI, CE OI Change, PE OI Change. Optional (hidden by default): CE LTP, PE LTP, CE Volume, PE Volume, CE IV, PE IV. Users can also reorder expiry groups by dragging column group headers. Column preferences persist in localStorage. |
| **FR-ME-014** | **Difference Columns** | Optionally display computed difference columns between adjacent expiries. When enabled (via a "Show Diff" toggle), insert columns between each expiry group showing: CE OI Diff (Expiry2 CE OI - Expiry1 CE OI), PE OI Diff (Expiry2 PE OI - Expiry1 PE OI). Positive diff means more OI in the later expiry (positions already rolled). Negative diff means more OI still in the earlier expiry (rollover pending). Color: green for positive diff, red for negative diff. |

### 3.2 Comparison Charts

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-ME-015** | **Total OI Per Expiry Bar Chart** | Render a grouped bar chart showing total OI aggregated across all strikes for each selected expiry. Chart specifications: (1) **X-axis:** Expiry dates as categorical labels (e.g., "19 Feb (W)", "26 Feb (M)", "26 Mar (M)"). (2) **Y-axis:** Total OI in contracts, formatted in lakhs/crores (e.g., "1.2 Cr"). (3) **Bars per expiry:** two stacked or side-by-side bars: CE total OI (green, `hsl(142, 76%, 36%)`) and PE total OI (red, `hsl(0, 84%, 60%)`). (4) **Bar labels:** show exact value on top of each bar. (5) **Tooltip:** hover shows expiry date, CE OI (formatted), PE OI (formatted), Total OI, PCR for that expiry. (6) **Animation:** bars animate in from zero on initial render (500ms duration, ease-out). (7) Use Recharts `<BarChart>` with `<Bar>` components. Chart height: 300px minimum. Full width. |
| **FR-ME-016** | **OI Distribution Curve Overlay** | Render a multi-line chart showing OI distribution across strikes for each expiry as separate colored lines. Chart specifications: (1) **X-axis:** Strike prices (ascending). Tick labels at every 5th strike. ATM strike highlighted with a vertical reference line (dashed, gray). (2) **Y-axis:** OI per strike (contracts), auto-scaled. (3) **Lines:** one line per expiry, each in a distinct color: Expiry 1 = blue (`hsl(217, 91%, 60%)`), Expiry 2 = orange (`hsl(25, 95%, 53%)`), Expiry 3 = green (`hsl(142, 71%, 45%)`), Expiry 4 = purple (`hsl(263, 70%, 50%)`). (4) **Toggle:** separate CE and PE views via radio buttons: "CE OI" / "PE OI" / "Both" (CE as solid lines, PE as dashed lines). (5) **Tooltip:** crosshair tooltip showing strike price and OI for each expiry at the hovered strike. (6) **Peak markers:** mark the strike with maximum OI for each expiry line with a dot and label. (7) Use Recharts `<LineChart>` with `<Line>` per expiry. Chart height: 350px minimum. |
| **FR-ME-017** | **PCR Comparison Across Expiries** | Render a comparison view showing PCR for each selected expiry. Display as: (1) **Bar chart:** horizontal bars, one per expiry, colored by PCR zone (green > 1.2, amber 0.8-1.2, red < 0.8). Bar length proportional to PCR value. Reference lines at 0.8 and 1.2. (2) **Table below chart:** Expiry | Total CE OI | Total PE OI | OI PCR | Volume PCR | Interpretation. (3) **Divergence detection:** if the near-week PCR is in a different zone than the monthly PCR (e.g., weekly bearish, monthly bullish), display a prominent note: "PCR Divergence: Near weekly is bearish (0.72) while monthly is bullish (1.35) -- short-term bearish positioning with longer-term bullish conviction." (4) Use Recharts `<BarChart>` with horizontal layout. Chart height: 200px. |
| **FR-ME-018** | **Max Pain Comparison Across Expiries** | Display the Max Pain strike for each selected expiry in a comparison view. (1) **Summary table:** Expiry | Max Pain Strike | Spot Distance (pts) | Spot Distance (%) | Direction (Above/Below). (2) **Visual:** Render a horizontal number line representing strike prices. Mark the spot price with a prominent blue diamond. Mark each expiry's max pain with a colored triangle (using the same expiry color scheme as FR-ME-016). Label each marker with the expiry short name. (3) **Convergence indicator:** if all max pain strikes cluster within a narrow range (within 2 strikes of each other), display: "Max Pain Convergence: All expiries point to {strike range} as the equilibrium zone." If they diverge significantly (spread > 5 strikes), display: "Max Pain Divergence: Near-term max pain at {X}, far-term at {Y} -- market structure differs across time horizons." (4) Reuse the max pain calculation engine from `02-pcr-maxpain-buildup.md` (FR-MP-002) for each expiry independently. |

### 3.3 OI Concentration

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-ME-020** | **OI Concentration Summary** | Display a summary card showing which expiry holds the maximum total OI (CE + PE combined). Format: "Maximum OI Concentration: 26 Feb Monthly -- 45.2L CE + 52.8L PE = 98.0L total (58.3% of all expiries)". The card uses the expiry's assigned color as an accent. Include a brief interpretation: "The majority of open interest is concentrated in the monthly expiry, indicating that institutional positioning is anchored to the monthly settlement." Update in real-time as OI data refreshes. |
| **FR-ME-021** | **OI Percentage Distribution** | Calculate and display the percentage of total OI held in each selected expiry. Formula: `expiry_pct = (expiry_total_oi / sum_all_expiries_total_oi) * 100`. Display as a horizontal stacked bar: each segment represents one expiry, colored per the expiry color scheme, with percentage labels inside each segment. Also display as a data row: "Near: 22.5% | Next: 15.3% | Monthly: 48.7% | Far: 13.5%". Normal distribution: monthly typically holds 40-60%, near weekly 15-30%. Abnormal distribution detection: if near weekly holds > 40% of total OI, display a warning: "Unusually high near-week concentration -- potential for volatile expiry-day moves." |
| **FR-ME-022** | **OI Distribution Donut Chart** | Render a donut chart showing OI distribution across expiries. Chart specifications: (1) **Segments:** one per expiry, sized proportionally to total OI. Colors match the expiry color scheme. (2) **Center label:** show the currently hovered expiry's details (expiry date, total OI, percentage). Default center: total OI across all expiries. (3) **Legend:** below the chart, list each expiry with its color swatch, date, total OI, and percentage. (4) **Two charts side by side:** one for CE OI distribution, one for PE OI distribution, to show if calls and puts have different concentration patterns. (5) Use Recharts `<PieChart>` with `<Pie innerRadius={60} outerRadius={100}>`. Chart dimensions: 280px x 280px per donut. |
| **FR-ME-023** | **OI Migration Tracking** | Track how OI shifts from the current expiry to the next expiry over time, particularly in the 3-5 days leading up to expiry. Visualization: (1) **Stacked area chart:** X-axis = time (hourly intervals over the last 5 trading days), Y-axis = total OI. Each expiry is a stacked area in its assigned color. As expiry approaches, the current expiry's area should shrink while the next expiry's area grows. (2) **Migration rate:** calculate the rate of OI transfer: `migration_rate = (decrease_in_current_expiry_oi / increase_in_next_expiry_oi) * 100` over the last N hours. A rate > 80% indicates clean rollover (positions closing in current and reopening in next). A rate < 50% indicates net position reduction (traders exiting without re-entering). (3) **Data source:** requires historical OI snapshots stored at hourly intervals in the `oi_snapshots` table. |

---

## 4. Rollover Analysis

### 4.1 What is Rollover

When a weekly or monthly expiry approaches, traders close (square off) positions in the expiring series and open new equivalent positions in the next series. This process is called "rollover." Tracking rollover activity reveals:

- **Market conviction:** High rollover with stable or increasing OI suggests traders are confident in their positions and want to maintain exposure. Low rollover suggests uncertainty or profit-taking.
- **Rollover cost dynamics:** The price difference between the current and next expiry (the "spread") indicates the cost of carrying positions forward. Widening spreads may indicate increasing uncertainty or demand for the next series.
- **Rollover timing:** Most rollover activity occurs 1-3 days before expiry. Early rollover (4-5 days before) can indicate institutional activity, while last-day rollover indicates retail activity.

### 4.2 Rollover Metrics

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-ME-030** | **Rollover Percentage Calculation** | Calculate the rollover percentage as: `rollover_pct = (next_expiry_total_oi / current_expiry_total_oi) * 100`. This metric shows how much of the current expiry's positioning has been replicated in the next expiry. A rollover of 80% means 80% of the current expiry's OI equivalent exists in the next expiry. Calculate separately for: (1) Total OI (CE + PE combined), (2) CE OI only, (3) PE OI only, (4) Futures OI (if futures data is available). Display with one decimal place: "Rollover: 72.5%". Note: rollover can exceed 100% if the next expiry accumulates more OI than the current expiry holds, indicating fresh position addition beyond rollover. |
| **FR-ME-031** | **Rollover Tracking Over Time** | Track rollover percentage at regular intervals (every 30 minutes during market hours) over the last N trading days before expiry (configurable, default: 5 days). Store each snapshot in the `oi_analytics` table: `{ underlying, current_expiry, next_expiry, timestamp, current_oi_total, next_oi_total, rollover_pct, ce_rollover_pct, pe_rollover_pct }`. Display the rollover trajectory as a line chart showing how rollover builds up over time. Typical pattern: gradual increase from ~20% (5 days before) to ~75-90% (on expiry day). Deviation from this pattern (e.g., sudden jump or stagnation) is noteworthy and should be flagged. |
| **FR-ME-032** | **Historical Rollover Comparison** | Compare the current expiry cycle's rollover trajectory against the historical average. Calculate the average rollover percentage at each time point (e.g., "3 days before expiry at 11:00 AM") using data from the last 8-12 expiry cycles. Display two lines on the same chart: (1) current rollover trajectory (solid line), (2) historical average trajectory (dashed line with shaded confidence band showing +/- 1 standard deviation). If current rollover is significantly above average (> 1 std dev): display "Rollover Above Average -- strong position continuation." If below average: "Rollover Below Average -- potential position reduction or uncertainty." Data source: historical `oi_analytics` snapshots aggregated by days-to-expiry. |
| **FR-ME-033** | **Separate CE and PE Rollover** | Track and display rollover percentages separately for Calls and Puts. This reveals directional bias in rollover activity. Display as two parallel metrics: "CE Rollover: 68.2% | PE Rollover: 81.5%". Interpretation logic: (1) If PE rollover >> CE rollover (difference > 15%): "Put positions rolling over more aggressively than calls -- bearish positioning being maintained." (2) If CE rollover >> PE rollover: "Call positions rolling over more aggressively -- bullish positioning being maintained." (3) If roughly equal (within 10%): "Balanced rollover across calls and puts -- no directional bias in rollover." Display the difference as a "Rollover Skew" metric: `rollover_skew = CE_rollover_pct - PE_rollover_pct`. Positive skew = call-heavy rollover, negative skew = put-heavy rollover. |
| **FR-ME-034** | **Rollover Cost Calculation** | Calculate the rollover cost (also called the "spread" or "calendar spread") as the price difference between the same strike option in the current expiry and the next expiry. Formula: `rollover_cost = next_expiry_ltp - current_expiry_ltp` for the ATM strike. Calculate for both CE and PE ATM options. Display: "CE Rollover Cost: +₹45.50 | PE Rollover Cost: +₹38.75". The rollover cost represents the time value premium for the additional time in the next expiry. A high rollover cost indicates high implied volatility in the next series or strong demand for the next expiry. Track rollover cost over time: as expiry approaches, current expiry premium decays to near-zero (theta decay), so the rollover cost approaches the full premium of the next expiry. Also calculate rollover cost as a percentage of the current expiry LTP: `rollover_cost_pct = (rollover_cost / current_expiry_ltp) * 100`. |

### 4.3 Rollover Dashboard

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-ME-035** | **Rollover Progress Bar** | Display a prominent progress bar showing the current overall rollover state. Specifications: (1) **Bar:** horizontal, full width of the rollover section. Height: 32px. Background: gray-200. Fill color transitions from red (0-30%) to amber (30-60%) to green (60-100%). (2) **Label inside bar:** "Rollover: 72.5%" in bold white text, centered. (3) **Markers:** vertical tick marks at 25%, 50%, 75%, and historical average. The historical average marker is a small triangle below the bar with a label "Avg: 68%". (4) **Tooltip on hover:** shows current rollover %, historical average, CE rollover, PE rollover, rollover cost. (5) **Animation:** bar width animates smoothly when rollover % changes (300ms transition). (6) Use a custom component built with shadcn/ui `<Progress>` as a base, extended with color transitions and markers. |
| **FR-ME-036** | **Rollover Timeline Chart** | Render a line chart showing rollover percentage over the last N trading days leading up to expiry. Chart specifications: (1) **X-axis:** time, spanning from 5 trading days before expiry to expiry day. Label format: "Mon 17 Feb", "Tue 18 Feb", etc., with intraday time marks at 2-hour intervals. (2) **Y-axis:** rollover percentage (0% to 120%). Grid lines at 20% intervals. (3) **Lines:** Total rollover (thick blue line), CE rollover (green dashed line), PE rollover (red dashed line). (4) **Reference line:** horizontal dashed line at the historical average final rollover (e.g., 78%). (5) **Current position marker:** a pulsing dot at the current data point. (6) **Tooltip:** hover shows timestamp, total rollover %, CE rollover %, PE rollover %, rollover cost at that time. (7) Use Recharts `<LineChart>`. Chart height: 350px. |
| **FR-ME-037** | **Historical Average Comparison Overlay** | On the rollover timeline chart (FR-ME-036), overlay the historical average rollover curve. Specifications: (1) **Average line:** gray dashed line showing the average rollover % at each time point across the last 8 expiry cycles. (2) **Confidence band:** light gray shaded area showing +/- 1 standard deviation from the mean. (3) **Current vs average annotation:** at the current time point, show a label: "+4.5% above average" or "-3.2% below average" with appropriate color (green above, red below). (4) The overlay can be toggled on/off via a "Show Historical Avg" checkbox above the chart. Default: on. |
| **FR-ME-038** | **Rollover Day Identification** | Identify and highlight the "rollover day" -- the trading day with the maximum rollover activity (largest single-day increase in rollover %). Typically this is 1-2 trading days before expiry. Display: "Peak Rollover Day: Wednesday 18 Feb -- rollover jumped 22.5% (from 48.3% to 70.8%)." On the rollover timeline chart, highlight the peak rollover day's region with a subtle yellow background band. If the peak rollover day has not yet occurred for the current cycle (i.e., still approaching expiry), show the predicted peak day based on historical patterns: "Expected Peak Rollover: Tomorrow (Wed 18 Feb) based on historical patterns." |

### 4.4 Rollover Table

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-ME-039** | **Rollover Summary Table** | Display a summary table comparing rollover metrics across all selected expiries. Table structure: each row represents one expiry date. Columns: (1) **Expiry:** date with Weekly/Monthly badge, (2) **Total CE OI:** formatted in Indian number system (e.g., 12,34,567), (3) **Total PE OI:** same format, (4) **CE Rollover %:** rollover from this expiry to the next expiry for calls, or "--" if this is the current (expiring) series, (5) **PE Rollover %:** same for puts, (6) **Rollover Cost CE:** ATM CE spread in rupees, (7) **Rollover Cost PE:** ATM PE spread in rupees. The first row (current expiry) shows "--" for rollover % since rollover is measured FROM this expiry. Subsequent rows show their rollover relative to the current expiry. Color-code rollover %: green >= 70%, amber 40-70%, red < 40%. Example: |

```
| Expiry                    | Total CE OI  | Total PE OI  | CE Roll % | PE Roll % | Roll Cost CE | Roll Cost PE |
|---------------------------|-------------|-------------|-----------|-----------|-------------|-------------|
| 19 Feb (Thu) -- Weekly    | 12,34,567    | 15,67,890    | --         | --         | --           | --           |
| 26 Feb (Thu) -- Monthly   | 5,67,890     | 7,89,012     | 46.0%      | 50.3%      | +₹45.50      | +₹38.75      |
| 26 Mar (Thu) -- Monthly   | 2,34,567     | 3,45,678     | 19.0%      | 22.0%      | +₹125.75     | +₹98.40      |
```

---

## 5. Time Decay Analysis

### 5.1 Theta / Time Value Comparison

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-ME-040** | **Time Value Across Expiries** | For ATM and near-ATM options (ATM +/- 3 strikes), display the time value (extrinsic value) for each selected expiry. Time value formula: `time_value = option_premium - intrinsic_value`, where `intrinsic_value = max(0, spot - strike)` for CE and `max(0, strike - spot)` for PE. For ATM options, intrinsic value is approximately zero, so time value ~ premium. Display as a table: Strike | Expiry 1 CE TV | Expiry 1 PE TV | Expiry 2 CE TV | Expiry 2 PE TV | ... This shows how much "time premium" each expiry commands, illustrating the time-value curve. Near-expiry ATM options should have significantly less time value than far-expiry. Update in real-time as LTP changes. |
| **FR-ME-041** | **Time Value Decay Curve** | Render a chart showing how ATM time value decreases as expiry approaches, for each selected expiry. Chart specifications: (1) **X-axis:** days to expiry (DTE), descending from right (far DTE) to left (0 DTE). (2) **Y-axis:** time value in rupees. (3) **Lines:** one line per selected expiry, colored per expiry scheme. Each line shows the current time value plotted at its current DTE position. Additionally, overlay a theoretical time decay curve: `time_value_theoretical = ATM_IV * spot * sqrt(DTE/365) * 0.4` (simplified Black-Scholes approximation for ATM options). (4) **Key insight:** the chart shows whether current time values align with theoretical decay or deviate (indicating IV changes). (5) Use Recharts `<LineChart>`. Chart height: 300px. |
| **FR-ME-042** | **Implied Volatility Comparison** | Display the ATM Implied Volatility for each selected expiry side by side. Data source: Flattrade `GetOptionGreek` API (FR-OI-061 from the OI Chain document). Display as: (1) **Table row:** Expiry | ATM CE IV | ATM PE IV | Average IV. (2) **Bar chart:** one bar per expiry, bar height = average ATM IV. Color-code bars: higher IV = warmer colors (red/orange), lower IV = cooler colors (blue/green). (3) **IV differential:** show the difference between nearest and farthest expiry IV: "Near-Far IV Spread: +3.2% (Near IV 18.5% vs Far IV 15.3%)." A positive spread (near > far) indicates inverted term structure (event risk). A negative spread (far > near) is normal (contango). |
| **FR-ME-043** | **Greeks Data Fetching** | Fetch option Greeks (Theta, Delta, Gamma, Vega, IV) from Flattrade's `GetOptionGreek` API for each selected expiry's ATM and near-ATM strikes. API call pattern: batch requests for all required strikes across all selected expiries. Refresh every 30 seconds. Cache in frontend state with a staleness indicator. If Flattrade is not connected, display: "Greeks data unavailable -- connect Flattrade broker for IV and Greeks analysis." Show a loading skeleton while Greeks are being fetched. Display a "Last Greeks Update: 10:32:15 AM" timestamp. If data is older than 5 minutes, show a warning badge: "Greeks data may be stale." |
| **FR-ME-044** | **Theta Comparison Table** | Display Theta values for ATM options across all selected expiries. Table: Expiry | CE Theta | PE Theta | Combined Theta | DTE | Theta/Day as % of Premium. The Theta/Day as % metric shows what percentage of the option premium decays each day: `theta_pct = (abs(theta) / premium) * 100`. Near-expiry options will have much higher theta_pct (e.g., 5-10% per day) compared to far-expiry (1-2% per day). Highlight expiries where theta_pct > 5% in red to warn about aggressive time decay. |

### 5.2 Term Structure

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-ME-045** | **IV Term Structure Chart** | Render the IV Term Structure chart, which is the cornerstone of multi-expiry volatility analysis. Chart specifications: (1) **X-axis:** expiry dates (chronological, left to right). Each expiry is a point on the X-axis, with labels showing the date and DTE. (2) **Y-axis:** ATM Implied Volatility (%). Range auto-scaled with padding. (3) **Line:** connect the IV data points with a line and markers (circles at each data point). Line color: blue. Data points use the expiry color scheme. (4) **Markers:** each data point shows the IV value as a label above the marker. (5) **Reference lines:** horizontal dashed lines at the 30-day historical average IV and 60-day historical average IV, if available. (6) **Tooltip:** hover shows expiry date, DTE, ATM CE IV, ATM PE IV, Average IV, VIX (if available). (7) Use Recharts `<LineChart>`. Chart height: 300px, full width. |
| **FR-ME-046** | **Normal Term Structure Detection** | Detect and label the "normal" (contango-like) term structure where IV increases with DTE: far-month IV > near-month IV. Detection logic: if each successive expiry has equal or higher IV than the previous (within a 1% tolerance), classify as "Normal." Display a green badge: "Term Structure: Normal (Contango)". Interpretation text: "Implied volatility increases with time -- this is the typical market condition. No unusual near-term event risk is being priced in. Far-month options command a higher volatility premium." |
| **FR-ME-047** | **Inverted Term Structure Detection** | Detect and label the "inverted" (backwardation-like) term structure where near-month IV > far-month IV. Detection logic: if the nearest expiry IV exceeds the farthest expiry IV by more than 2 percentage points, classify as "Inverted." Display a red badge: "Term Structure: Inverted (Backwardation)". Interpretation text: "Near-term implied volatility exceeds far-term -- the market is pricing in a significant near-term event (e.g., budget, RBI policy, earnings). Near-expiry options are relatively expensive. Consider selling near-term premium or buying far-term for relative value." Include an alert trigger (toast notification) when the term structure inverts during a trading session. |
| **FR-ME-048** | **Flat Term Structure Detection** | Detect and label the "flat" term structure where IV is similar across all expiries. Detection logic: if the difference between the highest and lowest IV across all selected expiries is less than 2 percentage points, classify as "Flat." Display an amber badge: "Term Structure: Flat". Interpretation text: "Implied volatility is similar across all expiries -- the market sees consistent uncertainty across time horizons. No specific near-term event is being priced distinctly." |
| **FR-ME-049** | **Term Structure Classification Display** | Display the term structure classification prominently at the top of the Time Decay section. Include: (1) **Classification badge:** colored pill (green/red/amber as per FR-ME-046/047/048). (2) **IV values summary:** "Near: 18.5% | Next: 17.2% | Monthly: 16.8% | Far: 15.3%". (3) **Slope metric:** `term_structure_slope = (far_iv - near_iv) / near_iv * 100`. Positive slope = normal, negative slope = inverted. Display: "Slope: -3.2% (inverted)". (4) **Interpretation paragraph:** dynamically generated based on classification (see FR-ME-046/047/048). (5) **Historical context:** "This is the 3rd consecutive day of inverted term structure" or "Term structure normalized today after 2 days of inversion." Requires storing daily term structure classifications in the `oi_analytics` table. |

### 5.3 Calendar Spread Opportunities

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-ME-050** | **Calendar Spread Identification** | Identify potential calendar spread (time spread) opportunities when the IV differential between near and far expiries is unusually large. A calendar spread involves selling the near-expiry option and buying the far-expiry option at the same strike. Detection criteria: (1) **ATM IV differential > 3 percentage points** between any two adjacent expiries. (2) **The near expiry has higher IV** (selling expensive near, buying cheaper far). (3) **Sufficient liquidity:** both options must have OI > 10,000 contracts and bid-ask spread < 2% of LTP. When detected, display a card: "Calendar Spread Opportunity: Sell NIFTY 24,000 CE 19 Feb (IV: 19.2%) / Buy NIFTY 24,000 CE 26 Feb (IV: 15.8%) -- IV Differential: 3.4%." |
| **FR-ME-051** | **Calendar Spread P&L Estimation** | For each identified calendar spread opportunity, estimate the potential P&L at various underlying price levels at the near expiry date. Use a simplified model: (1) Near-expiry option value at expiry = intrinsic value only (time value = 0). (2) Far-expiry option value at near expiry = estimated using Black-Scholes with reduced DTE and assumed IV. (3) Display a P&L table: Spot at Near Expiry | Near Option P&L | Far Option Estimated Value | Net P&L. Show for spot = ATM -3%, ATM -1%, ATM, ATM +1%, ATM +3%. (4) Also show a simple P&L chart: X-axis = spot price at near expiry, Y-axis = estimated net P&L. The typical calendar spread P&L is tent-shaped (max profit near ATM, losses if spot moves significantly). (5) Disclaimer: "P&L estimates are theoretical and assume constant IV for the far-expiry option. Actual results may vary." |
| **FR-ME-052** | **Term Structure Alert** | Trigger an alert when the IV term structure changes classification (normal to inverted, or vice versa) or when the term structure slope exceeds configurable thresholds. Alert conditions: (1) **Inversion alert:** near-month IV exceeds far-month IV by > 3% (configurable). Toast: "IV Term Structure Inverted -- near-term IV (19.2%) exceeds far-term (15.8%). Possible event-driven volatility spike." (2) **Normalization alert:** previously inverted term structure returns to normal. Toast: "IV Term Structure Normalized -- near-term event risk dissipating." (3) **Steep contango alert:** far-month IV exceeds near-month by > 5%. Toast: "Steep IV Term Structure -- far-month volatility premium unusually high." (4) Alert cooldown: 30 minutes between repeated alerts for the same condition. (5) Configurable in Settings alongside other OI alerts (FR-OIA-005 from `02-pcr-maxpain-buildup.md`). |

---

## 6. Expiry Day Analysis

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-ME-060** | **Expiry Day Mode Activation** | Automatically detect when the current trading day is an expiry day for the selected underlying. Detection: compare today's date against the expiry dates in the instrument master. If today matches any expiry date, activate "Expiry Day Mode." Activation behavior: (1) Show a prominent banner at the top of the Multi-Expiry tab: "EXPIRY DAY -- {underlying} {expiry_date} options expire today." Banner color: red-100 background with red-600 text. (2) Auto-switch the comparison view to focus on the expiring series and the next series only (2-expiry comparison). (3) Enable expiry-day specific widgets (OI unwinding tracker, gamma exposure, max pain convergence). (4) If today is NOT an expiry day, the Expiry Day section shows: "No expiry today. Next expiry: {date} ({N} days away)." |
| **FR-ME-061** | **OI Unwinding Tracker** | On expiry day, track how OI in the expiring series decreases throughout the day as positions are squared off or settle. Visualization: (1) **Area chart:** X-axis = time (9:15 AM to 3:30 PM), Y-axis = total OI in the expiring series. The area should shrink from left to right as OI decreases. Color: red area for OI remaining, green fill for OI already unwound. (2) **Stats card:** "OI at Open: 45.2L | Current OI: 28.7L | Unwound: 16.5L (36.5%) | Rate: 2.8L/hour." (3) **Separate CE and PE tracking:** two parallel area charts or a stacked area showing CE OI unwinding (green) and PE OI unwinding (red) simultaneously. (4) **OI by time remaining:** show the expected OI decay curve based on historical patterns (overlay as a dashed line). (5) Data source: real-time OI from WebSocket, sampled every 5 minutes and stored for the chart. |
| **FR-ME-062** | **Max Pain Convergence Tracker** | On expiry day, track whether the spot price is converging toward the max pain strike -- a phenomenon observed on many expiry days due to option seller hedging activity. Visualization: (1) **Dual-axis chart:** X-axis = time (9:15 AM to 3:30 PM). Left Y-axis = spot price. Right Y-axis = max pain strike. Two lines: spot price (blue, volatile) and max pain (green, step-like as it shifts with OI changes). (2) **Distance metric:** continuously calculate and display the distance between spot and max pain: "Spot-MaxPain Gap: ₹75 (0.31%) -- Converging" or "-- Diverging". (3) **Convergence indicator:** if the gap is decreasing over the last 1 hour, display a green "Converging" badge. If increasing, display a red "Diverging" badge. If stable, display amber "Range-bound". (4) **Historical convergence rate:** "In the last 12 expiries, spot converged to within 0.5% of max pain in 8 cases (66.7%)." |
| **FR-ME-063** | **Gamma Exposure Estimation** | Estimate and display the net gamma exposure (GEX) for the expiring series, which indicates the potential for volatility on expiry day. High gamma near ATM on expiry day means market makers must aggressively hedge, amplifying price moves. Calculation: (1) For each strike: `strike_gex = gamma * oi * spot * spot * 0.01 * lot_size`. (2) CE gamma contributes positive GEX (market makers are long gamma from long calls / short gamma from short calls -- assume net short gamma for writers). (3) PE gamma contributes negative GEX. (4) **Net GEX:** `net_gex = Sigma(ce_gex) - Sigma(pe_gex)`. (5) **Display:** "Net Gamma Exposure: Rs.{value} Cr" with interpretation: positive GEX = dealers are long gamma (stabilizing, lower vol expected), negative GEX = dealers are short gamma (destabilizing, higher vol expected). (6) **GEX by strike chart:** bar chart showing GEX per strike, identifying the "gamma flip point" where GEX changes sign. (7) Data source: gamma values from Flattrade `GetOptionGreek` API. (8) Refresh every 60 seconds on expiry day. |
| **FR-ME-064** | **Expiry Day Mode Toggle** | Provide a manual "Expiry Day Mode" toggle button that can be activated on any day (not just expiry day) to focus all views on the current + next expiry only. Use case: traders may want the simplified 2-expiry view on the day before expiry or during high-activity periods. Toggle behavior: (1) When ON: hide far-month and additional expiry data; focus all charts, tables, and metrics on current and next expiry. Simplify the comparison table to 2 columns. Enable the OI Unwinding and Gamma Exposure widgets even if today is not technically expiry day. (2) When OFF: restore the full multi-expiry view with all selected expiries. (3) Display: shadcn/ui `<Switch>` component with label "Expiry Day Mode". Position: top-right of the Multi-Expiry section, next to the expiry selector. (4) If today IS an expiry day and this toggle is forced OFF, still show the expiry day banner but allow the full multi-expiry view. |

---

## 7. TypeScript Interfaces

### 7.1 Core Data Types

```typescript
// ============================================================
// Expiry-related types
// ============================================================

/** Expiry type classification */
type ExpiryType = 'weekly' | 'monthly';

/** Expiry label for display */
type ExpiryLabel = 'near' | 'next' | 'monthly' | 'far';

/** Available expiry information */
interface ExpiryInfo {
  /** Expiry date in YYYY-MM-DD format */
  expiry_date: string;
  /** Day of week: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' */
  day_of_week: string;
  /** Weekly or monthly expiry */
  expiry_type: ExpiryType;
  /** Descriptive label */
  label: ExpiryLabel;
  /** Display string, e.g., "19 Feb 2026 (Thu) -- Weekly" */
  display: string;
  /** Calendar days to expiry */
  days_to_expiry: number;
  /** Trading days to expiry (excludes weekends & holidays) */
  trading_days_to_expiry: number;
  /** Whether this expiry is today */
  is_expiry_day: boolean;
  /** Total CE OI across all strikes for this expiry */
  total_ce_oi: number;
  /** Total PE OI across all strikes for this expiry */
  total_pe_oi: number;
}

// ============================================================
// Cross-Expiry Comparison types
// ============================================================

/** OI data for a single option at a specific strike and expiry */
interface StrikeExpiryOI {
  /** Open interest in contracts */
  oi: number;
  /** OI change from previous close */
  oi_change: number;
  /** OI change percentage */
  oi_change_pct: number;
  /** Last traded price */
  ltp: number;
  /** LTP change from previous close */
  ltp_change: number;
  /** Today's traded volume */
  volume: number;
  /** Implied Volatility (from Greeks API, nullable) */
  iv: number | null;
  /** Theta (from Greeks API, nullable) */
  theta: number | null;
  /** Delta (from Greeks API, nullable) */
  delta: number | null;
  /** Gamma (from Greeks API, nullable) */
  gamma: number | null;
}

/** One row in the cross-expiry comparison table */
interface CrossExpiryStrikeRow {
  /** Strike price */
  strike: number;
  /** Whether this is the ATM strike */
  is_atm: boolean;
  /** CE ITM flag (strike < spot) */
  ce_itm: boolean;
  /** PE ITM flag (strike > spot) */
  pe_itm: boolean;
  /** CE data per expiry, keyed by expiry_date string */
  ce: Record<string, StrikeExpiryOI>;
  /** PE data per expiry, keyed by expiry_date string */
  pe: Record<string, StrikeExpiryOI>;
}

/** Full cross-expiry comparison response */
interface CrossExpiryComparison {
  /** Selected underlying symbol */
  underlying: string;
  /** Current spot price */
  spot_price: number;
  /** ATM strike for the current spot */
  atm_strike: number;
  /** Lot size */
  lot_size: number;
  /** Selected expiry dates being compared */
  expiries: ExpiryInfo[];
  /** Strike-by-strike comparison data */
  strikes: CrossExpiryStrikeRow[];
  /** Timestamp of data computation */
  computed_at: string;
}

// ============================================================
// OI Concentration types
// ============================================================

/** OI distribution across expiries */
interface OIConcentration {
  /** Per-expiry OI breakdown */
  expiry_breakdown: ExpiryOIBreakdown[];
  /** Total OI across all selected expiries */
  total_oi_all_expiries: number;
  /** Expiry with maximum OI */
  max_oi_expiry: string;
  /** Percentage of OI in the max expiry */
  max_oi_pct: number;
  /** Whether distribution is abnormal */
  is_abnormal: boolean;
  /** Abnormality description, if any */
  abnormality_note: string | null;
}

interface ExpiryOIBreakdown {
  expiry_date: string;
  expiry_type: ExpiryType;
  label: ExpiryLabel;
  ce_oi: number;
  pe_oi: number;
  total_oi: number;
  /** Percentage of total OI in this expiry */
  pct_of_total: number;
  pcr: number;
}

// ============================================================
// Rollover types
// ============================================================

/** Rollover snapshot at a point in time */
interface RolloverSnapshot {
  /** Timestamp of this snapshot */
  timestamp: string;
  /** Current (expiring) series expiry date */
  current_expiry: string;
  /** Next series expiry date */
  next_expiry: string;
  /** Total OI in current expiry (CE + PE) */
  current_oi_total: number;
  /** Total OI in next expiry (CE + PE) */
  next_oi_total: number;
  /** Overall rollover percentage */
  rollover_pct: number;
  /** CE-specific rollover percentage */
  ce_rollover_pct: number;
  /** PE-specific rollover percentage */
  pe_rollover_pct: number;
  /** Rollover skew (CE roll - PE roll) */
  rollover_skew: number;
  /** ATM CE rollover cost (next LTP - current LTP) */
  ce_rollover_cost: number;
  /** ATM PE rollover cost */
  pe_rollover_cost: number;
}

/** Rollover analysis response */
interface RolloverAnalysis {
  underlying: string;
  current_expiry: string;
  next_expiry: string;
  /** Current snapshot */
  current: RolloverSnapshot;
  /** Historical snapshots for the rollover timeline */
  history: RolloverSnapshot[];
  /** Historical average rollover at this DTE */
  historical_avg_at_current_dte: number;
  /** Standard deviation of historical rollover at this DTE */
  historical_std_at_current_dte: number;
  /** Whether current rollover is above/below average */
  vs_average: 'above' | 'below' | 'normal';
  /** Percentage difference from historical average */
  vs_average_diff: number;
  /** Predicted peak rollover day */
  predicted_peak_day: string | null;
  /** Interpretation text */
  interpretation: string;
}

/** Rollover table row (one per expiry) */
interface RolloverTableRow {
  expiry_date: string;
  expiry_type: ExpiryType;
  label: ExpiryLabel;
  total_ce_oi: number;
  total_pe_oi: number;
  /** CE rollover % from this expiry to the next, null for current */
  ce_rollover_pct: number | null;
  /** PE rollover % from this expiry to the next, null for current */
  pe_rollover_pct: number | null;
  /** ATM CE rollover cost in rupees, null for current */
  ce_rollover_cost: number | null;
  /** ATM PE rollover cost in rupees, null for current */
  pe_rollover_cost: number | null;
}

// ============================================================
// Time Decay / Term Structure types
// ============================================================

/** Time value for a single strike across expiries */
interface TimeValueComparison {
  strike: number;
  is_atm: boolean;
  /** Time value per expiry, keyed by expiry_date */
  ce_time_value: Record<string, number>;
  pe_time_value: Record<string, number>;
  ce_premium: Record<string, number>;
  pe_premium: Record<string, number>;
  ce_intrinsic: Record<string, number>;
  pe_intrinsic: Record<string, number>;
}

/** IV Term Structure data point */
interface TermStructurePoint {
  expiry_date: string;
  days_to_expiry: number;
  atm_ce_iv: number;
  atm_pe_iv: number;
  /** Average of CE and PE ATM IV */
  avg_iv: number;
  atm_ce_theta: number;
  atm_pe_theta: number;
  /** Theta as percentage of premium */
  ce_theta_pct: number;
  pe_theta_pct: number;
}

/** Term Structure classification */
type TermStructureType = 'normal' | 'inverted' | 'flat';

/** Full term structure analysis response */
interface TermStructureAnalysis {
  underlying: string;
  spot_price: number;
  atm_strike: number;
  /** Data points for each expiry */
  points: TermStructurePoint[];
  /** Classification of the term structure */
  classification: TermStructureType;
  /** Slope metric: (far_iv - near_iv) / near_iv * 100 */
  slope_pct: number;
  /** Interpretation text */
  interpretation: string;
  /** Consecutive days with current classification */
  consecutive_days: number;
  /** Historical average IV for reference */
  historical_avg_iv_30d: number | null;
  historical_avg_iv_60d: number | null;
}

// ============================================================
// Calendar Spread types
// ============================================================

/** Calendar spread opportunity */
interface CalendarSpreadOpportunity {
  /** Strike price for the spread */
  strike: number;
  /** Option type */
  option_type: 'CE' | 'PE';
  /** Near (sell) expiry */
  near_expiry: string;
  near_iv: number;
  near_ltp: number;
  near_oi: number;
  near_bid_ask_spread_pct: number;
  /** Far (buy) expiry */
  far_expiry: string;
  far_iv: number;
  far_ltp: number;
  far_oi: number;
  far_bid_ask_spread_pct: number;
  /** IV differential (near - far) */
  iv_differential: number;
  /** Net debit to enter (far_ltp - near_ltp) */
  net_debit: number;
  /** Max profit estimate (at ATM at near expiry) */
  estimated_max_profit: number;
  /** P&L at various spot levels */
  pnl_estimates: CalendarSpreadPnL[];
}

interface CalendarSpreadPnL {
  /** Spot price at near expiry */
  spot_at_near_expiry: number;
  /** Spot as % move from current */
  spot_pct_move: number;
  /** Near option value at expiry (intrinsic only) */
  near_option_value: number;
  /** Estimated far option value (Black-Scholes) */
  far_option_estimated_value: number;
  /** Net P&L */
  net_pnl: number;
  /** P&L as % of net debit */
  pnl_pct: number;
}

// ============================================================
// Expiry Day types
// ============================================================

/** Expiry day analysis data */
interface ExpiryDayAnalysis {
  underlying: string;
  expiry_date: string;
  is_expiry_day: boolean;
  /** OI unwinding data */
  unwinding: OIUnwindingData;
  /** Max pain convergence data */
  max_pain_convergence: MaxPainConvergence;
  /** Gamma exposure data */
  gamma_exposure: GammaExposure;
}

/** OI unwinding tracker data */
interface OIUnwindingData {
  /** OI at market open (9:15 AM) */
  oi_at_open: number;
  /** Current OI */
  current_oi: number;
  /** OI already unwound */
  oi_unwound: number;
  /** Unwinding percentage */
  unwound_pct: number;
  /** Rate of unwinding (contracts per hour) */
  unwinding_rate_per_hour: number;
  /** CE-specific unwinding */
  ce_oi_at_open: number;
  ce_current_oi: number;
  ce_unwound_pct: number;
  /** PE-specific unwinding */
  pe_oi_at_open: number;
  pe_current_oi: number;
  pe_unwound_pct: number;
  /** Time series for charting (5-minute intervals) */
  timeline: Array<{
    timestamp: string;
    total_oi: number;
    ce_oi: number;
    pe_oi: number;
  }>;
}

/** Max pain convergence data */
interface MaxPainConvergence {
  /** Current max pain strike */
  max_pain_strike: number;
  /** Current spot price */
  spot_price: number;
  /** Gap between spot and max pain */
  gap_points: number;
  gap_pct: number;
  /** Convergence direction over last 1 hour */
  trend: 'converging' | 'diverging' | 'range_bound';
  /** Time series: spot vs max pain over the day */
  timeline: Array<{
    timestamp: string;
    spot_price: number;
    max_pain_strike: number;
    gap_points: number;
  }>;
  /** Historical convergence success rate */
  historical_convergence_rate: number;
  historical_convergence_sample_size: number;
}

/** Gamma exposure data */
interface GammaExposure {
  /** Net gamma exposure in rupee crores */
  net_gex_crores: number;
  /** Interpretation */
  gex_interpretation: 'long_gamma' | 'short_gamma' | 'neutral';
  /** Description text */
  interpretation_text: string;
  /** GEX per strike for charting */
  per_strike: Array<{
    strike: number;
    ce_gex: number;
    pe_gex: number;
    net_gex: number;
  }>;
  /** Gamma flip strike (where net GEX changes sign) */
  gamma_flip_strike: number | null;
  /** Last update timestamp */
  updated_at: string;
}
```

### 7.2 API Response Types

```typescript
// ============================================================
// API Response wrappers
// ============================================================

/** Standard API response envelope */
interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: string;
  timestamp: string;
}

/** Multi-expiry comparison API response */
type MultiExpiryComparisonResponse = ApiResponse<CrossExpiryComparison>;

/** Rollover API response */
type RolloverResponse = ApiResponse<RolloverAnalysis>;

/** Rollover history API response */
type RolloverHistoryResponse = ApiResponse<{
  underlying: string;
  expiry: string;
  snapshots: RolloverSnapshot[];
  historical_avg_curve: Array<{
    dte: number;
    avg_rollover_pct: number;
    std_dev: number;
  }>;
}>;

/** Term structure API response */
type TermStructureResponse = ApiResponse<TermStructureAnalysis>;

/** Expiry day analysis API response */
type ExpiryDayResponse = ApiResponse<ExpiryDayAnalysis>;

/** Greeks API response */
type GreeksResponse = ApiResponse<{
  underlying: string;
  expiry: string;
  greeks: Array<{
    strike: number;
    option_type: 'CE' | 'PE';
    iv: number;
    delta: number;
    gamma: number;
    theta: number;
    vega: number;
    updated_at: string;
  }>;
}>;
```

### 7.3 Zustand Store Types

```typescript
// ============================================================
// Multi-Expiry Zustand Store
// ============================================================

interface MultiExpiryStore {
  // --- State ---
  /** Currently selected underlying */
  underlying: string;
  /** All available expiries for the selected underlying */
  availableExpiries: ExpiryInfo[];
  /** Selected expiries for comparison (2-4) */
  selectedExpiries: string[];  // Array of expiry_date strings
  /** Cross-expiry comparison data */
  comparison: CrossExpiryComparison | null;
  /** OI concentration data */
  concentration: OIConcentration | null;
  /** Rollover analysis data */
  rollover: RolloverAnalysis | null;
  /** Term structure analysis data */
  termStructure: TermStructureAnalysis | null;
  /** Calendar spread opportunities */
  calendarSpreads: CalendarSpreadOpportunity[];
  /** Expiry day analysis (null if not expiry day) */
  expiryDay: ExpiryDayAnalysis | null;
  /** Whether expiry day mode is manually toggled on */
  expiryDayModeEnabled: boolean;
  /** Active sub-tab: comparison | rollover | timeDecay | expiryDay */
  activeSubTab: 'comparison' | 'rollover' | 'timeDecay' | 'expiryDay';
  /** Loading states */
  loading: {
    comparison: boolean;
    rollover: boolean;
    termStructure: boolean;
    expiryDay: boolean;
    greeks: boolean;
  };
  /** Error states */
  errors: {
    comparison: string | null;
    rollover: string | null;
    termStructure: string | null;
    expiryDay: string | null;
    greeks: string | null;
  };

  // --- Actions ---
  setUnderlying: (underlying: string) => void;
  setSelectedExpiries: (expiries: string[]) => void;
  addExpiry: (expiry: string) => void;
  removeExpiry: (expiry: string) => void;
  setActiveSubTab: (tab: MultiExpiryStore['activeSubTab']) => void;
  toggleExpiryDayMode: () => void;
  fetchAvailableExpiries: (underlying: string) => Promise<void>;
  fetchComparison: () => Promise<void>;
  fetchRollover: () => Promise<void>;
  fetchTermStructure: () => Promise<void>;
  fetchExpiryDay: () => Promise<void>;
  /** Called by WebSocket on OI update to refresh relevant data */
  onOIUpdate: (data: Record<string, StrikeExpiryOI>) => void;
}
```

---

## 8. UI Layout

### 8.1 Page Structure

The Multi-Expiry Analysis is the third tab within the OI Analysis page. The underlying selector and expiry selector are shared with the other OI tabs (OI Chain & Change, PCR/Max Pain/Buildup).

```
+------------------------------------------------------------------+
|  Header Bar: Logo | Navigation | Broker Status | Notifications    |
+------------------------------------------------------------------+
|  Top Bar: Underlying Selector | Spot Price | Spot Change          |
+------------------------------------------------------------------+
|  Tab Bar: [OI Chain & Change] [PCR/MaxPain] [Multi-Expiry] <--   |
+------------------------------------------------------------------+
|  Expiry Multi-Select: [Near +] [Next +] [Monthly] [Far]          |
|  Toggle: [Expiry Day Mode: OFF]                                   |
+------------------------------------------------------------------+
|  Sub-Tab Bar: [Comparison] [Rollover] [Time Decay] [Expiry Day]  |
+==================================================================+
|                                                                    |
|  === Comparison Sub-Tab ===                                        |
|  +--------------------------------------------------------------+ |
|  | OI Concentration Summary Card                                 | |
|  | Max OI: 26 Feb Monthly (58.3%) | Donut Charts (CE | PE)      | |
|  +--------------------------------------------------------------+ |
|  | Cross-Expiry Comparison Table (Full Width, Virtualized)       | |
|  | CE Data [Expiry1] | CE Data [Expiry2] | Strike | PE [Exp1]...| |
|  +--------------------------------------------------------------+ |
|  | Charts Row (2 columns):                                       | |
|  | [Total OI Bar Chart]  |  [OI Distribution Curves]             | |
|  +--------------------------------------------------------------+ |
|  | Charts Row (2 columns):                                       | |
|  | [PCR Comparison]      |  [Max Pain Comparison]                | |
|  +--------------------------------------------------------------+ |
|                                                                    |
|  === Rollover Sub-Tab ===                                          |
|  +--------------------------------------------------------------+ |
|  | Rollover Progress Bar (Full Width)                            | |
|  +--------------------------------------------------------------+ |
|  | Rollover Summary Table                                        | |
|  +--------------------------------------------------------------+ |
|  | Rollover Timeline Chart (Full Width, with Hist Avg Overlay)   | |
|  +--------------------------------------------------------------+ |
|  | Rollover Metrics Cards: CE Roll % | PE Roll % | Skew | Cost  | |
|  +--------------------------------------------------------------+ |
|                                                                    |
|  === Time Decay Sub-Tab ===                                        |
|  +--------------------------------------------------------------+ |
|  | Term Structure Classification Badge + IV Summary              | |
|  +--------------------------------------------------------------+ |
|  | IV Term Structure Chart (Full Width)                          | |
|  +--------------------------------------------------------------+ |
|  | Time Value Comparison Table                                   | |
|  +--------------------------------------------------------------+ |
|  | Theta Comparison Table                                        | |
|  +--------------------------------------------------------------+ |
|  | Calendar Spread Opportunities (Cards)                         | |
|  +--------------------------------------------------------------+ |
|                                                                    |
|  === Expiry Day Sub-Tab ===                                        |
|  +--------------------------------------------------------------+ |
|  | Expiry Day Banner (if applicable)                             | |
|  +--------------------------------------------------------------+ |
|  | OI Unwinding Chart + Stats                                    | |
|  +--------------------------------------------------------------+ |
|  | Max Pain Convergence Chart                                    | |
|  +--------------------------------------------------------------+ |
|  | Gamma Exposure Chart + Flip Point                             | |
|  +--------------------------------------------------------------+ |
|                                                                    |
+------------------------------------------------------------------+
```

### 8.2 Route Configuration

```
Route: /oi-analysis?tab=multi-expiry
Sub-routes via query parameter:
  /oi-analysis?tab=multi-expiry&sub=comparison   (default)
  /oi-analysis?tab=multi-expiry&sub=rollover
  /oi-analysis?tab=multi-expiry&sub=timeDecay
  /oi-analysis?tab=multi-expiry&sub=expiryDay
```

### 8.3 Component Specifications

| Component | shadcn/ui Base | Customization |
|---|---|---|
| Expiry Multi-Select | `<ToggleGroup type="multiple">` | Max 4 selections, colored pills with Weekly/Monthly badges |
| Sub-Tab Bar | `<Tabs>` | 4 tabs: Comparison, Rollover, Time Decay, Expiry Day |
| Comparison Table | `@tanstack/react-table` + `<Table>` | Virtualized rows, grouped column headers, sticky strike column |
| OI Donut Charts | Recharts `<PieChart>` | Inner radius 60, outer radius 100, center label |
| Total OI Bar Chart | Recharts `<BarChart>` | Stacked CE/PE bars per expiry, tooltips |
| OI Distribution Lines | Recharts `<LineChart>` | Multi-line overlay, peak markers |
| PCR Comparison | Recharts `<BarChart layout="vertical">` | Zone-colored bars, reference lines at 0.8 and 1.2 |
| Max Pain Visual | Custom SVG / Recharts `<ScatterChart>` | Number line with diamond (spot) and triangle (max pain) markers |
| Rollover Progress | shadcn/ui `<Progress>` extended | Color-transitioning fill, marker overlays, tooltip |
| Rollover Timeline | Recharts `<LineChart>` | Multi-line (total, CE, PE), confidence band area, pulsing current dot |
| Term Structure Chart | Recharts `<LineChart>` | Data point markers, reference lines, zone background bands |
| Calendar Spread Cards | shadcn/ui `<Card>` | Strike, IVs, P&L table, disclaimer |
| Expiry Day Banner | shadcn/ui `<Alert>` variant="destructive" | Red background, pulsing indicator |
| OI Unwinding Chart | Recharts `<AreaChart>` | Dual-tone area (unwound vs remaining) |
| Max Pain Convergence | Recharts `<ComposedChart>` | Line (spot) + Step (max pain), dual Y-axes |
| GEX Bar Chart | Recharts `<BarChart>` | Per-strike bars, positive/negative coloring, flip-point marker |
| Expiry Day Toggle | shadcn/ui `<Switch>` | Right-aligned, with label |
| Column Toggle | shadcn/ui `<DropdownMenu>` with `<Checkbox>` items | Gear icon trigger, persistent preferences |

### 8.4 Color Scheme

| Element | Color (Light Mode) | HSL | Dark Mode Adjustment |
|---|---|---|---|
| Expiry 1 (Near) | Blue | `hsl(217, 91%, 60%)` | Lighten to 70% |
| Expiry 2 (Next) | Orange | `hsl(25, 95%, 53%)` | Lighten to 63% |
| Expiry 3 (Monthly) | Green | `hsl(142, 71%, 45%)` | Lighten to 55% |
| Expiry 4 (Far) | Purple | `hsl(263, 70%, 50%)` | Lighten to 60% |
| CE OI Bars | Green | `hsl(142, 76%, 36%)` | Lighten to 46% |
| PE OI Bars | Red | `hsl(0, 84%, 60%)` | Lighten to 70% |
| ATM Row Highlight | Yellow-50 | `hsl(55, 92%, 95%)` | Darken to `hsl(55, 40%, 20%)` |
| Highest OI Cell | Green-50 / Red-50 | `hsl(138, 76%, 97%)` / `hsl(0, 86%, 97%)` | Darken to 15% |
| Rollover Low (< 40%) | Red | `hsl(0, 84%, 60%)` | -- |
| Rollover Medium (40-70%) | Amber | `hsl(45, 93%, 47%)` | -- |
| Rollover High (>= 70%) | Green | `hsl(142, 71%, 45%)` | -- |
| Term Normal badge | Green | `hsl(142, 76%, 36%)` | -- |
| Term Inverted badge | Red | `hsl(0, 84%, 60%)` | -- |
| Term Flat badge | Amber | `hsl(45, 93%, 47%)` | -- |

---

## 9. API Endpoints

### 9.1 Endpoint Definitions

| Endpoint | Method | Description |
|---|---|---|
| `/api/oi/multi-expiry/comparison` | GET | Cross-expiry OI comparison for selected expiries |
| `/api/oi/multi-expiry/rollover` | GET | Current rollover metrics between two expiries |
| `/api/oi/multi-expiry/rollover/history` | GET | Historical rollover snapshots for timeline chart |
| `/api/oi/multi-expiry/term-structure` | GET | IV term structure across all available expiries |
| `/api/oi/multi-expiry/expiry-day` | GET | Expiry day specific analysis data |
| `/api/oi/greeks` | GET | Option Greeks for specified strikes and expiry |
| `/api/oi/multi-expiry/concentration` | GET | OI concentration distribution across expiries |
| `/api/oi/multi-expiry/calendar-spreads` | GET | Identified calendar spread opportunities |

### 9.2 Endpoint Details

#### GET `/api/oi/multi-expiry/comparison`

Fetch cross-expiry OI comparison data for the selected underlying and expiry dates.

```
Query Parameters:
  underlying  (required)  string   e.g., "NIFTY"
  expiries    (required)  string   comma-separated YYYY-MM-DD dates,
                                   e.g., "2026-02-19,2026-02-26,2026-03-26"
  range       (optional)  number   strikes above/below ATM (default: 15)

Response: MultiExpiryComparisonResponse (see TypeScript interfaces)

Cache: 5 seconds
```

#### GET `/api/oi/multi-expiry/rollover`

Fetch current rollover analysis between the current and next expiry.

```
Query Parameters:
  underlying      (required)  string   e.g., "NIFTY"
  current_expiry  (required)  string   YYYY-MM-DD of the expiring series
  next_expiry     (required)  string   YYYY-MM-DD of the next series

Response: RolloverResponse (see TypeScript interfaces)

Cache: 10 seconds
```

#### GET `/api/oi/multi-expiry/rollover/history`

Fetch historical rollover snapshots for the rollover timeline chart.

```
Query Parameters:
  underlying  (required)  string   e.g., "NIFTY"
  expiry      (required)  string   YYYY-MM-DD of the expiry being tracked
  days        (optional)  number   trading days of history (default: 5)

Response: RolloverHistoryResponse (see TypeScript interfaces)

Cache: 30 seconds
```

#### GET `/api/oi/multi-expiry/term-structure`

Fetch IV term structure analysis across all available expiries.

```
Query Parameters:
  underlying  (required)  string   e.g., "NIFTY"

Response: TermStructureResponse (see TypeScript interfaces)

Notes: Requires Flattrade Greeks API connection. Returns error if
       Flattrade is not connected.
Cache: 30 seconds (Greeks update frequency)
```

#### GET `/api/oi/multi-expiry/expiry-day`

Fetch expiry-day specific analysis including OI unwinding, max pain convergence, and gamma exposure.

```
Query Parameters:
  underlying  (required)  string   e.g., "NIFTY"
  expiry      (required)  string   YYYY-MM-DD of the expiring series

Response: ExpiryDayResponse (see TypeScript interfaces)

Notes: Returns is_expiry_day=false with minimal data if the
       requested date is not today.
Cache: 5 seconds (high-frequency updates on expiry day)
```

#### GET `/api/oi/greeks`

Fetch option Greeks for specified strikes and expiry via Flattrade API.

```
Query Parameters:
  underlying  (required)  string   e.g., "NIFTY"
  expiry      (required)  string   YYYY-MM-DD
  strikes     (required)  string   comma-separated strike prices,
                                   e.g., "22000,22100,22200"

Response: GreeksResponse (see TypeScript interfaces)

Notes: Proxies to Flattrade GetOptionGreek API.
       Returns 503 if Flattrade is not connected.
Cache: 30 seconds
```

#### GET `/api/oi/multi-expiry/concentration`

Fetch OI concentration distribution across expiries.

```
Query Parameters:
  underlying  (required)  string   e.g., "NIFTY"
  expiries    (required)  string   comma-separated YYYY-MM-DD dates

Response: ApiResponse<OIConcentration>

Cache: 10 seconds
```

#### GET `/api/oi/multi-expiry/calendar-spreads`

Fetch identified calendar spread opportunities.

```
Query Parameters:
  underlying      (required)  string   e.g., "NIFTY"
  min_iv_diff     (optional)  number   minimum IV differential in
                                       percentage points (default: 3.0)
  min_oi          (optional)  number   minimum OI for liquidity filter
                                       (default: 10000)

Response: ApiResponse<{ opportunities: CalendarSpreadOpportunity[] }>

Cache: 60 seconds
```

---

## 10. Data Sources

| Source | Data Provided | Update Frequency | Integration |
|---|---|---|---|
| **Zerodha WebSocket (Quote Mode)** | OI, LTP, Volume, Bid/Ask for all option instruments across expiries | Real-time (every tick) | Subscribe to all visible strikes across all selected expiries. Manage subscriptions dynamically. Max ~200 instruments (50 strikes x 2 options x 2 expiries). |
| **Zerodha HTTP Quote API** | OI, LTP, OHLC for batch instrument lookup | Polling every 5 seconds (fallback) | Used when WebSocket OI is unavailable or for initial load of non-visible strikes. Batch up to 500 instruments per request. |
| **Flattrade GetOptionGreek API** | IV, Delta, Gamma, Theta, Vega per option instrument | Every 30 seconds | Required for term structure analysis, time decay comparison, gamma exposure estimation, and calendar spread identification. |
| **NFO Instrument Master** | Expiry dates, strike prices, lot sizes, instrument tokens | Daily (downloaded at market open) | Source of truth for available expiries (FR-ME-001), strike-to-token mapping, and lot size for rollover/GEX calculations. |
| **Historical OI Snapshots (`oi_snapshots` table)** | EOD and intraday OI per instrument | EOD snapshot at 3:35 PM; intraday snapshots every 30 minutes | Required for rollover history (FR-ME-031/032), OI migration tracking (FR-ME-023), and historical max pain convergence rates (FR-ME-062). |
| **OI Analytics Table (`oi_analytics`)** | PCR, max pain, rollover %, term structure classification per timestamp | Every 15-30 minutes (cron job) | Stores derived analytics for historical comparison. Used by rollover timeline, historical average comparison, and term structure history. |

---

## 11. Integration Points

| Integration | Module Reference | Nature of Integration |
|---|---|---|
| **OI Chain & Change** | `12-OI-ANALYSIS/01-oi-chain-and-change.md` | Shares the underlying selector and expiry selector components (FR-OI-001, FR-OI-004). Shares the raw OI data pipeline (WebSocket subscriptions, quote API polling). The multi-expiry module extends the single-expiry OI chain to multiple expiries. Navigation: clicking a strike in the rollover table navigates to the OI Chain page centered on that strike. |
| **PCR & Max Pain** | `12-OI-ANALYSIS/02-pcr-maxpain-buildup.md` | Reuses the PCR calculation engine (FR-PCR-001) and max pain algorithm (FR-MP-002) for per-expiry computations. The multi-expiry module invokes these calculations independently for each selected expiry and presents comparative views. Shares the `oi_analytics` table for historical PCR and max pain data. |
| **WebSocket Infrastructure** | `17-WEBSOCKET-REALTIME/01-websocket-infrastructure.md` | Depends on the WebSocket relay for real-time OI ticks across multiple expiries. The multi-expiry module requires subscribing to instruments from multiple expiry series simultaneously, which increases the total subscription count. Coordinates with the subscription manager to stay within the 3000-instrument limit per WebSocket connection. Also uses the downstream WebSocket for pushing rollover alerts and term structure alerts to the frontend. |
| **Broker Integrations -- Zerodha** | `15-BROKER-INTEGRATIONS/01-zerodha-enctoken-integration.md` | Primary data source for OI, LTP, and volume data via WebSocket (quote mode) and HTTP Quote API. Instrument token resolution from the NFO instrument master file downloaded from Zerodha's instruments API. |
| **Broker Integrations -- Flattrade** | `15-BROKER-INTEGRATIONS/02-flattrade-piconnect-integration.md` | Source for option Greeks (IV, Delta, Gamma, Theta, Vega) via the `GetOptionGreek` API. Essential for term structure analysis (Section 5), gamma exposure estimation (FR-ME-063), and calendar spread identification (FR-ME-050). The module degrades gracefully if Flattrade is not connected -- Greeks-dependent features show "Connect Flattrade for this feature." |
| **Historical Data** | `14-HISTORICAL-DATA/01-historical-data-management.md` | Provides historical OI data for rollover history comparison (FR-ME-032), max pain convergence history (FR-ME-062), and term structure historical context (FR-ME-049). Depends on the daily historical data ingestion pipeline for populating the `oi_snapshots` table. |
| **Database** | `16-DATABASE/01-database-schema.md` | Depends on the following tables: (1) `instruments` -- for expiry date lookup, strike mapping, lot sizes. (2) `oi_snapshots` -- for previous close OI, intraday OI history, and rollover tracking. (3) `oi_analytics` -- for storing computed metrics (PCR, max pain, rollover %, term structure) at regular intervals for historical comparison. The `oi_snapshots` table should be a TimescaleDB hypertable partitioned by timestamp for efficient time-range queries. |
| **Event System** | `17-WEBSOCKET-REALTIME/02-event-system-pubsub.md` | Publishes events for: `rollover.threshold_crossed`, `term_structure.classification_changed`, `expiry_day.oi_unwinding_milestone`, `calendar_spread.opportunity_detected`. Subscribes to: `oi.data_updated` (to trigger recalculation), `market.status_changed` (to activate/deactivate expiry day mode). |

---

## 12. Edge Cases

| Edge Case | Handling |
|---|---|
| **Insufficient data for rollover (new expiry just listed)** | When the next expiry series has been listed for less than 2 trading days, display an "Insufficient Data" message in the rollover section: "Next expiry (26 Mar) was recently listed. Rollover data will become meaningful as OI builds up." Show the raw OI values but suppress rollover percentage and historical comparison. Set a minimum OI threshold (e.g., 1,000 contracts in the next expiry) before calculating rollover metrics. |
| **Stock options with monthly expiry only** | When the selected underlying is a stock (not an index), disable weekly comparison. The expiry selector shows only monthly expiries. The "Near" label maps to the current month, "Next" maps to the next month, "Far" maps to the month after. Rollover analysis compares month-to-month instead of week-to-week. Display a note: "Stock options have monthly expiries only. Weekly comparison is not available." Hide the weekly-specific UI elements (weekly badges, weekly rollover timeline). |
| **Greeks API returns stale data** | Display the timestamp of the last Greeks update prominently: "Greeks updated: 10:32:15 AM". If the timestamp is older than 5 minutes, show a warning badge (amber) next to all Greeks-derived values: "Greeks data is {N} minutes old." If older than 15 minutes, show a red warning: "Greeks data is significantly stale. Values may not reflect current market conditions." Provide a manual "Refresh Greeks" button. If the Flattrade API is unreachable, display: "Greeks unavailable -- Flattrade API unreachable. Last known values shown (if any)." |
| **Very illiquid far-month options** | When far-month options have very low OI (< 500 contracts) or zero volume, display a warning icon next to the expiry: "Low Liquidity Warning: Far-month OI is very thin. PCR, max pain, and rollover metrics may be unreliable." Exclude zero-OI strikes from PCR and max pain calculations for that expiry. In the comparison table, gray out cells for illiquid strikes. Do not generate calendar spread opportunities for strikes with bid-ask spread > 5% of LTP. |
| **Expiry day falls on holiday** | When a scheduled expiry day (Thursday for NIFTY, etc.) falls on an NSE holiday, the expiry shifts to the previous trading day. The system must check the NSE holiday calendar and adjust the expiry date accordingly. The instrument master file from Zerodha already reflects the adjusted expiry date, so FR-ME-001 (auto-detect from instrument master) handles this automatically. Display a note: "Expiry shifted to {adjusted_date} due to market holiday on {original_date}." |
| **Market closed / pre-market hours** | Before market open (before 9:15 AM IST), display the previous session's closing data as a snapshot. Disable real-time update indicators. Show: "Market closed. Showing data as of previous close ({date} 3:30 PM)." Rollover timeline and unwinding charts show historical data only. On market open, transition to real-time mode with a smooth data refresh. |
| **All selected expiries have same max pain** | When all compared expiries share the same max pain strike, display: "Max Pain Convergence: All expiries ({N}) point to {strike} as max pain. Strong equilibrium level." This is unusual and noteworthy -- traders should pay special attention to this strike as it has consensus across time horizons. |
| **Rollover exceeds 100%** | When rollover percentage exceeds 100% (next expiry OI > current expiry OI), this indicates fresh position addition beyond pure rollover. Display: "Rollover: 112.5% -- next expiry has accumulated more OI than the current expiry, indicating fresh positions beyond rollover." The progress bar should still show full (100%) but with an overflow indicator (e.g., a "+12.5%" label extending beyond the bar). |
| **WebSocket subscription limit exceeded** | Comparing 4 expiries x 30 strikes x 2 (CE+PE) = 240 instruments may approach the subscription limit. Implement priority-based subscription: (1) always subscribe to current expiry (highest priority), (2) subscribe to next expiry, (3) subscribe to monthly if different from next, (4) far month uses polling only. Reduce visible strike range to 15 when 4 expiries are selected. Display a note: "Using polling for far-month data to manage connection limits." |
| **Rapid max pain shifts on expiry day** | On expiry day, max pain can shift rapidly as OI unwinds. Rate-limit max pain recalculation to once every 30 seconds to prevent UI flickering. Show the last 5 max pain values in a mini-history: "Max Pain: 24,000 (current) | 24,050 (10:15 AM) | 24,000 (10:00 AM) | 23,950 (9:45 AM)." |

---

## 13. Acceptance Criteria

| AC ID | Criterion | Verification |
|---|---|---|
| **AC-ME-001** | When NIFTY is selected, the system displays all available weekly and monthly expiry dates extracted from the NFO instrument master, with correct Weekly/Monthly labels and DTE values. | Select NIFTY. Verify expiry list matches NSE listed expiries. Verify Weekly/Monthly badges. Verify DTE countdown is accurate (compare with calendar). |
| **AC-ME-002** | Users can select between 2 and 4 expiry dates for comparison. Selecting a 5th expiry shows a toast message and prevents selection. | Select 4 expiries successfully. Attempt to select a 5th. Verify toast appears and 5th is not added. Deselect one, then add a new one successfully. |
| **AC-ME-003** | The cross-expiry comparison table renders OI data for the same strikes across all selected expiries with correct values matching the broker API data. | Compare 3 expiries. For 5 random strikes, verify CE OI, PE OI, LTP values against Zerodha quote API raw data for each expiry. |
| **AC-ME-004** | The cell containing the highest OI for each strike row is highlighted with a bold border and colored background, correctly identifying the expiry with maximum OI at each strike. | Inspect 10 strike rows. For each, manually identify the highest OI and verify the system has highlighted the correct cell. |
| **AC-ME-005** | The Total OI bar chart displays correct stacked CE and PE OI values for each expiry, with tooltips showing exact numbers and PCR. | Hover over each bar. Verify CE OI + PE OI = total shown. Cross-check against sum of all strikes' OI from the comparison table. Verify PCR = PE OI / CE OI. |
| **AC-ME-006** | The OI distribution curve chart renders separate colored lines per expiry with correct peak markers identifying the strike with maximum OI for each expiry. | Toggle to CE view. Verify each line's peak marker is at the correct strike (cross-reference with comparison table). Repeat for PE view. |
| **AC-ME-007** | PCR comparison correctly calculates and displays PCR for each selected expiry with appropriate zone coloring (green > 1.2, amber 0.8-1.2, red < 0.8). | Calculate PCR manually for each expiry from raw OI data. Verify displayed values match within 0.01 tolerance. Verify color zones are correct. |
| **AC-ME-008** | Max Pain comparison displays the correct max pain strike for each expiry and correctly identifies convergence or divergence. | Run the max pain algorithm manually for each expiry. Verify displayed values match. Check convergence/divergence label is appropriate based on the spread. |
| **AC-ME-009** | The OI concentration donut chart correctly shows percentage distribution, and the percentages sum to 100% (within rounding tolerance of 0.1%). | Verify each segment percentage. Sum all percentages. Verify total is between 99.9% and 100.1%. Verify largest segment matches the summary card's "Maximum OI Concentration" display. |
| **AC-ME-010** | Rollover percentage is calculated correctly as `(next_expiry_total_oi / current_expiry_total_oi) * 100` and updates in real-time as OI changes. | Calculate rollover manually from raw OI data. Verify displayed rollover % matches within 0.1% tolerance. Wait for OI update and verify rollover % recalculates. |
| **AC-ME-011** | The rollover progress bar correctly reflects the current rollover percentage with appropriate color transitions (red < 40%, amber 40-70%, green >= 70%). | Verify bar fill width matches the displayed percentage. Verify color: if rollover = 35%, bar is red; if 55%, amber; if 75%, green. Verify historical average marker position is correct. |
| **AC-ME-012** | The rollover timeline chart shows rollover % over the last 5 trading days with data points at 30-minute intervals, and the historical average overlay is correctly computed. | Verify chart has data points spanning 5 trading days. Verify the current data point matches the current rollover %. Verify the historical average line represents the mean of past 8 expiry cycles' rollover at each DTE. |
| **AC-ME-013** | CE and PE rollover percentages are tracked separately and the rollover skew interpretation is correct (CE-heavy vs PE-heavy vs balanced). | Verify CE rollover = next_ce_oi / current_ce_oi * 100. Same for PE. Verify skew = CE roll - PE roll. Verify interpretation text matches the skew value. |
| **AC-ME-014** | Rollover cost is calculated correctly as the LTP difference between next and current expiry for ATM options. | Fetch ATM CE LTP for current expiry and next expiry from quote API. Verify displayed rollover cost = next LTP - current LTP. Repeat for PE. |
| **AC-ME-015** | The IV term structure chart correctly plots ATM IV across all available expiries, and the term structure is correctly classified as normal, inverted, or flat. | Verify ATM IV values match Flattrade Greeks API output. Verify classification: if each successive IV is higher, "Normal". If near > far by > 2%, "Inverted". If spread < 2%, "Flat". |
| **AC-ME-016** | Time value is correctly calculated as `premium - intrinsic_value` for ATM and near-ATM strikes across all selected expiries. | For ATM CE: intrinsic = max(0, spot - strike). Time value = LTP - intrinsic. Verify displayed time value matches. For ATM option where strike ~ spot, time value should ~ LTP. |
| **AC-ME-017** | Calendar spread opportunities are correctly identified when IV differential exceeds the configured threshold and both legs meet the liquidity filter. | Set IV differential threshold to 3%. Verify all displayed opportunities have near IV - far IV >= 3%. Verify both legs have OI > 10,000 and bid-ask spread < 2%. |
| **AC-ME-018** | On expiry day, "Expiry Day Mode" activates automatically with the expiry banner displayed, and the OI unwinding tracker shows decreasing OI throughout the session. | On an actual expiry day (or by mocking the date), verify: banner appears, expiry day mode toggles on, unwinding chart shows a decreasing OI trend, stats match raw OI data. |
| **AC-ME-019** | The max pain convergence tracker on expiry day shows both spot price and max pain on a dual-axis chart, with correct convergence/divergence classification. | On expiry day, verify spot price line matches actual spot. Verify max pain line matches the computed max pain at each interval. Verify "Converging"/"Diverging" label is correct based on the 1-hour gap trend. |
| **AC-ME-020** | Gamma exposure is correctly estimated using the GEX formula and the gamma flip strike is identified. | Verify GEX per strike = gamma * oi * spot^2 * 0.01 * lot_size. Verify net GEX sums positive above flip and negative below (or vice versa). Verify interpretation text matches the sign of net GEX. |
| **AC-ME-021** | When Flattrade is not connected, all Greeks-dependent features (term structure, gamma exposure, calendar spreads) display a clear "Connect Flattrade" message and do not crash. | Disconnect Flattrade. Navigate to Time Decay and Expiry Day sub-tabs. Verify informative messages appear. Verify no JavaScript errors in console. Verify non-Greeks features (comparison, rollover) still work. |
| **AC-ME-022** | For stock options (monthly expiry only), weekly comparison is disabled and the interface correctly shows only month-to-month analysis. | Select a stock underlying (e.g., RELIANCE). Verify only monthly expiries appear. Verify rollover is month-to-month. Verify no "Weekly" badges. Verify the note about monthly-only is displayed. |
| **AC-ME-023** | All API endpoints return correctly structured responses matching the TypeScript interfaces, with proper error handling for invalid parameters. | Test each endpoint with valid parameters: verify response structure matches the interface. Test with missing/invalid parameters: verify appropriate error responses (400 status, descriptive error message). |
| **AC-ME-024** | Data refreshes in real-time during market hours. When OI changes for any instrument, the comparison table, rollover metrics, and concentration charts update within 5 seconds. | During market hours, observe a known OI change (e.g., a high-volume strike). Measure time from the OI change appearing in the raw WebSocket data to the UI reflecting the updated comparison table, rollover %, and concentration chart. Must be < 5 seconds. |
| **AC-ME-025** | The multi-expiry page remains performant with 4 expiries x 30 strikes = 240 instruments receiving real-time updates. Page maintains 60 FPS scrolling and table cell updates complete within 100ms. | Open Chrome DevTools Performance tab. Select 4 expiries with 30-strike range. During market hours with active ticks, record a 30-second performance trace. Verify: no frames > 16ms during scroll, no layout thrashing, memory usage < 150MB. |
| **AC-ME-026** | Term structure alerts fire correctly when classification changes (e.g., normal to inverted) with proper toast notification and cooldown period. | Simulate IV changes that cause term structure to invert (via test mock or by waiting for actual market movement). Verify toast notification appears within 2 seconds. Verify cooldown: trigger condition again within 30 minutes and verify no duplicate alert. After 30 minutes, verify alert fires again. |
| **AC-ME-027** | The rollover table displays correct data for all selected expiries with proper formatting (Indian number system, color-coded rollover %, rupee-formatted rollover cost). | Verify all OI values use Indian comma formatting (XX,XX,XXX). Verify rollover % colors: green >= 70%, amber 40-70%, red < 40%. Verify rollover cost shows rupee symbol. Verify current expiry row shows "--" for rollover columns. |

---

## 14. Rollover Calculation Reference

### 14.1 Core Formulas

```
Rollover % (Overall):
  rollover_pct = (next_expiry_total_oi / current_expiry_total_oi) x 100

Rollover % (CE):
  ce_rollover_pct = (next_expiry_ce_oi / current_expiry_ce_oi) x 100

Rollover % (PE):
  pe_rollover_pct = (next_expiry_pe_oi / current_expiry_pe_oi) x 100

Rollover Skew:
  rollover_skew = ce_rollover_pct - pe_rollover_pct

Rollover Cost (CE, ATM):
  ce_rollover_cost = next_expiry_atm_ce_ltp - current_expiry_atm_ce_ltp

Rollover Cost (PE, ATM):
  pe_rollover_cost = next_expiry_atm_pe_ltp - current_expiry_atm_pe_ltp

Rollover Cost %:
  rollover_cost_pct = (rollover_cost / current_expiry_ltp) x 100

OI Migration Rate:
  migration_rate = (decrease_in_current_oi / increase_in_next_oi) x 100
  (measured over a time window, e.g., last 2 hours)
```

### 14.2 Time Value and Greeks Formulas

```
Time Value (Extrinsic Value):
  For CE: time_value = ce_premium - max(0, spot_price - strike_price)
  For PE: time_value = pe_premium - max(0, strike_price - spot_price)

Theta Decay %:
  theta_pct = (abs(theta) / premium) x 100

IV Term Structure Slope:
  slope = (far_expiry_iv - near_expiry_iv) / near_expiry_iv x 100

Gamma Exposure (per strike):
  ce_gex = gamma_ce x oi_ce x spot^2 x 0.01 x lot_size
  pe_gex = gamma_pe x oi_pe x spot^2 x 0.01 x lot_size
  net_gex = Sigma(ce_gex) - Sigma(pe_gex)
```

### 14.3 Interpretation Rules

| Metric | Condition | Interpretation | Color |
|---|---|---|---|
| Rollover % | >= 80% | Strong rollover -- high conviction, positions being maintained | Green |
| Rollover % | 60-79% | Moderate rollover -- normal activity | Amber |
| Rollover % | < 60% | Weak rollover -- potential position reduction or uncertainty | Red |
| Rollover Skew | > +15% | CE-heavy rollover -- bullish positioning maintained | Green |
| Rollover Skew | < -15% | PE-heavy rollover -- bearish positioning maintained | Red |
| Rollover Skew | -15% to +15% | Balanced rollover -- no directional bias | Gray |
| Term Structure | Normal (slope > +2%) | Typical market, no near-term event risk | Green |
| Term Structure | Inverted (slope < -2%) | Near-term event risk or uncertainty | Red |
| Term Structure | Flat (abs(slope) <= 2%) | Consistent uncertainty across horizons | Amber |
| Net GEX | Positive | Dealers long gamma -- stabilizing, lower vol expected | Green |
| Net GEX | Negative | Dealers short gamma -- destabilizing, higher vol expected | Red |
| Max Pain Gap | Converging (gap decreasing) | Price moving toward max pain -- normal expiry behavior | Green |
| Max Pain Gap | Diverging (gap increasing) | Price moving away from max pain -- strong directional move | Red |

---

## 15. Non-Functional Requirements

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **NFR-ME-001** | **Comparison Table Performance** | The cross-expiry comparison table must render within 2 seconds for 4 expiries x 30 strikes (120 rows with 24+ columns). Use `@tanstack/react-virtual` for row virtualization. Only render rows within the visible viewport + 5-row buffer. Cell updates from WebSocket ticks must not trigger full table re-renders. Target: < 16ms per frame during real-time updates. |
| **NFR-ME-002** | **Chart Rendering Performance** | All charts (bar, line, donut, area) must render within 1 second of data arrival. Chart updates must apply within 300ms. The OI distribution curve chart with 4 lines x 60 data points each must animate smoothly. Use `useMemo` for chart data transformations to prevent unnecessary recalculations. |
| **NFR-ME-003** | **WebSocket Subscription Management** | Manage subscriptions efficiently across multiple expiries. Maximum simultaneous subscriptions: 250 instruments. Implement priority-based subscription: current expiry > next expiry > monthly > far. Fallback to polling for lower-priority expiries when subscription limit is approached. Log subscription counts at info level. |
| **NFR-ME-004** | **Data Storage for Historical Analysis** | Rollover snapshots: store every 30 minutes during market hours, retain for 365 days. Term structure snapshots: store daily closing values, retain indefinitely. OI concentration snapshots: store every 30 minutes, retain for 90 days. Estimated storage per underlying: ~200KB per trading day. |
| **NFR-ME-005** | **API Response Times** | Comparison endpoint: < 500ms (aggregates OI across expiries). Rollover endpoint: < 200ms (simple ratio calculation). Term structure endpoint: < 1 second (requires Greeks API call to Flattrade). Expiry day endpoint: < 500ms. All endpoints must return within their target times under normal load. |
| **NFR-ME-006** | **Accessibility** | All charts must include `aria-label` descriptions summarizing the key data points (e.g., "Bar chart showing total OI: Near expiry 45 lakh, Monthly expiry 98 lakh"). Comparison table must use proper ARIA table roles with column group headers. Color-coded elements must have text labels as secondary indicators. Keyboard navigation: Tab between sub-tabs, arrow keys within tables. |
| **NFR-ME-007** | **Browser Memory** | The Multi-Expiry page must not exceed 200MB browser memory even with 4 expiries, real-time updates, and all charts rendered. Implement data windowing for timeline charts (retain last 500 data points, discard older). Dispose Recharts instances when sub-tabs are switched. |

---

## 16. Dependencies

| Dependency | Description |
|------------|-------------|
| OI Chain & Change Module | Underlying selector, expiry detection, raw OI data pipeline, WebSocket subscription manager |
| PCR & Max Pain Module | PCR calculation engine, Max Pain algorithm, OI analytics storage |
| Zerodha WebSocket (Quote Mode) | Real-time OI and price ticks for instruments across multiple expiries |
| Zerodha HTTP Quote API | Batch OI/price lookup for initial load and polling fallback |
| Flattrade GetOptionGreek API | IV, Delta, Gamma, Theta, Vega for term structure, time decay, and GEX analysis |
| NFO Instrument Master | Expiry dates, strike prices, lot sizes, instrument token mappings |
| `oi_snapshots` Table (TimescaleDB) | Historical OI data for rollover history, OI migration tracking, and expiry-day comparison |
| `oi_analytics` Table (TimescaleDB) | Computed analytics snapshots (rollover %, PCR, max pain, term structure) for historical comparison |
| Recharts Library | All chart visualizations: bar, line, area, pie/donut, composed charts |
| @tanstack/react-table | Headless table logic for the cross-expiry comparison table |
| @tanstack/react-virtual | Virtualized rendering for the comparison table rows |
| Zustand Store | State management for multi-expiry data, selected expiries, loading/error states |
| NSE Holiday Calendar | Required for DTE calculation (trading days) and holiday-shifted expiry detection |
| WebSocket Event System | Push notifications for rollover alerts, term structure alerts, expiry day events |

---

## 17. Open Questions

1. Should the rollover analysis also track Futures OI rollover alongside Options OI rollover? Futures rollover is a significant institutional signal and comparing it with options rollover could provide a more complete picture.
2. What is the optimal intraday snapshot frequency for rollover tracking -- 15 minutes, 30 minutes, or 1 hour? More frequent snapshots provide smoother charts but increase storage.
3. Should the calendar spread P&L estimation use a full Black-Scholes model or a simplified approximation? The former requires risk-free rate and dividend yield inputs, which add complexity.
4. How should the system handle BANKNIFTY's expiry day change from Thursday to Wednesday? Should there be a configuration file for expiry day mapping per underlying, or should it always be derived from the instrument master?
5. Should the gamma exposure estimation assume all option writers are market makers (net short gamma) or attempt to estimate the actual long/short gamma split from OI and volume data?
6. Should multi-expiry data be available via the downstream WebSocket for other modules (e.g., the Dashboard or Trading Terminal), or should it be consumed only within the OI Analysis page?
7. What level of historical data is required for a meaningful rollover comparison? Is 8 expiry cycles sufficient, or should the system use 12+ cycles for more robust averages?
