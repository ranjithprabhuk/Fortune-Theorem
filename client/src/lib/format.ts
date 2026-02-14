/** Format number in Indian numbering system (lakhs, crores) */
export function formatINR(value: number, decimals = 2): string {
  const isNeg = value < 0
  const abs = Math.abs(value)
  const fixed = abs.toFixed(decimals)
  const [whole, frac] = fixed.split('.')
  const formatted = indianGrouping(whole)
  return `${isNeg ? '-' : ''}${formatted}${frac ? '.' + frac : ''}`
}

function indianGrouping(s: string): string {
  if (s.length <= 3) return s
  const last3 = s.slice(-3)
  const rest = s.slice(0, -3)
  const groups: string[] = []
  for (let i = rest.length; i > 0; i -= 2) {
    groups.unshift(rest.slice(Math.max(0, i - 2), i))
  }
  return groups.join(',') + ',' + last3
}

/** Format number as currency with sign and color class */
export function pnlColor(value: number): string {
  if (value > 0) return 'text-green-500'
  if (value < 0) return 'text-red-500'
  return ''
}

/** Format percentage with sign */
export function formatPct(value: number, decimals = 2): string {
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(decimals)}%`
}
