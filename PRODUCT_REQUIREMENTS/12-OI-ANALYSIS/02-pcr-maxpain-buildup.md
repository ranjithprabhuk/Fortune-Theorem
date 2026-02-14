# PCR, Max Pain & OI Buildup Analysis

> **Module:** OI Analysis
> **Page:** PCR, Max Pain & Buildup (Tab 2 of OI Analysis)
> **Last Updated:** 2026-02-14
> **Status:** Draft
> **Priority:** P0 (Core Feature)
> **Depends On:** 12-OI-ANALYSIS/01-oi-chain-and-change.md

---

## 1. Purpose

This module provides **derived analytics** computed from raw Open Interest data collected via the OI Chain & Change page (12-OI-ANALYSIS/01). It brings together three critical analytical tools for F&O traders:

1. **Put-Call Ratio (PCR)** -- A sentiment gauge calculated by dividing aggregate Put OI by aggregate Call OI. A PCR above 1.0 generally indicates bullish sentiment (more put writing implies put sellers believe the market will hold above put strikes), while a PCR below 1.0 generally indicates bearish sentiment. The module calculates PCR by both OI and Volume, across configurable strike ranges, and tracks PCR evolution throughout the trading session.

2. **Max Pain Calculation** -- Identifies the strike price at which option buyers collectively suffer the maximum financial loss at expiry. Based on the "Max Pain Theory," option sellers (typically institutions with larger capital) have incentive and ability to move the underlying toward this price as expiry approaches, making it a price magnet. The module computes max pain in real-time from live OI data and visualizes the total pain distribution across all strikes.

3. **OI Buildup Classification** -- Classifies each strike's OI activity into four categories (Long Buildup, Short Buildup, Short Covering, Long Unwinding) based on the combination of OI change direction and price change direction. This reveals whether smart money is building fresh positions or unwinding existing ones, and in which direction.

4. **OI-Based Support & Resistance** -- Derives dynamic support and resistance levels from the concentration of Open Interest. The highest Put OI strike acts as support (put writers defend it), while the highest Call OI strike acts as resistance (call writers cap the price there). Tracks shifts in these levels throughout the session.

These four analytics collectively provide a comprehensive OI-based market sentiment dashboard that complements the raw OI chain data.

**Tab Navigation Context:** This document covers the **second tab** ("PCR, Max Pain & Buildup") of the OI Analysis page. The first tab is "Chain & Change" (01-oi-chain-and-change.md), and the third tab is "Multi-Expiry" (03-multi-expiry-analysis.md).

---

## 2. Put-Call Ratio (PCR)

### 2.1 PCR Calculation

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-001** | **PCR by OI Calculation** | Calculate the Put-Call Ratio from Open Interest as: `PCR_OI = Total_Put_OI / Total_Call_OI` for the selected underlying and expiry. `Total_Put_OI` is the sum of current open interest across ALL put option strikes for the selected expiry. `Total_Call_OI` is the sum of current open interest across ALL call option strikes for the selected expiry. The calculation must include all active strikes from the NFO instrument master, not just the visible range in the option chain table. Display with two decimal places (e.g., "1.23"). Handle edge case: if `Total_Call_OI` is zero (e.g., before market open or for illiquid instruments), display "N/A" and do not attempt division. |
| **FR-OB-002** | **PCR by Volume Calculation** | Calculate the Volume-based PCR as: `PCR_Volume = Total_Put_Volume / Total_Call_Volume`. Volume represents today's traded contracts (not cumulative open interest). Volume PCR reflects today's intraday trading activity sentiment, while OI PCR reflects cumulative positioning. Display alongside OI PCR for comparison. If `Total_Call_Volume` is zero, display "N/A". Volume PCR updates more frequently than OI PCR since volume changes on every trade execution. |
| **FR-OB-003** | **PCR by Strike Range** | Calculate PCR for different strike sub-ranges centered on the ATM strike, providing progressively more focused sentiment views: (1) **All Strikes:** Full PCR using every strike in the chain (same as FR-OB-001). (2) **ATM +/- 10 strikes:** PCR using 21 strikes (10 above + ATM + 10 below). (3) **ATM +/- 5 strikes:** PCR using 11 strikes (5 above + ATM + 5 below). The ATM strike is determined by the nearest strike to the current spot price. Display a comparison table showing all three PCR values side by side. If near-ATM PCR diverges significantly from all-strikes PCR (difference > 0.3), display a divergence note: "Near-money sentiment diverges from overall -- near-money {bearish/bullish}, overall {bullish/bearish}." Each row shows: range label, CE OI total, PE OI total, PCR value, interpretation badge. |
| **FR-OB-004** | **Real-Time PCR Updates** | Recalculate all PCR values (OI-based, Volume-based, and per-range) every time OI data refreshes. When using Zerodha WebSocket in quote/full mode, OI data arrives with each tick for subscribed instruments. Aggregate OI across all subscribed strikes and recalculate PCR on every OI update batch. If using polling fallback (5-second intervals via Zerodha Quote API), recalculate PCR after each polling cycle completes. Display a "PCR updated Xs ago" freshness indicator. Target: PCR should be no more than 5 seconds stale during market hours. |
| **FR-OB-005** | **PCR Change from Open** | Track the PCR value at market open (9:15 AM IST) as the baseline and continuously calculate the change: `PCR_Change = Current_PCR - Open_PCR`. Display as a signed delta with color coding: positive change in green (PCR increasing = more bullish), negative change in red (PCR decreasing = more bearish). Format: "+0.15" or "-0.08". Also track the session high and session low PCR values. The open PCR is captured from the first OI data point received after 9:15 AM. If the page loads after market open, fetch the open PCR from the backend's stored intraday PCR history. |
| **FR-OB-006** | **PCR Interpretation Thresholds** | Apply the following interpretation thresholds to the calculated PCR value. These thresholds are configurable in Settings (default values shown): (1) `PCR > 1.3` = **"Bullish"** (green). (2) `1.0 < PCR <= 1.3` = **"Neutral-Bullish"** (light green). (3) `0.7 <= PCR <= 1.0` = **"Neutral-Bearish"** (orange). (4) `PCR < 0.7` = **"Bearish"** (red). Display the interpretation as a colored badge next to the PCR value. Allow users to customize the four threshold boundaries in Settings. Store custom thresholds in the `settings` table. |

**PCR Calculation TypeScript Pseudocode:**

```typescript
interface PCRInput {
  strikes: Array<{
    strike: number;
    ceOI: number;
    peOI: number;
    ceVolume: number;
    peVolume: number;
  }>;
  spotPrice: number;
  strikeStep: number; // e.g., 50 for NIFTY, 100 for BANKNIFTY
}

interface PCRResult {
  pcrOI: number | null;          // null if callOI is 0
  pcrVolume: number | null;      // null if callVolume is 0
  totalPutOI: number;
  totalCallOI: number;
  totalPutVolume: number;
  totalCallVolume: number;
  interpretation: 'Bullish' | 'Neutral-Bullish' | 'Neutral-Bearish' | 'Bearish';
  pcrByRange: {
    all: number | null;
    atm5: number | null;   // ATM +/- 5 strikes
    atm10: number | null;  // ATM +/- 10 strikes
  };
}

function calculatePCR(input: PCRInput, thresholds: PCRThresholds): PCRResult {
  const atmStrike = findATMStrike(input.spotPrice, input.strikeStep);

  // Full chain PCR
  let totalPutOI = 0, totalCallOI = 0;
  let totalPutVolume = 0, totalCallVolume = 0;

  for (const s of input.strikes) {
    totalPutOI += s.peOI;
    totalCallOI += s.ceOI;
    totalPutVolume += s.peVolume;
    totalCallVolume += s.ceVolume;
  }

  const pcrOI = totalCallOI > 0 ? round(totalPutOI / totalCallOI, 2) : null;
  const pcrVolume = totalCallVolume > 0
    ? round(totalPutVolume / totalCallVolume, 2)
    : null;

  // Range-based PCR
  const pcrByRange = {
    all: pcrOI,
    atm5: calculateRangePCR(input.strikes, atmStrike, 5, input.strikeStep),
    atm10: calculateRangePCR(input.strikes, atmStrike, 10, input.strikeStep),
  };

  // Interpretation
  const interpretation = interpretPCR(pcrOI, thresholds);

  return {
    pcrOI, pcrVolume,
    totalPutOI, totalCallOI,
    totalPutVolume, totalCallVolume,
    interpretation,
    pcrByRange,
  };
}

function calculateRangePCR(
  strikes: PCRInput['strikes'],
  atmStrike: number,
  range: number,
  strikeStep: number,
): number | null {
  const lowerBound = atmStrike - range * strikeStep;
  const upperBound = atmStrike + range * strikeStep;

  let putOI = 0, callOI = 0;
  for (const s of strikes) {
    if (s.strike >= lowerBound && s.strike <= upperBound) {
      putOI += s.peOI;
      callOI += s.ceOI;
    }
  }

  return callOI > 0 ? round(putOI / callOI, 2) : null;
}

function interpretPCR(
  pcr: number | null,
  thresholds: PCRThresholds,
): PCRResult['interpretation'] {
  if (pcr === null) return 'Neutral-Bearish';
  if (pcr > thresholds.bullish) return 'Bullish';           // default: 1.3
  if (pcr > thresholds.neutralBullish) return 'Neutral-Bullish'; // default: 1.0
  if (pcr >= thresholds.neutralBearish) return 'Neutral-Bearish'; // default: 0.7
  return 'Bearish';
}

function findATMStrike(spotPrice: number, strikeStep: number): number {
  return Math.round(spotPrice / strikeStep) * strikeStep;
}
```

### 2.2 PCR Gauge Widget

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-007** | **Semicircular Gauge Visualization** | Render a semicircular gauge (speedometer-style) visualization showing the current PCR value. Gauge specifications: (1) Arc spans from 0.0 (left, 9 o'clock position) to 2.0+ (right, 3 o'clock position). (2) **Color zones on the arc:** 0.0 to 0.7 = red zone (Bearish), 0.7 to 1.0 = orange zone (Neutral-Bearish), 1.0 to 1.3 = light green zone (Neutral-Bullish), 1.3 to 2.0+ = green zone (Bullish). (3) A needle/pointer indicates the current PCR value, rendered as an SVG path with a circular pivot at the gauge center. (4) The current PCR numeric value is displayed in large text (`text-2xl font-bold font-mono`) at the center/bottom of the gauge. (5) Zone boundary values (0.7, 1.0, 1.3) are marked with tick lines on the arc and labeled. (6) The gauge needle must animate smoothly when the PCR value changes (CSS transition over 500ms using `transform: rotate()`). (7) Gauge dimensions: approximately 280px width x 160px height. Implement as a custom SVG React component. (8) Below the gauge, display the interpretation label (e.g., "Bullish") in the corresponding zone color. |
| **FR-OB-008** | **Dual PCR Display** | Show both OI-based PCR and Volume-based PCR. The primary gauge displays OI PCR (the more significant indicator). Below the gauge, show a secondary row: "Volume PCR: 0.98" with its own interpretation badge. If OI PCR and Volume PCR diverge by more than 0.3, display a warning icon with tooltip: "OI and Volume PCR divergence detected -- existing positions (OI) suggest {X} while today's trading (Volume) suggests {Y}." |
| **FR-OB-009** | **Intraday PCR History Chart** | Render a line chart showing the PCR value plotted over the current trading session. Chart specifications: (1) **X-axis:** Time from 9:15 AM to 3:30 PM IST, with tick marks at 30-minute intervals. (2) **Y-axis:** PCR value, auto-scaled with grid lines at 0.2 intervals. Draw horizontal reference lines at the zone boundaries (0.7, 1.0, 1.3) as dashed lines colored per zone. (3) **Background bands:** fill the chart background with faint color bands matching the PCR zones. (4) **Data frequency:** store a PCR data point every 1 minute (use the last PCR value calculated in each minute). (5) **Tooltip:** hovering shows time (HH:MM) and exact PCR value. (6) **Real-time update:** chart extends as new data points arrive with smooth animation on the latest point. (7) **Pre-market:** if loaded before 9:15 AM, show previous day's closing PCR as a single reference point. Use Recharts `<LineChart>` with `<ReferenceLine>` for zone boundaries and `<ReferenceArea>` for zone bands. Chart dimensions: full available width, minimum 200px height. |

### 2.3 PCR Summary Table

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-010** | **PCR Data Table** | Display a compact summary table alongside the gauge showing all PCR metrics in a key-value format. Use a shadcn/ui `<Card>` containing a two-column layout with the `<Table>` component. All numeric values use `font-mono`. |

**PCR Summary Table Layout:**

| Metric | Value | Format |
|--------|-------|--------|
| PCR (OI) | 1.23 | `font-mono text-lg font-semibold`, colored by interpretation |
| PCR (Volume) | 0.98 | `font-mono text-base`, colored by interpretation |
| Total Put OI | 12,34,567 | Indian number format, `font-mono` |
| Total Call OI | 10,03,567 | Indian number format, `font-mono` |
| Total Put Volume | 5,67,890 | Indian number format, `font-mono` |
| Total Call Volume | 5,79,012 | Indian number format, `font-mono` |
| PCR Change (from open) | +0.15 | Signed, green if positive, red if negative |
| Session High PCR | 1.35 | `font-mono`, with timestamp |
| Session Low PCR | 0.95 | `font-mono`, with timestamp |
| Signal | Bullish | Badge component, colored per interpretation |

**shadcn/ui Components Used:**
- `<Card>`, `<CardHeader>`, `<CardContent>` -- container
- `<Table>`, `<TableBody>`, `<TableRow>`, `<TableCell>` -- data display
- `<Badge>` -- interpretation signal display
- `<Tooltip>`, `<TooltipTrigger>`, `<TooltipContent>` -- hover explanations

---

## 3. Max Pain Calculation

### 3.1 Max Pain Algorithm

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-011** | **Max Pain Definition** | Max Pain is defined as the strike price at which option buyers (both CE and PE combined) suffer the maximum financial loss at expiry. Equivalently, it is the strike price at which option sellers retain the maximum premium. The theory posits that institutional option sellers, who hold the majority of open interest, have the incentive and market power to move the underlying price toward the max pain level as expiry approaches. Max Pain is most relevant in the last 2-3 trading days before expiry, when its gravitational effect is strongest. |
| **FR-OB-012** | **Max Pain Calculation Algorithm** | Implement the Max Pain calculation as follows: For each candidate expiry price P (iterate over every available strike price in the chain): (1) **Calculate total Call buyer payout:** For each Call strike K_c with open interest OI_c: `call_payout = max(0, P - K_c) * OI_c * lot_size`. Sum across all call strikes: `total_call_payout(P) = SUM[ max(0, P - K_c) * OI_c * lot_size ]`. (2) **Calculate total Put buyer payout:** For each Put strike K_p with open interest OI_p: `put_payout = max(0, K_p - P) * OI_p * lot_size`. Sum across all put strikes: `total_put_payout(P) = SUM[ max(0, K_p - P) * OI_p * lot_size ]`. (3) **Total pain at P:** `total_pain(P) = total_call_payout(P) + total_put_payout(P)`. (4) **Max Pain strike:** The strike P where `total_pain(P)` is at its **maximum** value -- i.e., `max_pain = argmax(total_pain(P))`. NOTE: Max pain is the strike where option buyer LOSS is maximized. Since total_pain represents total payout to buyers if the underlying expires at P, the max pain strike is where this payout is minimized. Correction: `max_pain = argmin(total_pain(P))`. The lot_size is fetched from the instrument master (NIFTY = 25, BANKNIFTY = 15, FINNIFTY = 25, stocks = varies). If multiple strikes have the same minimum total payout, select the one closest to the current spot price. Algorithm complexity: O(S^2) where S is the number of strikes. For typical chains with 40-80 strikes, this completes in under 10ms. |
| **FR-OB-013** | **Real-Time Max Pain Recalculation** | Recalculate max pain every time OI data updates (every OI refresh cycle). Since OI changes throughout the day as traders open/close positions, the max pain strike can shift during the session. On each recalculation, compare the new max pain strike with the previous one. If it shifts, log the event and update the historical tracking. |
| **FR-OB-014** | **Expiry-Specific Max Pain** | Calculate max pain for the currently selected expiry only. The expiry selector is shared with the OI Chain & Change tab (01-oi-chain-and-change.md). When the user switches expiry, recalculate max pain for the new expiry. Different expiries will have different max pain values because OI distributions differ. |
| **FR-OB-015** | **Max Pain Reliability Filter** | Filter out strikes with very low OI (below a configurable minimum threshold, default: 1000 contracts) from the max pain calculation to prevent noise from illiquid far-OTM strikes affecting the result. If the calculated max pain falls on a strike with total OI (CE + PE) below 5000 contracts, flag it as "Low Confidence" with a warning badge. |

**Max Pain Algorithm TypeScript Pseudocode:**

```typescript
interface MaxPainInput {
  strikes: Array<{
    strike: number;
    ceOI: number;  // Call OI in contracts (not lots)
    peOI: number;  // Put OI in contracts (not lots)
  }>;
  lotSize: number;     // e.g., 25 for NIFTY
  spotPrice: number;
  minOIThreshold: number; // default: 1000 contracts
}

interface MaxPainResult {
  maxPainStrike: number;
  spotPrice: number;
  distanceFromSpot: number;          // maxPainStrike - spotPrice
  distancePercent: number;           // (distance / spotPrice) * 100
  totalPainAtMaxPain: number;        // in rupees
  cePainAtMaxPain: number;           // call payout at max pain strike
  pePainAtMaxPain: number;           // put payout at max pain strike
  ceOIAtMaxPain: number;
  peOIAtMaxPain: number;
  isLowConfidence: boolean;
  payoutCurve: Array<{
    strike: number;
    callPayout: number;
    putPayout: number;
    totalPayout: number;
  }>;
}

function calculateMaxPain(input: MaxPainInput): MaxPainResult {
  const { strikes, lotSize, spotPrice, minOIThreshold } = input;

  // Filter strikes with minimum OI threshold
  const activeStrikes = strikes.filter(
    s => s.ceOI >= minOIThreshold || s.peOI >= minOIThreshold
  );

  // Build payout curve: for each candidate expiry price P,
  // calculate total payout to option buyers
  const payoutCurve: MaxPainResult['payoutCurve'] = [];

  for (const candidate of activeStrikes) {
    const P = candidate.strike; // candidate expiry price

    let callPayout = 0;
    let putPayout = 0;

    for (const s of activeStrikes) {
      // Call buyer payout: if underlying expires at P,
      // call at strike K_c is worth max(0, P - K_c)
      if (P > s.strike) {
        callPayout += (P - s.strike) * s.ceOI * lotSize;
      }

      // Put buyer payout: if underlying expires at P,
      // put at strike K_p is worth max(0, K_p - P)
      if (P < s.strike) {
        putPayout += (s.strike - P) * s.peOI * lotSize;
      }
    }

    payoutCurve.push({
      strike: P,
      callPayout,
      putPayout,
      totalPayout: callPayout + putPayout,
    });
  }

  // Max Pain = strike where total payout is MINIMUM
  // (option buyers lose the most, option sellers retain the most)
  let minPayout = Infinity;
  let maxPainStrike = activeStrikes[0]?.strike ?? 0;

  for (const point of payoutCurve) {
    if (point.totalPayout < minPayout) {
      minPayout = point.totalPayout;
      maxPainStrike = point.strike;
    } else if (
      point.totalPayout === minPayout &&
      Math.abs(point.strike - spotPrice) <
        Math.abs(maxPainStrike - spotPrice)
    ) {
      // Tie-breaker: choose strike closest to spot
      maxPainStrike = point.strike;
    }
  }

  // Find the max pain point in the payout curve
  const maxPainPoint = payoutCurve.find(p => p.strike === maxPainStrike)!;

  // Find OI at max pain strike
  const maxPainStrikeData = strikes.find(s => s.strike === maxPainStrike);
  const ceOIAtMaxPain = maxPainStrikeData?.ceOI ?? 0;
  const peOIAtMaxPain = maxPainStrikeData?.peOI ?? 0;

  // Low confidence check
  const totalOIAtMaxPain = ceOIAtMaxPain + peOIAtMaxPain;
  const isLowConfidence = totalOIAtMaxPain < 5000;

  const distance = maxPainStrike - spotPrice;
  const distancePct = (distance / spotPrice) * 100;

  return {
    maxPainStrike,
    spotPrice,
    distanceFromSpot: distance,
    distancePercent: round(distancePct, 2),
    totalPainAtMaxPain: maxPainPoint.totalPayout,
    cePainAtMaxPain: maxPainPoint.callPayout,
    pePainAtMaxPain: maxPainPoint.putPayout,
    ceOIAtMaxPain,
    peOIAtMaxPain,
    isLowConfidence,
    payoutCurve,
  };
}
```

### 3.2 Max Pain Visualization

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-016** | **Max Pain Payout Chart** | Render a chart visualizing the total payout at each strike price. Chart specifications: (1) **X-axis:** Strike prices in ascending order, left to right. Show labels at every 2nd or 5th strike depending on density. (2) **Y-axis:** Payout value in rupees, formatted in lakhs/crores for readability (e.g., "5 Cr", "12.5L"). (3) **Three curves:** (a) `total_call_payout(P)` -- blue/green area, monotonically increasing as P rises (more calls become ITM). (b) `total_put_payout(P)` -- red/orange area, monotonically decreasing as P rises (fewer puts become ITM). (c) `total_payout(P)` -- thick black/white line (dark mode: white, light mode: black), the sum forming a U-shaped/V-shaped curve. (4) **Max Pain marker:** vertical dashed line at the max pain strike in amber/gold (`text-amber-500`, `#f59e0b`), with a label "Max Pain: 22,500" and a dot at the minimum point of the total payout curve. (5) **Current Spot marker:** vertical dashed line in blue (`text-blue-500`) at the current spot price with label "Spot: 22,650". (6) **Area fill:** fill the area under the call payout curve with green at 15% opacity, and put payout with red at 15% opacity, creating a stacked visual. (7) **Tooltip:** hover to see: strike, call payout (formatted), put payout (formatted), total payout (formatted). (8) Chart dimensions: full available width, minimum 350px height. Use Recharts `<ComposedChart>` with `<Area>` for call/put payouts, `<Line>` for total payout, and `<ReferenceLine>` for max pain and spot markers. |
| **FR-OB-017** | **CE/PE Pain Grouped Bars** | As an alternative view (togglable), show a grouped bar chart where each strike has two adjacent bars: one for CE pain (blue/green) and one for PE pain (red/orange). The max pain strike's bars are highlighted with an amber/gold outline. The bar at which the sum of both bars is minimum is the max pain. This view makes it easier to see the relative contribution of CE and PE pain at each strike. Use Recharts `<BarChart>` with grouped bars. |

### 3.3 Max Pain Summary Card

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-018** | **Max Pain Summary Display** | Display a summary card using shadcn/ui `<Card>` with the following layout. The max pain strike is shown in large text (`text-2xl font-bold font-mono`). All values use `font-mono`. |

**Max Pain Summary Card Layout:**

| Metric | Value | Format |
|--------|-------|--------|
| Max Pain Strike | 22,500 | `text-2xl font-bold font-mono`, amber/gold color |
| Current Spot | 22,650 | `font-mono`, with real-time update flash |
| Distance | -150 pts (-0.67%) | Signed, green if spot > max pain, red if spot < max pain |
| Direction Bias | Price may drift toward 22,500 | Dynamic interpretation text |
| CE OI at Max Pain | 45,678 | Indian number format |
| PE OI at Max Pain | 52,345 | Indian number format |
| Days to Expiry | 3 days | Red if DTE <= 2 (strong max pain effect), amber if 3-5, gray if > 5 |
| Confidence | High / Low | Badge, based on OI threshold (FR-OB-015) |

**Max Pain Interpretation Text Logic:**

```typescript
function generateMaxPainInterpretation(
  maxPainStrike: number,
  spotPrice: number,
  distancePct: number,
  dte: number,
): string {
  const dteEffect =
    dte <= 2
      ? 'Max pain effect is STRONG with only ' + dte + ' day(s) to expiry.'
      : dte <= 5
        ? 'Max pain effect is moderate with ' + dte + ' days to expiry.'
        : 'Max pain effect is weak for far expiries (' + dte + ' days). ' +
          'It will strengthen as expiry approaches.';

  if (distancePct > 1.0) {
    return (
      `Spot is ${Math.abs(distancePct).toFixed(2)}% ABOVE Max Pain at ` +
      `${formatIndianNumber(maxPainStrike)}. ` +
      'If the max pain theory holds, expect bearish pressure pulling ' +
      `the underlying down toward ${formatIndianNumber(maxPainStrike)} ` +
      `as expiry approaches. ${dteEffect}`
    );
  } else if (distancePct < -1.0) {
    return (
      `Spot is ${Math.abs(distancePct).toFixed(2)}% BELOW Max Pain at ` +
      `${formatIndianNumber(maxPainStrike)}. ` +
      'If the max pain theory holds, expect bullish pressure pushing ' +
      `the underlying up toward ${formatIndianNumber(maxPainStrike)}. ` +
      `${dteEffect}`
    );
  } else {
    return (
      `Spot is near Max Pain at ${formatIndianNumber(maxPainStrike)} ` +
      `(within ${Math.abs(distancePct).toFixed(2)}%). ` +
      'The underlying is at the equilibrium level where option sellers ' +
      `retain maximum premium. Expect range-bound trading. ${dteEffect}`
    );
  }
}
```

### 3.4 Max Pain History

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-019** | **Intraday Max Pain Tracking** | Track the max pain strike value throughout the trading day. Store a max pain snapshot every 15 minutes during market hours (9:15 AM to 3:30 PM IST) in the `oi_analytics` table. Display as a step chart (because max pain is a discrete strike value): X-axis = time, Y-axis = strike price. Overlay the spot price as a continuous line on the same chart (dual Y-axis if scales differ significantly, otherwise shared Y-axis). This reveals: (a) whether max pain is shifting during the day, (b) whether the spot price is converging toward or diverging from max pain. Chart title: "Max Pain vs Spot Price (Intraday)". Use Recharts `<ComposedChart>` with `<Line>` (step type for max pain, smooth for spot price). |
| **FR-OB-020** | **Max Pain Shift Detection** | Detect when the max pain strike shifts from one value to another during the session. Log each shift event with timestamp, old value, new value, direction (higher/lower), and number of strikes shifted. Display a mini-timeline of shift events below the chart: "9:45 -- Max Pain: 22,400 -> 11:15 -- Max Pain: 22,500 -> 1:30 PM -- Max Pain: 22,500". If max pain shifts by more than 2 strikes in a single direction during the session, flag it as significant: "Max Pain has drifted {higher/lower} today -- significant OI rebalancing detected." |

---

## 4. OI Buildup Classification

### 4.1 Buildup Logic

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-021** | **Four-Way Buildup Classification** | For each option instrument (each CE and PE at each strike), classify the current session's OI activity into exactly one of four buildup types based on two factors -- OI change direction and price change direction. The classification matrix is as follows: |

**Buildup Classification Matrix:**

| Price Change | OI Change | Classification | Color (Dark Mode) | Tailwind Class | Interpretation |
|:-------------|:----------|:---------------|:-------------------|:---------------|:---------------|
| Up (positive) | Up (positive) | **Long Buildup** | Green (`#22c55e`) | `bg-green-500/15 text-green-500` | New long positions being created. Buyers entering aggressively. Bullish signal. |
| Up (positive) | Down (negative) | **Short Covering** | Light Green (`#86efac`) | `bg-green-300/15 text-green-400` | Short sellers closing positions (buying back). Reduces bearish pressure. Moderately bullish. |
| Down (negative) | Up (positive) | **Short Buildup** | Red (`#ef4444`) | `bg-red-500/15 text-red-500` | New short positions being created. Sellers entering aggressively. Bearish signal. |
| Down (negative) | Down (negative) | **Long Unwinding** | Light Red/Orange (`#fca5a5`) | `bg-orange-400/15 text-orange-400` | Long holders exiting positions (selling). Reduces bullish pressure. Moderately bearish. |

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-022** | **Price Change Calculation** | Price change for buildup classification is calculated as: `price_change = current_LTP - previous_close_price`. The previous close price is the option's closing LTP from the previous trading day, sourced from the `oi_snapshots` table or from the Zerodha quote API's `ohlc.close` field. If the user prefers "from session open" mode, calculate as: `price_change = current_LTP - opening_price`. Provide a toggle: "Change from: Previous Close / Session Open". Default: Previous Close. |
| **FR-OB-023** | **OI Change Calculation** | OI change for buildup classification is calculated as: `oi_change = current_OI - previous_close_OI`. The previous close OI is sourced from the `oi_snapshots` table (end-of-day OI captured at 3:35 PM IST the previous trading day). If the user prefers "from session open" mode, calculate as: `oi_change = current_OI - opening_OI`. The opening OI is captured from the first OI data point after 9:15 AM. |
| **FR-OB-024** | **Significance Threshold** | Apply a configurable minimum threshold to filter out insignificant changes. Default thresholds: price change threshold = +/-0.5%, OI change threshold = +/-1%. If BOTH the absolute price change percentage and the absolute OI change percentage are below their respective thresholds, classify as **"No Significant Change"** with a gray color (`text-muted-foreground`). This prevents noise from minor fluctuations triggering false buildup signals. Users can adjust thresholds in Settings. |
| **FR-OB-025** | **Buildup for Futures Contract** | Also classify the futures contract buildup using the same price + OI change logic. The futures contract is the current month future for the selected underlying (e.g., NIFTY FUT for NIFTY). Display a prominent "Futures Buildup" card at the top of the buildup section showing: underlying name, current futures price, price change (absolute + %), OI, OI change (absolute + %), and buildup classification badge. Futures buildup is a strong signal because it directly represents directional positioning without the strike-specific complexity of options. |

**Buildup Classification TypeScript Pseudocode:**

```typescript
type BuildupType =
  | 'long_buildup'
  | 'short_buildup'
  | 'short_covering'
  | 'long_unwinding'
  | 'no_significant_change';

interface BuildupInput {
  currentLTP: number;
  previousCloseLTP: number;
  currentOI: number;
  previousCloseOI: number;
  priceThresholdPct: number;  // default: 0.5
  oiThresholdPct: number;     // default: 1.0
}

interface BuildupResult {
  type: BuildupType;
  priceChange: number;
  priceChangePct: number;
  oiChange: number;
  oiChangePct: number;
  color: string;
  label: string;
  shortLabel: string;   // abbreviation for compact display
  interpretation: string;
}

function classifyBuildup(input: BuildupInput): BuildupResult {
  const {
    currentLTP, previousCloseLTP,
    currentOI, previousCloseOI,
    priceThresholdPct, oiThresholdPct,
  } = input;

  const priceChange = currentLTP - previousCloseLTP;
  const priceChangePct = previousCloseLTP > 0
    ? (priceChange / previousCloseLTP) * 100
    : 0;

  const oiChange = currentOI - previousCloseOI;
  const oiChangePct = previousCloseOI > 0
    ? (oiChange / previousCloseOI) * 100
    : 0;

  // Check significance threshold
  if (
    Math.abs(priceChangePct) < priceThresholdPct &&
    Math.abs(oiChangePct) < oiThresholdPct
  ) {
    return {
      type: 'no_significant_change',
      priceChange, priceChangePct,
      oiChange, oiChangePct,
      color: 'gray',
      label: 'No Significant Change',
      shortLabel: 'NSC',
      interpretation: 'Insufficient price and OI movement to determine bias.',
    };
  }

  const priceUp = priceChange > 0;
  const oiUp = oiChange > 0;

  if (priceUp && oiUp) {
    return {
      type: 'long_buildup',
      priceChange, priceChangePct,
      oiChange, oiChangePct,
      color: 'green',
      label: 'Long Buildup',
      shortLabel: 'LB',
      interpretation:
        'New long positions being created. Buyers entering. Bullish.',
    };
  }

  if (priceUp && !oiUp) {
    return {
      type: 'short_covering',
      priceChange, priceChangePct,
      oiChange, oiChangePct,
      color: 'lightgreen',
      label: 'Short Covering',
      shortLabel: 'SC',
      interpretation:
        'Shorts closing positions. Reduced bearish pressure. Moderately bullish.',
    };
  }

  if (!priceUp && oiUp) {
    return {
      type: 'short_buildup',
      priceChange, priceChangePct,
      oiChange, oiChangePct,
      color: 'red',
      label: 'Short Buildup',
      shortLabel: 'SB',
      interpretation:
        'New short positions being created. Sellers entering. Bearish.',
    };
  }

  // !priceUp && !oiUp
  return {
    type: 'long_unwinding',
    priceChange, priceChangePct,
    oiChange, oiChangePct,
    color: 'orange',
    label: 'Long Unwinding',
    shortLabel: 'LU',
    interpretation:
      'Longs exiting positions. Reduced bullish pressure. Moderately bearish.',
  };
}
```

### 4.2 Buildup Visualization

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-026** | **Color-Coded Option Chain Integration** | In the option chain table (from 12-OI-ANALYSIS/01), apply background color to the OI Change cells based on buildup classification. Each strike row shows the buildup classification independently for the CE side and the PE side, since the same strike can have Long Buildup on CE and Short Buildup on PE. Colors: Long Buildup = `bg-green-500/15`, Short Buildup = `bg-red-500/15`, Short Covering = `bg-green-300/10`, Long Unwinding = `bg-orange-400/10`, No Significant Change = no background. Add a small colored badge/pill next to the OI Change value showing the abbreviated classification (LB, SB, SC, LU). |
| **FR-OB-027** | **Heatmap Mode Toggle** | Provide a "Heatmap Mode" toggle button above the option chain. When enabled, the ENTIRE row background for each strike (not just OI Change cells) is colored by the dominant buildup type. Dominant type = the type with the larger absolute OI change between CE and PE at that strike. If CE has Long Buildup with +5L OI change and PE has Short Buildup with +2L OI change, the row takes the green (Long Buildup) color at full intensity. The non-dominant side is shown with reduced opacity. This provides a rapid visual scan of the overall buildup landscape. |
| **FR-OB-028** | **Buildup Distribution Chart** | Display a donut/pie chart showing the percentage distribution of strikes classified under each buildup type. Segments: Long Buildup (green), Short Buildup (red), Short Covering (light green), Long Unwinding (orange), No Significant Change (gray). Show both count-based and OI-magnitude-based distributions as two concentric rings or as a toggle between the two views. Use Recharts `<PieChart>` with `<Pie>` component. Chart dimensions: 200px x 200px. Center label shows the dominant type. |

### 4.3 Top Buildups Panel

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-030** | **Top Long Buildups** | Display a ranked list of the top 5 strikes with the most significant Long Buildup activity. Criteria: OI increased AND price increased, sorted by absolute OI change descending. Each entry displays: rank (#1-#5), strike price, CE/PE type, OI change (absolute, Indian format), OI change %, price change (rupees), price change %, current LTP, current OI. Use a shadcn/ui `<Table>` with a green header bar labeled "Long Buildup (Top 5)". Green left border on each row. Clicking any row navigates to the OI Chain tab with that strike centered and highlighted. |
| **FR-OB-031** | **Top Short Buildups** | Display a ranked list of the top 5 strikes with the most significant Short Buildup activity. Criteria: OI increased AND price decreased, sorted by absolute OI change descending. Same column layout as FR-OB-030 but with a red header bar labeled "Short Buildup (Top 5)" and red left border on rows. |
| **FR-OB-032** | **Top Short Covering** | Display a ranked list of the top 5 strikes with the most significant Short Covering activity. Criteria: OI decreased AND price increased, sorted by absolute OI decrease descending. Light green header bar, "Short Covering (Top 5)". |
| **FR-OB-033** | **Top Long Unwinding** | Display a ranked list of the top 5 strikes with the most significant Long Unwinding activity. Criteria: OI decreased AND price decreased, sorted by absolute OI decrease descending. Orange header bar, "Long Unwinding (Top 5)". |
| **FR-OB-034** | **Configurable Top N** | Allow users to configure the number of entries shown in each top buildup list. Options: 3, 5, 10, 15, 20. Default: 5. Persist preference in localStorage. All four lists use the same N value. |

**Top Buildups Panel Layout (2x2 Grid):**

```
+-------------------------------------+-------------------------------------+
| Long Buildup (Top 5)          [LB]  | Short Buildup (Top 5)          [SB] |
| Green header                         | Red header                          |
+------+------+-------+-------+-------+------+------+-------+-------+------+
| #    |Strike| OI Chg| OI %  | LTP   | #    |Strike| OI Chg| OI %  | LTP  |
| 1    |22500C| +5.2L | +42%  | ₹245  | 1    |22700C| +4.8L | +35%  | ₹120 |
| 2    |22400P| +4.1L | +38%  | ₹180  | 2    |22300P| +3.9L | +28%  | ₹95  |
| ...  | ...  | ...   | ...   | ...   | ...  | ...  | ...   | ...   | ...  |
+------+------+-------+-------+-------+------+------+-------+-------+------+
| Short Covering (Top 5)        [SC]  | Long Unwinding (Top 5)         [LU] |
| Light green header                   | Orange header                       |
+------+------+-------+-------+-------+------+------+-------+-------+------+
| #    |Strike| OI Chg| OI %  | LTP   | #    |Strike| OI Chg| OI %  | LTP  |
| 1    |22600C| -3.2L | -22%  | ₹195  | 1    |22800P| -2.8L | -18%  | ₹65  |
| ...  | ...  | ...   | ...   | ...   | ...  | ...  | ...   | ...   | ...  |
+------+------+-------+-------+-------+------+------+-------+-------+------+
```

### 4.4 Buildup for Underlying (Futures)

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-035** | **Futures Buildup Classification** | Classify the futures contract buildup using the same four-way logic as options (price change direction + OI change direction). The futures instrument is the current-month future for the selected underlying (e.g., NIFTY25FEBFUT). Futures buildup is a particularly strong directional signal because unlike options (which can represent hedging), futures positions are primarily directional bets. Source price and OI data from the same Zerodha WebSocket/Quote API used for options. |
| **FR-OB-036** | **Futures Buildup Summary Card** | Display a prominent card at the top of the Buildup section showing the futures buildup. Card layout: Underlying name and futures symbol at top. Main row: Current Price (large, `text-xl font-mono`), Price Change (+/- absolute and %), OI (Indian format), OI Change (+/- absolute and %), Buildup Classification badge (colored badge with full label). The card has a colored left border matching the buildup type. Below the main data, display a one-line interpretation: "NIFTY Futures: Long Buildup -- Price up +125 (+0.52%) with OI up +3.2L (+8.5%). Fresh longs being created, bullish." Use shadcn/ui `<Card>` with `<CardHeader>` and `<CardContent>`. |

---

## 5. Support & Resistance from OI

### 5.1 OI-Based Support/Resistance

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-040** | **Support from Highest Put OI** | Identify the strike price with the highest Put (PE) open interest as the primary **Support** level. Rationale: Heavy put writing at a strike implies put sellers expect the market to stay above that level. They will defend this level to prevent their puts from becoming ITM. Display: "Support: 22,500 PE (OI: 11.2L)". Only consider strikes BELOW the current spot price for immediate support identification. |
| **FR-OB-041** | **Resistance from Highest Call OI** | Identify the strike price with the highest Call (CE) open interest as the primary **Resistance** level. Rationale: Heavy call writing at a strike implies call sellers expect the market to stay below that level. Display: "Resistance: 22,800 CE (OI: 9.8L)". Only consider strikes ABOVE the current spot price for immediate resistance identification. |
| **FR-OB-042** | **Multiple S/R Levels** | Identify the top 3 support levels (top 3 PE OI strikes below spot) and top 3 resistance levels (top 3 CE OI strikes above spot), sorted by OI descending. Label as: Resistance 3 (furthest), Resistance 2, Resistance 1 (nearest significant), Spot, Support 1 (nearest significant), Support 2, Support 3 (furthest). Each level shows: strike price, OI value (formatted in lakhs/crores), OI change from previous close, and classification (Existing, Building, Fresh, Weakening). |
| **FR-OB-043** | **Real-Time S/R Updates** | Recalculate support and resistance levels every time OI data refreshes. Since OI can shift to different strikes during the trading day, the support and resistance levels are dynamic. When a level shifts to a different strike, apply a flash animation to draw attention and log the shift event. |
| **FR-OB-044** | **Horizontal Scale Display** | Display support and resistance levels on a horizontal price scale/ruler. The ruler spans from Support 3 to Resistance 3 with the current spot price marked by a prominent vertical marker (blue). Support levels are marked with green vertical lines (darker = higher OI). Resistance levels are marked with red vertical lines (darker = higher OI). The distance between markers is proportional to the actual price difference. Each marker shows the strike price and OI value as a label. This provides an instant visual representation of the "price corridor" defined by OI. Implement as a custom SVG component or use a horizontal bar-style Recharts chart. |

### 5.2 OI Change-Based S/R

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-045** | **Fresh Support from Put OI Change** | Identify the strike with the highest Put OI CHANGE (increase) today as **Fresh Support Being Built**. This represents a level where new put writing activity is concentrated TODAY, indicating that put sellers are actively establishing a new support floor. This is different from total OI-based support, which reflects cumulative historical positioning. |
| **FR-OB-046** | **Fresh Resistance from Call OI Change** | Identify the strike with the highest Call OI CHANGE (increase) today as **Fresh Resistance Being Built**. This represents a level where new call writing activity is concentrated today. |
| **FR-OB-047** | **S/R Level Classification** | Classify each support/resistance level into one of four categories based on the relationship between total OI and OI change: (1) **"Existing + Building"** -- high total OI AND positive OI change today. The level is well-established and being reinforced. Strongest type. (2) **"Existing"** -- high total OI but OI change is flat or slightly negative. The level exists from previous sessions but is not being reinforced today. (3) **"Fresh"** -- moderate total OI but the highest OI CHANGE today. A new level being established during this session. May not hold if activity subsides. (4) **"Weakening"** -- high total OI but negative OI change today. The level is established but positions are being unwound. Reliability is decreasing. Display the classification as a colored badge: Existing + Building (green), Existing (blue), Fresh (amber), Weakening (red/pink). |

### 5.3 Support/Resistance Summary Card

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-048** | **S/R Summary Table** | Display the support and resistance levels in a vertically-oriented summary table, ordered from highest (Resistance 3) to lowest (Support 3) with the current spot price in the center row. Use a shadcn/ui `<Card>` containing a `<Table>`. The spot price row is highlighted with a distinct background. Support rows have a green-tinted left border, resistance rows have a red-tinted left border. |

**Support/Resistance Summary Table Layout:**

| Level | Strike | OI | OI Change | Type |
|-------|--------|----|-----------|------|
| Resistance 3 | 23,000 | 12,345 | +2,345 | Existing + Building |
| Resistance 2 | 22,800 | 10,456 | +1,234 | Existing |
| Resistance 1 | 22,700 | 9,876 | +3,456 | Fresh |
| **Spot** | **22,650** | -- | -- | -- |
| Support 1 | 22,500 | 11,234 | +2,567 | Existing + Building |
| Support 2 | 22,400 | 8,901 | +890 | Existing |
| Support 3 | 22,200 | 7,654 | -234 | Weakening |

**Column specifications:**
- **Level:** Left-aligned text with colored indicator (green for support, red for resistance)
- **Strike:** `font-mono font-semibold`, Indian number format
- **OI:** `font-mono`, formatted in lakhs (e.g., "11.2L") or crores (e.g., "1.2Cr")
- **OI Change:** `font-mono`, signed with green/red coloring, formatted in Indian numbers
- **Type:** `<Badge>` component, colored per classification (FR-OB-047)

---

## 6. Combined Dashboard Layout

### 6.1 Page Organization

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-OB-050** | **Tab Integration** | This module is the second tab of the OI Analysis page. Tab navigation (shared with other OI Analysis documents): Tab 1: "Chain & Change" (01-oi-chain-and-change.md), Tab 2: "PCR, Max Pain & Buildup" (this document), Tab 3: "Multi-Expiry" (03-multi-expiry-analysis.md). Use shadcn/ui `<Tabs>`, `<TabsList>`, `<TabsTrigger>`, `<TabsContent>`. The underlying selector and expiry selector are shared across all three tabs and persist when switching tabs. |
| **FR-OB-051** | **Section Layout** | The PCR, Max Pain & Buildup tab is organized into five vertical sections, each as a collapsible card. Default: all sections expanded. Users can collapse sections to focus on specific analytics. Section order: (1) Futures Buildup Card (FR-OB-036), (2) PCR Section (gauge + chart + table), (3) Max Pain Section (chart + summary + history), (4) OI Buildup Section (top buildups + distribution), (5) Support/Resistance Section (summary + scale). |

**Full Page Layout:**

```
+------------------------------------------------------------------+
|  Header Bar: Logo | Navigation | Broker Status | Notifications    |
+------------------------------------------------------------------+
|  Top Bar: Underlying Selector | Expiry Selector | Spot Price      |
+------------------------------------------------------------------+
|  Tabs: [Chain & Change] [PCR, Max Pain & Buildup*] [Multi-Expiry] |
+------------------------------------------------------------------+
|  SECTION 1: Futures Buildup Card (Full Width)                     |
|  [NIFTY FUT] [₹22,650 +125 (+0.52%)] [OI: 12.5L +3.2L]  [LB]  |
+------------------------------------------------------------------+
|  SECTION 2: Put-Call Ratio                                        |
|  +---------------------------+----------------------------------+ |
|  | PCR Gauge (Semicircular)  | Intraday PCR Trend Line Chart   | |
|  | Current PCR: 1.23         | [9:15 AM ————————— 3:30 PM]     | |
|  | Interpretation: Bullish   |                                  | |
|  +---------------------------+----------------------------------+ |
|  | PCR Summary Table         | PCR by Strike Range Table       | |
|  | OI PCR: 1.23              | All: 1.23 | ±10: 1.15 | ±5: 0.98|
|  | Vol PCR: 0.98             |                                  | |
|  +---------------------------+----------------------------------+ |
+------------------------------------------------------------------+
|  SECTION 3: Max Pain Analysis                                     |
|  +---------------------------+----------------------------------+ |
|  | Max Pain Summary Card     | Max Pain Payout Chart            | |
|  | Max Pain: 22,500          | [CE curve + PE curve + Total]    | |
|  | Distance: -150 (-0.67%)   | [Spot marker] [Max Pain marker]  | |
|  | Interpretation text        |                                  | |
|  +---------------------------+----------------------------------+ |
|  | Max Pain vs Spot Intraday Chart (Full Width)                  | |
|  | [Step chart: Max Pain] [Line: Spot Price] over time           | |
+------------------------------------------------------------------+
|  SECTION 4: OI Buildup Analysis                                   |
|  +---------------------------+----------------------------------+ |
|  | Sentiment Badge: Bullish  | Buildup Distribution Donut      | |
|  | Bullish: 18 vs Bearish: 14|                                  | |
|  +---------------------------+----------------------------------+ |
|  | Long Buildup Top 5        | Short Buildup Top 5              | |
|  +---------------------------+----------------------------------+ |
|  | Short Covering Top 5      | Long Unwinding Top 5             | |
|  +---------------------------+----------------------------------+ |
+------------------------------------------------------------------+
|  SECTION 5: OI-Based Support & Resistance                         |
|  | Horizontal Price Scale with S/R markers                       | |
|  +--------------------------------------------------------------+ |
|  | S/R Summary Table                                             | |
|  | R3: 23,000 | R2: 22,800 | R1: 22,700                        | |
|  | -- Spot: 22,650 --                                           | |
|  | S1: 22,500 | S2: 22,400 | S3: 22,200                        | |
+------------------------------------------------------------------+
```

---

## 7. API Endpoints

### 7.1 PCR Endpoints

| Req ID | Endpoint | Method | Details |
|--------|----------|--------|---------|
| **FR-OB-060** | `/api/oi/pcr/:underlying` | GET | Fetch the current PCR values for a specific underlying. **Query params:** `expiry` (required, YYYY-MM-DD). **Response:** `{ pcr_oi, pcr_volume, total_ce_oi, total_pe_oi, total_ce_volume, total_pe_volume, interpretation, pcr_change_from_open, session_high_pcr, session_low_pcr, pcr_by_range: { all, atm5, atm10 } }`. Cache: 5 seconds. |
| **FR-OB-061** | `/api/oi/pcr/:underlying/history` | GET | Fetch PCR history (intraday or multi-day). **Query params:** `expiry` (required), `period` ("intraday" / "5d" / "30d"), `from` (ISO timestamp, optional), `to` (ISO timestamp, optional). For "intraday": return PCR values at 1-minute intervals. For "5d"/"30d": return daily closing PCR values. **Response:** `{ data: Array<{ timestamp, pcr_oi, pcr_volume, spot_price }> }`. Data sourced from `oi_analytics` table. |

### 7.2 Max Pain Endpoints

| Req ID | Endpoint | Method | Details |
|--------|----------|--------|---------|
| **FR-OB-062** | `/api/oi/maxpain/:underlying` | GET | Fetch the current max pain calculation. **Query params:** `expiry` (required). **Response:** `{ max_pain_strike, spot_price, distance_from_spot, distance_pct, total_pain_at_max_pain, ce_pain_at_max_pain, pe_pain_at_max_pain, ce_oi_at_max_pain, pe_oi_at_max_pain, is_low_confidence, interpretation, payout_curve: Array<{ strike, call_payout, put_payout, total_payout }> }`. Recalculated on each request using latest OI data. Cache: 5 seconds. |
| **FR-OB-063** | `/api/oi/maxpain/:underlying/history` | GET | Fetch max pain history. **Query params:** `expiry` (required), `period` ("intraday" / "30d"). For "intraday": return max pain snapshots at 15-minute intervals. For "30d": return daily closing max pain values. **Response:** `{ data: Array<{ timestamp, max_pain_strike, spot_price }>, shifts: Array<{ timestamp, old_strike, new_strike, direction }> }`. |

### 7.3 Buildup Endpoints

| Req ID | Endpoint | Method | Details |
|--------|----------|--------|---------|
| **FR-OB-064** | `/api/oi/buildup/:underlying` | GET | Fetch buildup classification for all strikes. **Query params:** `expiry` (required), `top_n` (optional, default: 5). **Response:** `{ sentiment, bullish_score, bearish_score, futures_buildup: { price, price_change, price_change_pct, oi, oi_change, oi_change_pct, buildup_type }, long_buildup: [...], short_buildup: [...], short_covering: [...], long_unwinding: [...], distribution: { long_buildup_count, short_buildup_count, short_covering_count, long_unwinding_count, no_change_count } }`. Each entry: `{ strike, type (CE/PE), oi_change, oi_change_pct, price_change, price_change_pct, ltp, volume, current_oi, buildup_type }`. |
| **FR-OB-065** | `/api/oi/buildup/:underlying/top` | GET | Fetch top N strikes for a specific buildup type. **Query params:** `expiry` (required), `type` (required: "long_buildup" / "short_buildup" / "short_covering" / "long_unwinding"), `limit` (optional, default: 5). **Response:** `{ type, data: Array<{ strike, option_type, oi_change, oi_change_pct, price_change, price_change_pct, ltp, volume, current_oi }> }`. |

### 7.4 Support/Resistance Endpoints

| Req ID | Endpoint | Method | Details |
|--------|----------|--------|---------|
| **FR-OB-066** | `/api/oi/support-resistance/:underlying` | GET | Fetch OI-based support and resistance levels. **Query params:** `expiry` (required). **Response:** `{ spot_price, immediate_support: { strike, oi, oi_change, distance_from_spot, type }, immediate_resistance: { same }, support_levels: Array<{ strike, oi, oi_change, distance_from_spot, type }> (top 3), resistance_levels: Array<{ same }> (top 3), fresh_support: { strike, oi_change }, fresh_resistance: { strike, oi_change }, shift_history: Array<{ timestamp, level_type, old_strike, new_strike, direction }> }`. |

---

## 8. Data Sources

| Source | Data Provided | Access Method | Refresh Rate |
|--------|--------------|---------------|--------------|
| **Zerodha WebSocket (full/quote mode)** | Real-time OI, LTP, Volume for each subscribed instrument token | Binary WebSocket stream parsed by backend. OI is included in quote and full mode tick packets as the `oi` field. | Per-tick (every market trade) |
| **Zerodha Quote API** | OI snapshot for instruments not currently subscribed via WebSocket | `GET /api/quote?i=NFO:NIFTY25FEB22500CE&i=...`. Supports batch up to 500 instruments. | Polled every 5 seconds (fallback) |
| **Zerodha Quote API (OHLC)** | Previous close price for each option (used in buildup classification) | `ohlc.close` field from quote response | Once per session (cached) |
| **Previous Close OI** | Previous trading day's closing OI for each strike | Stored in `oi_snapshots` table (captured by end-of-day cron job at 3:35 PM IST). Fallback: Zerodha historical API 1-day candle. | Once per day |
| **NFO Instrument Master** | Lot sizes, strike prices, instrument tokens, expiry dates | Downloaded daily from Zerodha `/api/instruments/NFO`. Stored in `instruments` table. | Once per day |
| **Flattrade GetOptionGreek** | Option Greeks (delta, gamma, theta, vega, IV) for enrichment | `POST /api/flattrade/GetOptionGreek`. Used for supplementary data display, not core PCR/MaxPain calculations. | Every 30 seconds |

---

## 9. Database Storage

### 9.1 OI Analytics Table

The `oi_analytics` table stores periodic snapshots of derived OI analytics for historical tracking and charting.

```sql
CREATE TABLE oi_analytics (
  timestamp       TIMESTAMPTZ NOT NULL,
  underlying      VARCHAR(20) NOT NULL,    -- 'NIFTY', 'BANKNIFTY', etc.
  expiry          DATE NOT NULL,
  pcr_oi          DECIMAL(6,3),
  pcr_volume      DECIMAL(6,3),
  max_pain_strike DECIMAL(12,2),
  spot_price      DECIMAL(12,2),
  total_ce_oi     BIGINT,
  total_pe_oi     BIGINT,
  total_ce_volume BIGINT,
  total_pe_volume BIGINT,
  bullish_score   INTEGER,
  bearish_score   INTEGER,
  sentiment       VARCHAR(20),
  support_1       DECIMAL(12,2),
  resistance_1    DECIMAL(12,2),
  PRIMARY KEY (timestamp, underlying, expiry)
);

-- Convert to TimescaleDB hypertable for efficient time-series queries
SELECT create_hypertable('oi_analytics', 'timestamp');

-- Compression policy: compress chunks older than 7 days
ALTER TABLE oi_analytics SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'underlying,expiry'
);
SELECT add_compression_policy('oi_analytics', INTERVAL '7 days');

-- Retention: keep intraday data for 90 days
SELECT add_retention_policy('oi_analytics', INTERVAL '90 days');
```

**Snapshot frequency:** Every 1 minute during market hours (9:15 AM - 3:30 PM IST) for PCR data, every 15 minutes for max pain data. Estimated storage: ~50KB per underlying per trading day.

---

## 10. Integration Points

| Integration | Document | Details |
|-------------|----------|---------|
| **OI Chain & Change** | 12-OI-ANALYSIS/01-oi-chain-and-change.md | Shares underlying/expiry selector state. Raw OI data (per-strike CE/PE OI, LTP, Volume) feeds into PCR, Max Pain, and Buildup calculations. Buildup classification badges appear in the option chain table. |
| **Multi-Expiry Analysis** | 12-OI-ANALYSIS/03-multi-expiry-analysis.md | Cross-expiry PCR comparison and max pain comparison. This module provides per-expiry PCR and max pain values that are aggregated in the multi-expiry view. |
| **WebSocket Infrastructure** | 17-WEBSOCKET-REALTIME/01-websocket-infrastructure.md | Real-time OI data feed via Zerodha WebSocket (quote/full mode). Backend parses binary frames, extracts OI field, and relays to frontend via JSON WebSocket. Alert delivery uses the same downstream WebSocket channel. |
| **Market Data** | 08-MARKET-DATA-RESEARCH/01-market-data-research.md | Spot price for the underlying (index value or equity LTP). Used for ATM strike calculation, max pain distance computation, and S/R level identification (strikes above/below spot). |
| **Database Schema** | 16-DATABASE/01-database-schema.md | `oi_snapshots` table for previous close OI. `oi_analytics` table for PCR/max pain history. `instruments` table for lot sizes and strike mappings. |
| **Settings** | 10-SETTINGS/01-settings-configuration.md | PCR interpretation thresholds, buildup significance thresholds, top N preference, alert configuration. |

---

## 11. Edge Cases

| # | Edge Case | Handling |
|---|-----------|----------|
| 1 | **PCR = Infinity (zero Call OI)** | If Total Call OI is zero (e.g., before market open, or for a very illiquid instrument), display "PCR: N/A" instead of attempting division. In the gauge, position the needle at the maximum (rightmost) position and display "Infinity" with a tooltip explaining: "Total Call OI is zero -- PCR is undefined." Cap the PCR display value at 5.0 for gauge positioning purposes. |
| 2 | **PCR = 0 (zero Put OI)** | If Total Put OI is zero, PCR = 0.0. Display normally at the leftmost position of the gauge. Show tooltip: "Total Put OI is zero -- extremely bearish signal or market not yet active." |
| 3 | **Max Pain at extreme strike** | If max pain calculates to a very far OTM strike, flag as "Low Confidence" if total OI at that strike is below 5000 contracts. Display a warning: "Max Pain at an extreme strike with low OI -- result may be unreliable." |
| 4 | **Max Pain with flat OI distribution** | If OI is nearly uniformly distributed across strikes (rare), multiple strikes may have similar minimum pain values. Select the one closest to spot price as the tie-breaker. Note: "Max Pain is ambiguous due to flat OI distribution." |
| 5 | **No OI data (pre-market / holiday)** | Before market open or on holidays, display the last available data from the previous trading session. Show a "Stale Data" indicator with the timestamp: "Data from 13 Feb 2026, 3:30 PM". All charts show the last available data point. Do not display "real-time" labels. |
| 6 | **Very low OI on far OTM strikes** | Filter out strikes with OI below the minimum threshold (default: 1000 contracts) from max pain calculation and S/R identification. These strikes add noise without meaningful signal. |
| 7 | **Multiple PCR values for different ranges** | Clearly label which strike range each PCR value corresponds to. The primary PCR (shown in gauge) always uses "All Strikes." Range-specific PCR values are in the secondary table with explicit labels: "PCR (All): 1.23", "PCR (ATM±5): 0.98", "PCR (ATM±10): 1.15". |
| 8 | **Buildup classification with zero previous close** | If previous close OI or previous close price is zero (newly listed option), OI change percentage and price change percentage cannot be calculated. Display absolute changes only and skip percentage. Classify based on absolute change direction. |
| 9 | **Rapid PCR oscillation near threshold** | If PCR oscillates rapidly around a zone boundary (e.g., crossing 1.0 repeatedly), the interpretation badge would flicker. Apply a 30-second hysteresis: the interpretation only changes if the PCR has been in the new zone for at least 30 seconds continuously. |
| 10 | **S/R level shift to same strike** | If the highest OI shifts away from a strike and then back to it within the same session, do not log it as two separate shift events. Deduplicate by checking if the "new" level is the same as the level 2 shifts ago. |
| 11 | **Expiry day dynamics** | On expiry day (DTE = 0), OI decreases rapidly due to settlement. PCR may become volatile and max pain effect is at its strongest. Display a banner: "Expiry Day -- OI data is volatile due to settlement activity. Max Pain effect is at peak strength." |

---

## 12. Acceptance Criteria

| AC ID | Criterion | Verification |
|-------|-----------|-------------|
| **AC-OB-001** | PCR (OI) is calculated correctly as Total Put OI / Total Call OI for ALL strikes of the selected underlying and expiry, matching manual calculation from raw OI data within a tolerance of +/- 0.01. | Manually sum CE and PE OI from the OI chain table for all strikes, compute PCR, and compare with the displayed value. |
| **AC-OB-002** | PCR (Volume) is calculated correctly as Total Put Volume / Total Call Volume, matching manual calculation. | Same verification as AC-OB-001 but using volume data. |
| **AC-OB-003** | PCR by strike range (ATM +/-5 and ATM +/-10) shows correct values that differ from the all-strikes PCR when OI distribution is non-uniform. | Select a scenario where far-OTM strikes have disproportionate OI. Verify that narrower ranges produce different PCR values. |
| **AC-OB-004** | PCR updates in real-time (within 5 seconds of OI data change) without requiring page refresh. | Open the page during market hours. Observe that the PCR value, gauge needle, and interpretation badge update automatically as OI changes. |
| **AC-OB-005** | PCR gauge displays correctly with: (a) needle pointing to the current PCR value within the correct zone, (b) zone colors matching the specification (red/orange/light green/green), (c) smooth needle animation when PCR changes. | Visually verify gauge rendering. Force PCR change by switching to an underlying with different PCR to test animation. |
| **AC-OB-006** | PCR change from open is calculated correctly as current PCR minus the PCR value at 9:15 AM, and is displayed with correct sign and color. | Compare displayed change with manual calculation using the first and current PCR values. |
| **AC-OB-007** | Intraday PCR history chart shows a continuous line from 9:15 AM to current time, with data points at 1-minute intervals, and zone reference lines at correct positions. | Verify chart renders during market hours. Check that hovering shows correct time and PCR value. Verify zone boundary lines are at configured thresholds. |
| **AC-OB-008** | Max Pain strike is calculated correctly using the algorithm in FR-OB-012. Verification: for a simple 5-strike chain with known OI values, manually compute total payout at each strike and confirm the system identifies the correct minimum. | Create a test case with known inputs and expected output. Run the max pain API and compare. |
| **AC-OB-009** | Max Pain payout chart renders three curves (CE payout, PE payout, total payout) with correct shapes: CE payout monotonically increasing, PE payout monotonically decreasing, total payout U-shaped. | Visually verify chart shape. Hover over points to confirm values match API response. |
| **AC-OB-010** | Max Pain strike marker (amber) and Spot price marker (blue) are displayed at the correct X-axis positions on the payout chart, with correct labels. | Verify marker positions correspond to the max pain strike and current spot price values. |
| **AC-OB-011** | Max Pain distance from spot shows correct absolute and percentage values, with correct sign (positive when spot > max pain, negative when spot < max pain). | Calculate distance manually and compare with displayed value. |
| **AC-OB-012** | Max Pain recalculates in real-time when OI data changes, and the max pain strike can shift to a different value during the session. | Observe during market hours that max pain value updates. If possible, verify a shift event is logged in the history. |
| **AC-OB-013** | Buildup classification correctly assigns: Long Buildup when price up + OI up, Short Buildup when price down + OI up, Short Covering when price up + OI down, Long Unwinding when price down + OI down. | Identify specific strikes in the option chain with known price and OI changes. Verify the classification badge matches the expected type per the matrix. |
| **AC-OB-014** | Buildup significance threshold filters correctly: strikes with both price change < 0.5% and OI change < 1% are classified as "No Significant Change" (gray). | Find strikes with very small changes and verify they show gray "NSC" badge. |
| **AC-OB-015** | Top 5 Long Buildup, Short Buildup, Short Covering, and Long Unwinding lists are correctly sorted by absolute OI change descending, and each entry shows all required data columns. | Manually identify the top 5 for each category from the full chain data. Compare with the displayed lists. |
| **AC-OB-016** | Futures buildup card shows correct data (price, OI, changes) and correct buildup classification for the current month futures contract. | Compare displayed futures data with the Zerodha quote for the futures instrument. Verify classification follows the same matrix. |
| **AC-OB-017** | Support levels correctly identify the top 3 strikes with highest PE OI below the current spot price. Resistance levels correctly identify the top 3 strikes with highest CE OI above the current spot price. | Cross-reference with the OI chain table. Manually find the highest PE OI strikes below spot and highest CE OI strikes above spot. |
| **AC-OB-018** | S/R level classification (Existing + Building, Existing, Fresh, Weakening) is correctly determined based on total OI magnitude and OI change direction. | Identify a support level with high total OI and positive OI change, verify it shows "Existing + Building". Identify one with high OI but negative change, verify "Weakening". |
| **AC-OB-019** | Horizontal price scale displays S/R markers at proportionally correct positions, with the spot price marker between support and resistance markers. | Visually verify that the relative distances between markers correspond to the actual price differences. |
| **AC-OB-020** | All API endpoints return correctly structured JSON responses matching the documented schemas, with appropriate HTTP status codes (200 for success, 400 for bad request, 500 for server error). | Call each API endpoint with valid and invalid parameters. Verify response structure and status codes. |
| **AC-OB-021** | PCR calculation completes within 50ms and Max Pain calculation completes within 200ms for an option chain with 80+ strikes (performance benchmark). | Instrument the backend to log calculation duration. Verify it meets the target under load. |
| **AC-OB-022** | All charts (PCR gauge, PCR trend, Max Pain payout, Max Pain history, Buildup distribution) render within 1 second of data arrival. | Measure render time using React DevTools or performance instrumentation. |
| **AC-OB-023** | Tab switching between "Chain & Change" and "PCR, Max Pain & Buildup" preserves the selected underlying and expiry. Data loads correctly for the preserved selection on the new tab. | Switch tabs back and forth. Verify underlying and expiry remain the same and data is correct. |
| **AC-OB-024** | The "Stale Data" indicator appears when viewing data outside market hours, showing the timestamp of the last available data. No "real-time" labels are shown. | Access the page after 3:30 PM IST or on a weekend. Verify the stale indicator is visible and data is from the last trading session. |
| **AC-OB-025** | PCR edge case: When all Call OI is zero, the system displays "N/A" for PCR and does not crash or show NaN/Infinity. | Test with an illiquid instrument or simulated zero Call OI data. |
| **AC-OB-026** | All numeric values use Indian number formatting (e.g., 12,34,567 not 1,234,567) and `font-mono` for alignment. | Visually inspect all tables and cards for correct formatting. |
| **AC-OB-027** | Dark mode and light mode render all components correctly with appropriate color adjustments for buildup colors, zone bands, chart elements, and badges. | Toggle between dark and light themes. Verify all visual elements are legible and correctly colored in both modes. |
| **AC-OB-028** | The page functions correctly when the selected underlying is changed from an index (NIFTY) to a stock option (RELIANCE). Lot sizes, strike steps, and calculations adjust automatically. | Switch from NIFTY to RELIANCE. Verify lot size changes (25 -> varies), strike step changes, and all calculations use the correct parameters. |
| **AC-OB-029** | Collapsible sections work correctly: clicking a section header toggles visibility of that section's content. Section state persists within the session (not across page reloads unless localStorage is used). | Collapse and expand each section. Verify smooth animation and state preservation. |
| **AC-OB-030** | OI Analytics data is stored in the `oi_analytics` hypertable at the specified frequency (1-min for PCR, 15-min for max pain) and can be queried for historical chart rendering. | Query the database directly after a trading session. Verify records exist at the expected intervals with correct values. |

---

## 13. UI Component Reference

### shadcn/ui Components Used

| Component | Usage |
|-----------|-------|
| `<Tabs>`, `<TabsList>`, `<TabsTrigger>`, `<TabsContent>` | Tab navigation between OI Analysis sub-pages |
| `<Card>`, `<CardHeader>`, `<CardTitle>`, `<CardDescription>`, `<CardContent>` | Container for each section (PCR, Max Pain, Buildup, S/R) |
| `<Table>`, `<TableHeader>`, `<TableBody>`, `<TableRow>`, `<TableHead>`, `<TableCell>` | Data tables for PCR summary, top buildups, S/R levels |
| `<Badge>` | Interpretation labels (Bullish/Bearish), buildup type badges (LB/SB/SC/LU), S/R type badges |
| `<Tooltip>`, `<TooltipTrigger>`, `<TooltipContent>`, `<TooltipProvider>` | Hover explanations for PCR zones, buildup abbreviations, max pain interpretation |
| `<Select>`, `<SelectTrigger>`, `<SelectContent>`, `<SelectItem>` | Underlying selector, expiry selector, top N selector |
| `<Switch>` | Heatmap mode toggle, change baseline toggle (prev close / session open) |
| `<Collapsible>`, `<CollapsibleTrigger>`, `<CollapsibleContent>` | Collapsible section headers |
| `<Separator>` | Visual dividers between sections |
| `<Skeleton>` | Loading state for charts and tables while data is being fetched |
| `<ScrollArea>` | Scrollable areas for top buildup tables when N > 5 |
| Custom SVG component | PCR semicircular gauge (not a shadcn/ui component; custom implementation) |

### Recharts Components Used

| Component | Usage |
|-----------|-------|
| `<LineChart>`, `<Line>` | Intraday PCR trend, Max Pain vs Spot history |
| `<ComposedChart>`, `<Area>`, `<Line>` | Max Pain payout chart (areas for CE/PE payout, line for total) |
| `<BarChart>`, `<Bar>` | CE/PE pain grouped bars (alternative max pain view) |
| `<PieChart>`, `<Pie>`, `<Cell>` | Buildup distribution donut chart |
| `<ReferenceLine>` | Zone boundaries on PCR chart, Max Pain strike marker, Spot price marker |
| `<ReferenceArea>` | Background color bands for PCR zone visualization |
| `<Tooltip>` (Recharts) | Custom tooltips for all charts with formatted values |
| `<ResponsiveContainer>` | Wraps all charts for responsive sizing |
| `<XAxis>`, `<YAxis>`, `<CartesianGrid>` | Standard chart axes and grid |

---

## 14. Non-Functional Requirements

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **NFR-OB-001** | **Calculation Performance** | Max Pain calculation must complete within 200ms for chains with 100+ strikes. PCR calculation must complete within 50ms. Buildup classification for all strikes must complete within 100ms. S/R identification must complete within 50ms. All calculations run on the backend; the frontend receives pre-computed results via API. |
| **NFR-OB-002** | **Chart Rendering** | All charts (PCR gauge, PCR trend, Max Pain payout, Max Pain history, Buildup distribution, S/R scale) must render within 1 second of data arrival. Chart updates (new data points on intraday charts) must apply within 200ms. Use `requestAnimationFrame` for smooth animations. Recharts `<ResponsiveContainer>` must handle window resizing without performance degradation. |
| **NFR-OB-003** | **Data Storage** | OI analytics data (PCR history, max pain history) stored in TimescaleDB hypertable with automatic compression after 7 days. Retain intraday data for 90 days. Daily summaries retained indefinitely. Estimated storage: ~50KB per underlying per trading day for intraday analytics at 1-minute PCR snapshots + 15-minute max pain snapshots. |
| **NFR-OB-004** | **Accessibility** | PCR gauge includes ARIA label: "PCR gauge showing value {value} in the {zone} zone". All charts have `aria-label` descriptions summarizing the data. Buildup type badges include `aria-label` with full classification name (not abbreviation). Color is never the sole indicator: all color-coded elements have text labels or icons as secondary indicators. |
| **NFR-OB-005** | **Memory Efficiency** | The PCR/Max Pain/Buildup tab must not exceed 150MB browser memory during a full trading session. Intraday chart data is limited to the current session (cleared on page reload). Implement data windowing for large payout curves (show at most 80 strike data points in the max pain chart). |

---

## 15. Open Questions

1. Should the Max Pain calculation include only strikes with OI > 0 (active strikes), or all available strikes from the instrument master including those with zero OI?
2. How should PCR be adjusted on expiry day when OI is rapidly decreasing due to settlement -- should there be a separate "adjusted PCR" metric?
3. Should the Buildup Analysis include the ability to compare buildup between two time snapshots (e.g., "buildup since 11:00 AM" vs "buildup since open")?
4. Should the max pain interpretation account for multiple active expiries (e.g., if weekly max pain differs from monthly max pain, which dominates)?
5. Should OI-based alerts (PCR threshold crossing, Max Pain shift, S/R level change) be integrated into this page or handled by a separate alert system documented elsewhere?
6. Should the S/R levels from OI be exportable as overlay indicators on the Market Data price charts?
