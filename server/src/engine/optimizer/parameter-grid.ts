/**
 * Parameter Grid & Random Search Generators
 *
 * Generates parameter combinations for strategy optimization.
 */

import type { ParameterRange } from '@shared/types'

/** Count total combinations without generating them */
export function countCombinations(ranges: ParameterRange[]): number {
  if (ranges.length === 0) return 0
  return ranges.reduce((total, r) => {
    const steps = Math.floor((r.max - r.min) / r.step) + 1
    return total * Math.max(1, steps)
  }, 1)
}

/** Generate all combinations (Cartesian product) for grid search */
export function generateGrid(ranges: ParameterRange[]): Record<string, number>[] {
  if (ranges.length === 0) return [{}]

  const results: Record<string, number>[] = []

  function recurse(idx: number, current: Record<string, number>) {
    if (idx >= ranges.length) {
      results.push({ ...current })
      return
    }

    const r = ranges[idx]
    for (let val = r.min; val <= r.max + r.step / 100; val += r.step) {
      // Round to avoid floating point drift
      const rounded = Math.round(val * 1000) / 1000
      if (rounded > r.max) break
      current[r.name] = rounded
      recurse(idx + 1, current)
    }
  }

  recurse(0, {})
  return results
}

/** Generate N random combinations within parameter ranges */
export function generateRandom(ranges: ParameterRange[], count: number): Record<string, number>[] {
  if (ranges.length === 0) return [{}]

  const results: Record<string, number>[] = []
  const seen = new Set<string>()

  // Limit attempts to avoid infinite loops
  const maxAttempts = count * 10
  let attempts = 0

  while (results.length < count && attempts < maxAttempts) {
    attempts++
    const combo: Record<string, number> = {}

    for (const r of ranges) {
      const steps = Math.floor((r.max - r.min) / r.step)
      const randomStep = Math.floor(Math.random() * (steps + 1))
      combo[r.name] = Math.round((r.min + randomStep * r.step) * 1000) / 1000
    }

    const key = JSON.stringify(combo)
    if (!seen.has(key)) {
      seen.add(key)
      results.push(combo)
    }
  }

  return results
}
