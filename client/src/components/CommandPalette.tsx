import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'

interface Command {
  id: string
  label: string
  category: string
  shortcut?: string
  action: () => void
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  const commands: Command[] = [
    // Navigation
    { id: 'nav-dashboard', label: 'Go to Dashboard', category: 'Navigation', shortcut: 'Ctrl+1', action: () => navigate('/') },
    { id: 'nav-strategies', label: 'Go to Strategies', category: 'Navigation', shortcut: 'Ctrl+2', action: () => navigate('/strategies') },
    { id: 'nav-backtest', label: 'Go to Backtest', category: 'Navigation', shortcut: 'Ctrl+3', action: () => navigate('/backtest') },
    { id: 'nav-paper', label: 'Go to Paper Trading', category: 'Navigation', action: () => navigate('/paper-trading') },
    { id: 'nav-live', label: 'Go to Live Trading', category: 'Navigation', action: () => navigate('/live-trading') },
    { id: 'nav-monitor', label: 'Go to Trade Monitor', category: 'Navigation', action: () => navigate('/trade-monitor') },
    { id: 'nav-analytics', label: 'Go to Analytics', category: 'Navigation', action: () => navigate('/analytics') },
    { id: 'nav-market', label: 'Go to Market Data', category: 'Navigation', action: () => navigate('/market-data') },
    { id: 'nav-ai', label: 'Go to AI Assistant', category: 'Navigation', action: () => navigate('/ai-assistant') },
    { id: 'nav-terminal', label: 'Go to Trading Terminal', category: 'Navigation', action: () => navigate('/terminal') },
    { id: 'nav-oi', label: 'Go to OI Analysis', category: 'Navigation', action: () => navigate('/oi-analysis') },
    { id: 'nav-status', label: 'Go to Market Status', category: 'Navigation', action: () => navigate('/market-status') },
    { id: 'nav-settings', label: 'Go to Settings', category: 'Navigation', shortcut: 'Ctrl+,', action: () => navigate('/settings') },

    // Actions
    { id: 'new-strategy', label: 'New Strategy', category: 'Actions', action: () => navigate('/strategies') },
    { id: 'run-backtest', label: 'Run Backtest', category: 'Actions', action: () => navigate('/backtest') },
    { id: 'new-watchlist', label: 'Create Watchlist', category: 'Actions', action: () => navigate('/market-data') },
    { id: 'ai-chat', label: 'New AI Chat', category: 'Actions', action: () => navigate('/ai-assistant') },
  ]

  const filtered = query.trim()
    ? commands.filter(c =>
        c.label.toLowerCase().includes(query.toLowerCase()) ||
        c.category.toLowerCase().includes(query.toLowerCase())
      )
    : commands

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Ctrl+K or Cmd+K to toggle
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault()
      setOpen(prev => !prev)
      setQuery('')
      setSelectedIndex(0)
    }

    // Escape to close
    if (e.key === 'Escape' && open) {
      setOpen(false)
    }
  }, [open])

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [open])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  function execute(cmd: Command) {
    cmd.action()
    setOpen(false)
    setQuery('')
  }

  function handleInputKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex(i => Math.min(i + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(i => Math.max(i - 1, 0))
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      execute(filtered[selectedIndex])
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh]">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />

      {/* Palette */}
      <div className="relative w-[520px] bg-card border border-border rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center border-b border-border px-4">
          <span className="text-muted-foreground mr-2 text-sm">{'>'}</span>
          <input
            ref={inputRef}
            type="text"
            className="flex-1 h-12 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            placeholder="Type a command or search..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
          />
          <kbd className="text-[10px] text-muted-foreground bg-accent px-1.5 py-0.5 rounded">ESC</kbd>
        </div>

        <div className="max-h-[320px] overflow-y-auto py-2">
          {filtered.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6">No results found</p>
          )}
          {filtered.map((cmd, i) => (
            <button
              key={cmd.id}
              onClick={() => execute(cmd)}
              className={`w-full flex items-center justify-between px-4 py-2 text-sm ${
                i === selectedIndex ? 'bg-accent text-accent-foreground' : 'text-foreground hover:bg-accent/50'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-muted-foreground text-[10px] w-16">{cmd.category}</span>
                <span>{cmd.label}</span>
              </div>
              {cmd.shortcut && (
                <kbd className="text-[10px] text-muted-foreground bg-accent/50 px-1.5 py-0.5 rounded">{cmd.shortcut}</kbd>
              )}
            </button>
          ))}
        </div>

        <div className="border-t border-border px-4 py-2 flex items-center gap-3 text-[10px] text-muted-foreground">
          <span><kbd className="bg-accent px-1 py-0.5 rounded mr-1">↑↓</kbd> Navigate</span>
          <span><kbd className="bg-accent px-1 py-0.5 rounded mr-1">Enter</kbd> Select</span>
          <span><kbd className="bg-accent px-1 py-0.5 rounded mr-1">Esc</kbd> Close</span>
        </div>
      </div>
    </div>
  )
}
