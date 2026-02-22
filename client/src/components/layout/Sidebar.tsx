import { NavLink } from 'react-router-dom'

import { cn } from '@/lib/utils'
import { useUiStore } from '@/stores/uiStore'

const navItems = [
  { path: '/', label: 'Dashboard', icon: 'D' },
  { path: '/strategies', label: 'Strategies', icon: 'S' },
  { path: '/backtest', label: 'Backtest', icon: 'B' },
  { path: '/optimizer', label: 'Optimizer', icon: 'Z' },
  { path: '/ml-pipeline', label: 'ML Pipeline', icon: 'ML' },
  { path: '/paper-trading', label: 'Paper Trading', icon: 'P' },
  { path: '/live-trading', label: 'Live Trading', icon: 'L' },
  { path: '/trade-monitor', label: 'Trade Monitor', icon: 'T' },
  { path: '/analytics', label: 'Analytics', icon: 'A' },
  { path: '/market-data', label: 'Market Data', icon: 'M' },
  { path: '/historical-data', label: 'Historical Data', icon: 'H' },
  { path: '/chart-viewer', label: 'Chart Viewer', icon: 'C' },
  { path: '/ai-assistant', label: 'AI Assistant', icon: 'I' },
  { path: '/terminal', label: 'Terminal', icon: 'X' },
  { path: '/oi-analysis', label: 'OI Analysis', icon: 'O' },
  { path: '/market-status', label: 'Market Status', icon: 'W' },
  { path: '/settings', label: 'Settings', icon: 'G' },
]

export function Sidebar() {
  const collapsed = useUiStore((s) => s.sidebarCollapsed)

  return (
    <aside
      className={cn(
        'h-full bg-card border-r border-border flex flex-col transition-all duration-200',
        collapsed ? 'w-14' : 'w-52'
      )}
    >
      <div className="p-3 border-b border-border">
        <span className={cn('font-bold text-primary', collapsed ? 'text-xs' : 'text-sm')}>
          {collapsed ? 'FT' : 'Fortune Theorem'}
        </span>
      </div>
      <nav className="flex-1 overflow-y-auto py-2">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3 py-2 mx-1 rounded-md text-sm transition-colors',
                isActive
                  ? 'bg-accent text-accent-foreground font-medium'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
              )
            }
          >
            <span className="w-5 h-5 flex items-center justify-center text-xs font-mono shrink-0">
              {item.icon}
            </span>
            {!collapsed && <span>{item.label}</span>}
          </NavLink>
        ))}
      </nav>
    </aside>
  )
}
