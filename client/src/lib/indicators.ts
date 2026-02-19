/**
 * Technical Indicator Library (Client-side)
 *
 * Pure functions operating on number arrays.
 * All functions return new arrays — no mutation.
 * Copied from server/src/engine/strategy/indicators.ts + supertrend.
 */

/** Simple Moving Average */
export function sma(values: number[], period: number): number[] {
  if (values.length < period) return []
  const result: number[] = []
  let sum = 0
  for (let i = 0; i < period; i++) sum += values[i]
  result.push(sum / period)
  for (let i = period; i < values.length; i++) {
    sum += values[i] - values[i - period]
    result.push(sum / period)
  }
  return result
}

/** Exponential Moving Average */
export function ema(values: number[], period: number): number[] {
  if (values.length < period) return []
  const k = 2 / (period + 1)
  let sum = 0
  for (let i = 0; i < period; i++) sum += values[i]
  const result: number[] = [sum / period]
  for (let i = period; i < values.length; i++) {
    const prev = result[result.length - 1]
    result.push(values[i] * k + prev * (1 - k))
  }
  return result
}

/** Relative Strength Index */
export function rsi(closes: number[], period: number = 14): number[] {
  if (closes.length < period + 1) return []
  const result: number[] = []

  let avgGain = 0
  let avgLoss = 0

  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1]
    if (change > 0) avgGain += change
    else avgLoss += Math.abs(change)
  }
  avgGain /= period
  avgLoss /= period
  result.push(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss))

  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1]
    const gain = change > 0 ? change : 0
    const loss = change < 0 ? Math.abs(change) : 0
    avgGain = (avgGain * (period - 1) + gain) / period
    avgLoss = (avgLoss * (period - 1) + loss) / period
    result.push(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss))
  }
  return result
}

/** MACD — returns { macd, signal, histogram } arrays */
export function macd(
  closes: number[],
  fastPeriod: number = 12,
  slowPeriod: number = 26,
  signalPeriod: number = 9,
): { macd: number[]; signal: number[]; histogram: number[] } {
  const fastEma = ema(closes, fastPeriod)
  const slowEma = ema(closes, slowPeriod)

  const offset = slowPeriod - fastPeriod
  const macdLine: number[] = []
  for (let i = 0; i < slowEma.length; i++) {
    macdLine.push(fastEma[i + offset] - slowEma[i])
  }

  const signalLine = ema(macdLine, signalPeriod)
  const signalOffset = macdLine.length - signalLine.length
  const histogram: number[] = []
  for (let i = 0; i < signalLine.length; i++) {
    histogram.push(macdLine[i + signalOffset] - signalLine[i])
  }

  return { macd: macdLine, signal: signalLine, histogram }
}

/** Bollinger Bands — returns { upper, middle, lower } */
export function bollingerBands(
  closes: number[],
  period: number = 20,
  multiplier: number = 2,
): { upper: number[]; middle: number[]; lower: number[] } {
  const middle = sma(closes, period)
  const upper: number[] = []
  const lower: number[] = []

  for (let i = 0; i < middle.length; i++) {
    const slice = closes.slice(i, i + period)
    const mean = middle[i]
    const variance = slice.reduce((sum, v) => sum + (v - mean) ** 2, 0) / period
    const stdDev = Math.sqrt(variance)
    upper.push(mean + multiplier * stdDev)
    lower.push(mean - multiplier * stdDev)
  }

  return { upper, middle, lower }
}

/** Average True Range */
export function atr(
  highs: number[],
  lows: number[],
  closes: number[],
  period: number = 14,
): number[] {
  if (highs.length < 2 || highs.length < period + 1) return []

  const trueRanges: number[] = []
  for (let i = 1; i < highs.length; i++) {
    const tr = Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i] - closes[i - 1]),
    )
    trueRanges.push(tr)
  }

  let sum = 0
  for (let i = 0; i < period; i++) sum += trueRanges[i]
  const result: number[] = [sum / period]

  for (let i = period; i < trueRanges.length; i++) {
    const prev = result[result.length - 1]
    result.push((prev * (period - 1) + trueRanges[i]) / period)
  }

  return result
}

/** Stochastic Oscillator — returns { k, d } */
export function stochastic(
  highs: number[],
  lows: number[],
  closes: number[],
  kPeriod: number = 14,
  dPeriod: number = 3,
): { k: number[]; d: number[] } {
  if (closes.length < kPeriod) return { k: [], d: [] }

  const kValues: number[] = []
  for (let i = kPeriod - 1; i < closes.length; i++) {
    const highSlice = highs.slice(i - kPeriod + 1, i + 1)
    const lowSlice = lows.slice(i - kPeriod + 1, i + 1)
    const hh = Math.max(...highSlice)
    const ll = Math.min(...lowSlice)
    const range = hh - ll
    kValues.push(range === 0 ? 50 : ((closes[i] - ll) / range) * 100)
  }

  const dValues = sma(kValues, dPeriod)
  return { k: kValues, d: dValues }
}

/** Volume-Weighted Average Price */
export function vwap(
  highs: number[],
  lows: number[],
  closes: number[],
  volumes: number[],
): number[] {
  const result: number[] = []
  let cumulativeTPV = 0
  let cumulativeVolume = 0

  for (let i = 0; i < closes.length; i++) {
    const typicalPrice = (highs[i] + lows[i] + closes[i]) / 3
    cumulativeTPV += typicalPrice * volumes[i]
    cumulativeVolume += volumes[i]
    result.push(cumulativeVolume === 0 ? typicalPrice : cumulativeTPV / cumulativeVolume)
  }

  return result
}

/**
 * Supertrend — ATR-based trend-following overlay.
 * Returns { trend, direction } arrays.
 * trend[i] = price level of the supertrend line
 * direction[i] = +1 (uptrend/bullish) or -1 (downtrend/bearish)
 * Arrays start at index `period` relative to input (aligned with ATR output).
 */
export function supertrend(
  highs: number[],
  lows: number[],
  closes: number[],
  period: number = 10,
  multiplier: number = 3,
): { trend: number[]; direction: number[] } {
  const atrValues = atr(highs, lows, closes, period)
  if (atrValues.length === 0) return { trend: [], direction: [] }

  // ATR starts at index `period` in the original data (1 for TR offset + period-1 for avg)
  // So atrValues[0] corresponds to candle index = period
  const startIdx = period

  const trend: number[] = []
  const direction: number[] = []
  let prevFinalUpper = Infinity
  let prevFinalLower = -Infinity
  let prevDir = 1 // start with uptrend

  for (let i = 0; i < atrValues.length; i++) {
    const candleIdx = startIdx + i
    const hl2 = (highs[candleIdx] + lows[candleIdx]) / 2
    const basicUpper = hl2 + multiplier * atrValues[i]
    const basicLower = hl2 - multiplier * atrValues[i]

    // Final upper band: can only decrease (tighten)
    const finalUpper = (i > 0 && basicUpper < prevFinalUpper) || closes[candleIdx - 1] > prevFinalUpper
      ? basicUpper
      : Math.min(basicUpper, prevFinalUpper)

    // Final lower band: can only increase (tighten)
    const finalLower = (i > 0 && basicLower > prevFinalLower) || closes[candleIdx - 1] < prevFinalLower
      ? basicLower
      : Math.max(basicLower, prevFinalLower)

    // Determine direction
    let dir: number
    if (i === 0) {
      dir = closes[candleIdx] > finalUpper ? 1 : -1
    } else {
      if (prevDir === 1) {
        dir = closes[candleIdx] < finalLower ? -1 : 1
      } else {
        dir = closes[candleIdx] > finalUpper ? 1 : -1
      }
    }

    trend.push(dir === 1 ? finalLower : finalUpper)
    direction.push(dir)

    prevFinalUpper = finalUpper
    prevFinalLower = finalLower
    prevDir = dir
  }

  return { trend, direction }
}
