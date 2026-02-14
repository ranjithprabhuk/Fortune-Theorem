import { useUiStore } from '@/stores/uiStore'
import { NotificationCenter } from '../NotificationCenter'

export function Header() {
  const { sidebarCollapsed, toggleSidebar, theme, setTheme } = useUiStore()

  return (
    <header className="h-12 bg-card border-b border-border flex items-center justify-between px-4">
      <div className="flex items-center gap-3">
        <button
          onClick={toggleSidebar}
          className="text-muted-foreground hover:text-foreground text-sm"
        >
          {sidebarCollapsed ? '>>>' : '<<<'}
        </button>
        <div className="hidden sm:flex items-center gap-1 text-[10px] text-muted-foreground bg-accent/30 px-2 py-1 rounded cursor-pointer hover:bg-accent/50"
          onClick={() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
          }}
        >
          <span>Search / Commands</span>
          <kbd className="bg-accent px-1 py-0.5 rounded ml-1">Ctrl+K</kbd>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="w-2 h-2 rounded-full bg-zinc-500" />
          <span>Zerodha: --</span>
          <span className="w-2 h-2 rounded-full bg-zinc-500" />
          <span>Flattrade: --</span>
        </div>
        <NotificationCenter />
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="text-muted-foreground hover:text-foreground text-sm"
        >
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
      </div>
    </header>
  )
}
