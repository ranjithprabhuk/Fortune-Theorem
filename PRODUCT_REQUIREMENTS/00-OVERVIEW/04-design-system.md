# 04 - Design System

## Overview

Fortune Theorem's design system is built for a professional trading environment. It prioritizes information density, readability of numerical data, and minimal visual noise. The system is implemented using **shadcn/ui** components styled with **Tailwind CSS** and extended with CSS custom properties for theme switching.

---

## Theme

### Dark Theme (Default)

Dark theme is the **default and primary** theme. This is industry standard for trading platforms because:

- Reduces eye strain during extended market hours (9:15 AM -- 3:30 PM IST, plus pre/post-market analysis).
- Provides superior contrast for color-coded financial data (green/red P&L).
- Minimizes screen glare in multi-monitor setups common among traders.

### Light Theme (Secondary)

A light theme is available via a toggle in the Settings page and the Header bar. It is lower priority and may not have full parity with the dark theme in v1. The toggle persists the user's preference in `settingsStore` and `localStorage`.

### Implementation

Themes are implemented using CSS custom properties on the `:root` and `.dark` selectors, following the shadcn/ui theming approach:

```css
/* index.css */
@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 0 0% 3.9%;
    --card: 0 0% 100%;
    --card-foreground: 0 0% 3.9%;
    --primary: 239 84% 67%;
    --primary-foreground: 0 0% 98%;
    /* ... */
  }

  .dark {
    --background: 0 0% 3.9%;
    --foreground: 0 0% 98%;
    --card: 0 0% 7%;
    --card-foreground: 0 0% 98%;
    --primary: 239 84% 67%;
    --primary-foreground: 0 0% 98%;
    /* ... */
  }
}
```

The `<html>` element receives a `class="dark"` attribute by default. The theme toggle switches this class and updates the Zustand `uiStore`.

---

## Color Palette

### Base Colors

| Token | Dark Theme Value | Usage |
|---|---|---|
| `--background` | `hsl(0, 0%, 3.9%)` | Page background, near-black |
| `--card` | `hsl(0, 0%, 7%)` | Card surfaces, panels, sidebar |
| `--popover` | `hsl(0, 0%, 7%)` | Dropdowns, tooltips, popovers |
| `--border` | `hsl(0, 0%, 14.9%)` | Borders, dividers, table lines |
| `--input` | `hsl(0, 0%, 14.9%)` | Input field borders |
| `--ring` | `hsl(239, 84%, 67%)` | Focus rings on interactive elements |

### Text Colors

| Token | Dark Theme Value | Usage |
|---|---|---|
| `--foreground` | `hsl(0, 0%, 98%)` | Primary text, headings, prices |
| `--muted-foreground` | `hsl(0, 0%, 63.9%)` | Secondary text, labels, timestamps |
| `--card-foreground` | `hsl(0, 0%, 98%)` | Text on card surfaces |

### Semantic Colors

These are the most critical colors in a trading platform. They must be immediately recognizable and never ambiguous.

| Name | Hex | Tailwind Class | Usage |
|---|---|---|---|
| **Profit / Buy / Up** | `#22c55e` | `text-green-500` | Positive P&L, buy actions, bullish candles, upward movement |
| **Loss / Sell / Down** | `#ef4444` | `text-red-500` | Negative P&L, sell actions, bearish candles, downward movement |
| **Neutral / Info** | `#3b82f6` | `text-blue-500` | Informational messages, paper trading indicators, links |
| **Warning** | `#f59e0b` | `text-amber-500` | Warnings, reconnecting states, approaching limits |
| **Accent / Primary** | `#6366f1` | `text-indigo-500` | Primary buttons, active navigation, focus states |

### Mode Indicators

Trading mode must be visually distinct at all times so the user never accidentally places a live order thinking they are in paper mode (or vice versa).

| Mode | Indicator Style | Description |
|---|---|---|
| **Paper Trading** | Blue border (`border-blue-500`) | A subtle blue border along the top of the content area, plus a "PAPER" badge in the header. |
| **Live Trading** | Green border (`border-green-500`) | A green border along the top of the content area, plus a "LIVE" badge in the header. |

### Color Usage Rules

1. **Green and red are reserved exclusively for financial context.** Never use green for "success" in non-financial UI or red for "delete" buttons. Use the primary accent color for general success states and a muted approach for destructive actions (e.g., dialog confirmation).
2. **Zero P&L is displayed in the default foreground color**, not green or red.
3. **Percentage changes** follow the same green/red convention as absolute values.
4. **Background tinting**: Rows in position tables may use a very subtle green or red background tint (`bg-green-500/5` or `bg-red-500/5`) to reinforce the P&L direction.

---

## Typography

### Font Families

| Usage | Font | Fallback | Tailwind Class |
|---|---|---|---|
| Body text, labels, headings | Inter | `system-ui, -apple-system, sans-serif` | `font-sans` |
| Numbers, prices, code, quantities | JetBrains Mono | `Fira Code, Consolas, monospace` | `font-mono` |

### Why Monospace for Numbers

In a trading interface, numbers must be scannable at a glance. Monospace fonts ensure:

- Decimal points align vertically across rows in tables.
- Price changes are immediately comparable when digits occupy fixed widths.
- Large numbers (e.g., `12,45,678.90` in Indian formatting) remain readable.

### Type Scale

| Tailwind Class | Size | Line Height | Usage |
|---|---|---|---|
| `text-xs` | 12px | 16px | Dense data tables, timestamps, auxiliary info |
| `text-sm` | 14px | 20px | Default body text, form labels, table cells |
| `text-base` | 16px | 24px | Page headings, card titles, important values |
| `text-lg` | 18px | 28px | Section headings, dashboard widget titles |
| `text-xl` | 20px | 28px | Page titles |
| `text-2xl` | 24px | 32px | Large feature numbers (total P&L on dashboard) |
| `text-3xl` | 30px | 36px | Hero numbers (rare, used sparingly) |

### Font Weight

| Weight | Tailwind Class | Usage |
|---|---|---|
| 400 (Regular) | `font-normal` | Body text, descriptions |
| 500 (Medium) | `font-medium` | Labels, table headers, navigation items |
| 600 (Semibold) | `font-semibold` | Card titles, important values, active states |
| 700 (Bold) | `font-bold` | Page titles, large P&L numbers |

---

## Component Patterns

All UI components are built on **shadcn/ui** primitives, ensuring consistency and accessibility. Below are the application-specific patterns layered on top.

### Data Tables

Data tables are the most frequently used component in the platform. They appear in positions, orders, trade logs, backtest results, and analytics.

- **Sortable columns**: Click column headers to sort. Active sort column shows a directional arrow.
- **Sticky headers**: Table headers remain visible when scrolling vertically.
- **Row hover**: Rows highlight on hover with a subtle background change (`hover:bg-muted/50`).
- **Inline actions**: Critical actions (close position, cancel order) appear as icon buttons in the last column, visible on row hover.
- **Monospace numbers**: All numeric cells use `font-mono` for alignment.
- **Color-coded values**: P&L columns are colored green or red based on value.
- **Compact density**: Default row height uses `py-2` padding for maximum information density.

### Cards

Cards are used for dashboard widgets, strategy summaries, and metric panels.

- Consistent padding: `p-4` for standard cards, `p-6` for feature cards.
- Title in the top-left with optional subtitle/description below.
- Optional action button or menu in the top-right corner.
- Content area fills the remaining space.

### Forms

Forms appear in strategy configuration, order entry, settings, and broker connection.

- Labels positioned **above** the input field.
- Inline validation messages appear below the field in red (`text-destructive`).
- Disabled states use reduced opacity (`opacity-50`) and `cursor-not-allowed`.
- Submit buttons are right-aligned. Destructive actions require a confirmation dialog.
- Number inputs use the monospace font.

### Modals and Dialogs

Dialogs are used for confirmations and focused input workflows.

- **Confirmation dialogs**: Used before order placement, strategy deletion, and mode switching (paper to live). Include a clear description of the action and its consequences.
- **Settings forms**: Full-size dialogs for broker connection setup and strategy configuration.
- **Backdrop**: Semi-transparent dark overlay. Clicking outside the dialog closes it (except for critical confirmations).
- **Close button**: Always present in the top-right corner.

### Tabs

Tabs switch between views within a single page without navigation.

- Used in the Strategy Builder (Visual / Code / AI tabs).
- Used in the Analytics page (Overview / Calendar / Drawdown tabs).
- Active tab has a bottom border indicator in the primary color.
- Tab content area transitions instantly (no animation).

### Toast Notifications

Toasts provide ephemeral feedback for user actions and system events.

- **Position**: Bottom-right corner of the viewport.
- **Auto-dismiss**: 5 seconds for success and info toasts.
- **Persistent**: Error toasts remain until manually dismissed.
- **Stacking**: Multiple toasts stack vertically with a maximum of 3 visible at once.
- **Variants**:
  - Success (green left border): Order filled, strategy started.
  - Error (red left border): Order rejected, connection lost, strategy error.
  - Warning (amber left border): Approaching daily loss limit, session expiring.
  - Info (blue left border): Data download complete, market status change.

### Badges and Tags

Badges indicate status at a glance throughout the interface.

| Badge | Color | Context |
|---|---|---|
| `Live` | Green background (`bg-green-500/10 text-green-500`) | Strategy or trading mode is live |
| `Paper` | Blue background (`bg-blue-500/10 text-blue-500`) | Strategy or trading mode is paper |
| `Stopped` | Gray background (`bg-muted text-muted-foreground`) | Strategy is stopped |
| `Error` | Red background (`bg-red-500/10 text-red-500`) | Strategy encountered an error |
| `Pending` | Amber background (`bg-amber-500/10 text-amber-500`) | Order is pending execution |
| `Filled` | Green background (`bg-green-500/10 text-green-500`) | Order has been filled |
| `Cancelled` | Gray background (`bg-muted text-muted-foreground`) | Order was cancelled |
| `Rejected` | Red background (`bg-red-500/10 text-red-500`) | Order was rejected by the broker |

---

## Status Indicators

Status indicators communicate the health of broker connections and strategy execution. They use a combination of colored dots and text labels.

### Broker Connection Status

| State | Indicator | Label |
|---|---|---|
| Connected | Green dot (solid) | "Connected" |
| Disconnected | Red dot (solid) | "Disconnected" |
| Reconnecting | Amber dot (pulsing) | "Reconnecting..." |
| Not configured | Gray dot (solid) | "Not Configured" |

The broker status indicator appears in the **Header** component and is always visible. When disconnected, a subtle red banner may appear below the header if the user is in live trading mode.

### Strategy Execution Status

| State | Indicator | Label |
|---|---|---|
| Running | Green dot (pulsing animation) | "Running" |
| Stopped | Gray dot (solid) | "Stopped" |
| Error | Red dot (solid) | "Error" with tooltip showing the error message |
| Scheduled | Blue dot (solid) | "Scheduled" with next run time |

### Dot Indicator Implementation

```tsx
// Pulsing dot for active states
<span className="relative flex h-2.5 w-2.5">
  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500" />
</span>

// Solid dot for static states
<span className="inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
```

---

## Chart Styling

Charts are central to the trading experience. They must be visually integrated with the dark theme and present data clearly.

### Candlestick Charts (TradingView Lightweight Charts)

| Element | Style |
|---|---|
| Bullish candle body | Solid green fill (`#22c55e`) |
| Bearish candle body | Solid red fill (`#ef4444`) |
| Bullish wick | Green (`#22c55e`) |
| Bearish wick | Red (`#ef4444`) |
| Chart background | Matches `--background` (`hsl(0, 0%, 3.9%)`) |
| Grid lines | White at 10% opacity (`rgba(255, 255, 255, 0.1)`) |
| Crosshair | Dotted line, muted color |
| Price scale text | `--muted-foreground` color, monospace font |
| Time scale text | `--muted-foreground` color |

### Trade Markers on Charts

| Marker | Shape | Color | Description |
|---|---|---|---|
| Buy entry | Upward triangle | Green (`#22c55e`) | Placed at the candle where a buy order was filled |
| Sell entry | Downward triangle | Red (`#ef4444`) | Placed at the candle where a sell/short order was filled |
| Exit | Circle | White/gray | Placed at the candle where a position was closed |
| Stop-loss level | Horizontal dashed line | Red (`#ef4444`) | Shows the stop-loss price level |
| Target level | Horizontal dashed line | Green (`#22c55e`) | Shows the take-profit price level |

### Equity Curve and Analytics Charts (Recharts)

| Element | Style |
|---|---|
| Line color | Primary accent (`#6366f1`) for equity, green/red for P&L |
| Area fill | Gradient from line color at 20% opacity to transparent |
| Tooltip | Dark background matching `--card`, white text |
| Axis labels | `--muted-foreground` color, monospace for values |
| Grid | Horizontal only, 5% opacity |
| Reference lines | Dashed, muted color (e.g., zero line on P&L charts) |

### P&L Calendar Heatmap

| Day Result | Color |
|---|---|
| Profitable day | Green intensity proportional to profit magnitude |
| Loss day | Red intensity proportional to loss magnitude |
| No trades | Default card background |
| Market holiday | Slightly different background with "H" marker |
| Weekend | Not displayed (5-day grid) |

### Open Interest Charts

| Element | Style |
|---|---|
| OI increase bars | Green bars |
| OI decrease bars | Red bars |
| Volume overlay | Semi-transparent blue bars behind OI |
| Zero reference line | Subtle dashed line |

---

## Layout

### Overall Structure

The application uses a fixed layout with four main regions:

```
+--------------------------------------------------+
|                    Header                         |
+--------+-----------------------------------------+
|        |                                         |
|  Side  |            Content Area                 |
|  bar   |                                         |
|        |                                         |
|        |                                         |
+--------+-----------------------------------------+
|                   Status Bar                     |
+--------------------------------------------------+
```

### Sidebar

| Property | Value |
|---|---|
| Position | Fixed left |
| Expanded width | 240px |
| Collapsed width | 64px (icons only) |
| Background | `--card` color |
| Border | Right border using `--border` color |
| Toggle | Chevron button at the bottom or hamburger icon |

The sidebar contains navigation links to all major pages, grouped by category:

1. **Trading**: Dashboard, Trading Terminal, Trade Monitor
2. **Strategies**: Strategy Builder, Backtest, Paper Trading, Live Trading
3. **Analysis**: Analytics, OI Analysis, Market Status, Market Data
4. **AI**: AI Assistant
5. **System**: Settings

Each navigation item shows an icon and label (label hidden when collapsed). The active page is highlighted with a primary accent background.

### Header

| Property | Value |
|---|---|
| Height | 48px |
| Position | Fixed top, to the right of the sidebar |
| Background | `--card` color |
| Border | Bottom border using `--border` color |

Header contents (left to right):
- Page title (current page name)
- Global search input (Ctrl+K to focus)
- Trading mode badge (PAPER or LIVE)
- Broker connection status indicator
- Theme toggle
- Settings gear icon

### Status Bar

| Property | Value |
|---|---|
| Height | 28px |
| Position | Fixed bottom |
| Background | `--card` color |
| Border | Top border using `--border` color |
| Font size | `text-xs` |

Status bar contents (left to right):
- Market status ("Market Open" / "Market Closed" / "Pre-market")
- Time until market open/close (countdown)
- Active strategy count
- WebSocket connection status (green/red dot)
- Server latency
- Current IST time

### Content Area

The content area fills the remaining viewport space between the sidebar, header, and status bar. It has:

- Horizontal and vertical scroll when content overflows.
- Default padding of `p-6` on all sides.
- Pages manage their own internal layout (grid, flex, split panes, etc.).

---

## Responsive Behavior

Fortune Theorem is a **desktop-first** application. Trading platforms demand dense information display and precise interactions that are not suited for mobile screens.

### Breakpoints

| Breakpoint | Width | Behavior |
|---|---|---|
| Large desktop | >= 1440px | Full layout, sidebar expanded by default |
| Desktop | 1280px -- 1439px | Sidebar collapses to icon-only by default |
| Minimum supported | 1280px | Below this, the app shows a "minimum resolution" notice |

### Adaptive Elements

- **Sidebar**: Auto-collapses to 64px icon-only mode below 1440px. User can manually expand.
- **Data tables**: Become horizontally scrollable when columns exceed available width. Priority columns (instrument, P&L, status) remain sticky left.
- **Dashboard grid**: Widgets reflow from 3 columns to 2 columns at the desktop breakpoint.
- **Charts**: Resize responsively within their container. Maintain minimum useful dimensions.

### Mobile

No mobile layout is planned for v1. If accessed on a mobile device, the app will display a message recommending a desktop browser.

---

## Loading States

Every data-dependent component must handle loading, empty, and error states explicitly.

### Skeleton Loaders

Used for components that take perceptible time to load (data tables, dashboard cards, chart areas).

```tsx
// Table skeleton
<div className="space-y-2">
  {Array.from({ length: 5 }).map((_, i) => (
    <Skeleton key={i} className="h-10 w-full" />
  ))}
</div>

// Card skeleton
<Card>
  <CardHeader>
    <Skeleton className="h-4 w-32" />
  </CardHeader>
  <CardContent>
    <Skeleton className="h-8 w-24" />
  </CardContent>
</Card>
```

### Progress Bars

Used for operations with deterministic progress:

- **Backtest execution**: Shows percentage complete based on date range processed.
- **Historical data download**: Shows progress based on number of instruments or date ranges fetched.

### Spinners

Used for quick, indeterminate operations:

- Order placement (typically < 1 second).
- Strategy save.
- Settings update.

### Optimistic UI Updates

For user-initiated actions that have a high probability of success, the UI updates immediately and reconciles with the server response afterward.

- **Order placement**: The order appears in the order book as "Pending" immediately, before server confirmation.
- **Strategy toggle**: The strategy status switches to "Running" or "Stopped" immediately.
- **Settings change**: The setting value updates in the UI immediately.

If the server rejects the action, the UI reverts and a toast notification explains the failure.

---

## Keyboard Shortcuts

Keyboard shortcuts improve workflow speed for power users. All shortcuts are documented in a help panel accessible via `?` or from the Settings page.

### Global Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl + N` | New strategy (opens Strategy Builder) |
| `Ctrl + B` | Run backtest (from Strategy Builder or Backtest page) |
| `Ctrl + D` | Navigate to Dashboard |
| `Ctrl + T` | Navigate to Trading Terminal |
| `Ctrl + /` | Open AI Assistant panel |
| `Ctrl + K` | Focus global search |
| `Escape` | Close current modal or dialog |
| `?` | Show keyboard shortcuts help |

### Trading Terminal Shortcuts

These shortcuts are only active when the Trading Terminal page is focused.

| Shortcut | Action |
|---|---|
| `B` | Set order side to Buy |
| `S` | Set order side to Sell |
| `M` | Set order type to Market |
| `L` | Set order type to Limit |
| `Enter` | Submit order (with confirmation dialog) |
| `Ctrl + Shift + X` | Close all positions (with confirmation dialog) |

### Implementation Notes

- Shortcuts are registered globally via a `useKeyboardShortcuts` hook.
- Shortcuts are disabled when an input field, textarea, or contenteditable element is focused (except `Escape`).
- Trading terminal shortcuts are scoped to the terminal page and disabled when in non-terminal contexts.
- All shortcuts can be customized in Settings (future enhancement, not v1).

---

## Sound Alerts

Audio feedback reinforces critical trading events, especially when the user is not actively looking at the screen.

### Sound Events

| Event | Sound | Description |
|---|---|---|
| Order filled | Short positive chime | A brief, pleasant tone confirming successful order execution. |
| Stop-loss hit | Warning tone | A two-tone descending alert indicating a stop-loss was triggered. |
| Strategy error | Alert sound | A sharp notification sound for strategy execution failures. |
| Daily limit reached | Urgent alert | A repeated urgent tone when the daily loss limit or position limit is breached. |
| Market open | Single bell | A bell sound at 9:15 AM IST when the market opens. |
| Market close warning | Soft tone | A gentle reminder 5 minutes before market close (3:25 PM IST). |

### Configuration

All sound alerts are configurable in the Settings page:

- **Master toggle**: Enable/disable all sounds globally.
- **Per-event toggle**: Enable/disable individual sound events.
- **Volume**: Adjustable volume slider (0% to 100%).

Settings are persisted in `settingsStore` and `localStorage`.

### Implementation

Sounds are played using the Web Audio API via a `SoundManager` utility class:

```typescript
// client/src/lib/sounds.ts
class SoundManager {
  private audioContext: AudioContext | null = null;

  async play(sound: SoundEvent): Promise<void> {
    if (!this.isEnabled(sound)) return;
    // Load and play the audio buffer
  }

  isEnabled(sound: SoundEvent): boolean {
    // Check settingsStore for master and per-event toggles
  }
}

export const soundManager = new SoundManager();
```

Sound files are stored as small audio assets in `client/public/sounds/` and pre-loaded on app initialization.

---

## Accessibility Notes

While Fortune Theorem is a desktop-focused power-user tool, basic accessibility standards are maintained:

- All interactive elements are keyboard-navigable (Tab, Enter, Space).
- Focus indicators are visible (using `--ring` color).
- Color is never the sole indicator of status -- text labels accompany colored dots and badges.
- Sufficient contrast ratios between text and background colors (WCAG AA minimum).
- Screen reader support via semantic HTML and ARIA attributes provided by shadcn/ui's Radix UI primitives.
- Toast notifications are announced via ARIA live regions.

---

## Design Tokens Summary

For quick reference, here are the key design tokens used throughout the application:

```css
/* Spacing */
--sidebar-expanded: 240px;
--sidebar-collapsed: 64px;
--header-height: 48px;
--status-bar-height: 28px;
--content-padding: 1.5rem;     /* p-6 */

/* Border radius */
--radius: 0.5rem;              /* Default for cards, inputs */
--radius-sm: 0.25rem;          /* Small elements, badges */
--radius-lg: 0.75rem;          /* Large cards, modals */

/* Transitions */
--transition-fast: 150ms;      /* Hover states, toggles */
--transition-normal: 200ms;    /* Panel transitions */
--transition-slow: 300ms;      /* Sidebar expand/collapse */

/* Z-index layers */
--z-sidebar: 40;
--z-header: 50;
--z-status-bar: 40;
--z-modal-overlay: 60;
--z-modal: 70;
--z-toast: 80;
--z-tooltip: 90;
```
