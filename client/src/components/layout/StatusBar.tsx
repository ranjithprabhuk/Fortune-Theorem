import { useState, useEffect } from 'react'

export function StatusBar() {
  const [time, setTime] = useState(new Date())

  useEffect(() => {
    const interval = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(interval)
  }, [])

  const hours = time.getHours()
  const minutes = time.getMinutes()
  const totalMinutes = hours * 60 + minutes
  const marketOpen = totalMinutes >= 555 && totalMinutes < 930
  const preOpen = totalMinutes >= 540 && totalMinutes < 555

  return (
    <footer className="h-7 bg-card border-t border-border flex items-center px-4 text-xs text-muted-foreground gap-4">
      <span>Fortune Theorem v0.1.0</span>
      <span className="flex items-center gap-1.5">
        <span className={`w-1.5 h-1.5 rounded-full ${marketOpen ? 'bg-green-500 animate-pulse' : preOpen ? 'bg-yellow-500' : 'bg-zinc-500'}`} />
        {marketOpen ? 'Market Open' : preOpen ? 'Pre-Open' : 'Market Closed'}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-zinc-500" />
        DB: --
      </span>
      <span className="ml-auto font-mono">
        {time.toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })}
      </span>
    </footer>
  )
}
