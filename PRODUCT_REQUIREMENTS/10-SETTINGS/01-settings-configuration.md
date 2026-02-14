# Settings & Configuration

## 1. Purpose

The Settings & Configuration module provides a centralized configuration interface for the entire Fortune Theorem platform. It serves as the single source of truth for all runtime-configurable parameters including broker credentials, risk management parameters, trading preferences, notification settings, data management options, system configuration, and appearance customization.

All settings are persisted in TimescaleDB (PostgreSQL) in a structured key-value store, cached in-memory on the backend for sub-millisecond reads, and exposed through a RESTful API consumed by the React frontend. Sensitive values (passwords, API secrets, tokens) are encrypted at rest using AES-256-GCM. Environment variables (`.env` file) take precedence over database-stored values for deployment-critical settings such as database connection strings and port numbers.

This module is accessed by every other module in the platform — the risk engine reads risk parameters, the order execution engine reads broker credentials, the charting module reads appearance preferences, and the WebSocket layer reads reconnect intervals. Any change saved here propagates immediately (or after a documented restart requirement) to the consuming module.

---

## 2. Settings Page Layout

### FR-ST-L01: Route and Navigation

The Settings page SHALL be accessible at route `/settings` via the main application sidebar. It SHALL render as a master-detail layout:

1. **Left sidebar** (vertical tab navigation, 240px wide, fixed) containing all settings sections listed as navigation items with icons and labels
2. **Right content area** (fluid width, scrollable) displaying the form for the currently selected section
3. The URL SHALL reflect the active section via a hash fragment (e.g., `/settings#broker-zerodha`) to support direct linking and browser back/forward navigation

### FR-ST-L02: Sidebar Sections

The sidebar SHALL list the following sections in order:

| # | Section | Icon | Subsections |
|---|---------|------|-------------|
| 1 | Broker Configuration | `Plug` | Zerodha, Flattrade |
| 2 | Risk Management | `ShieldAlert` | All risk params |
| 3 | Trading Preferences | `Settings2` | Defaults, slippage, commission |
| 4 | Market Hours | `Clock` | Times, holidays |
| 5 | Notifications | `Bell` | Toggles, event matrix |
| 6 | Data Management | `Database` | Storage, retention, export |
| 7 | System Configuration | `Server` | Ports, logging, WebSocket |
| 8 | Appearance | `Palette` | Theme, colors, formatting |

The currently active section SHALL be highlighted with a distinct left border accent (primary color) and background tint. Clicking a section SHALL load its form without a full page reload (client-side routing).

### FR-ST-L03: Form Behavior

Each section form SHALL implement the following behavior:

1. **Save button**: primary action button at the bottom of each section, disabled until a change is detected
2. **Reset button**: secondary/ghost button that reverts all fields in the section to their last-saved values (not defaults — see FR-ST-L04 for reset-to-defaults)
3. **Auto-validation on blur**: every field SHALL validate its value when the user moves focus away; invalid fields show inline error messages immediately
4. **Dirty state tracking**: the section tab SHALL show a dot indicator when unsaved changes exist
5. **Unsaved changes guard**: navigating away from a section with unsaved changes SHALL show a confirmation dialog: "You have unsaved changes. Discard changes? [Cancel / Discard]"

### FR-ST-L04: Reset to Defaults

Each section SHALL provide a "Reset to Defaults" link (text button, not prominent) that:

1. Shows a confirmation dialog: "Reset all [Section Name] settings to platform defaults? This cannot be undone. [Cancel / Reset]"
2. On confirmation, resets all fields in that section to their hardcoded default values
3. Immediately saves the defaults to the database
4. Displays a toast: "[Section Name] settings reset to defaults"

### FR-ST-L05: Toast Notifications

On successful save, the system SHALL display a toast notification: "Settings saved successfully" (duration: 3 seconds, type: success). On validation failure, a toast SHALL display: "Please fix the errors before saving" (type: error). Toast notifications SHALL use the shadcn/ui `Toaster` component.

---

## 3. Broker Configuration

### 3.1 Zerodha (Market Data Source)

Zerodha is used exclusively for market data via the unofficial enctoken-based authentication. No orders are placed through Zerodha.

#### FR-ST-001: Zerodha User ID Input

The Zerodha section SHALL include a text input field labeled "User ID" with:

- **Field type**: `<input type="text">`
- **Placeholder**: `"e.g., AB1234"`
- **Validation**: required, alphanumeric only, 6-8 characters, uppercase enforced on input
- **Help text**: "Your Zerodha Kite login user ID"
- **Storage**: plaintext in database (non-sensitive identifier)
- **Error messages**: "User ID is required" (empty), "User ID must be 6-8 alphanumeric characters" (invalid format)

#### FR-ST-002: Zerodha Password Input

The section SHALL include a password input field labeled "Password" with:

- **Field type**: `<input type="password">`
- **Toggle**: eye icon to reveal/hide password text
- **Validation**: required, minimum 6 characters
- **Help text**: "Your Zerodha Kite login password"
- **Storage**: AES-256-GCM encrypted at rest in database
- **API response**: always returned as `"********"` (8 asterisks) — never as plaintext
- **Behavior**: if the field contains `"********"` and the user has not modified it, the save operation SHALL NOT overwrite the stored encrypted value
- **Error messages**: "Password is required" (empty), "Password must be at least 6 characters" (too short)

#### FR-ST-003: Zerodha TOTP Secret Input

The section SHALL include a password input field labeled "TOTP Secret" with:

- **Field type**: `<input type="password">`
- **Toggle**: eye icon to reveal/hide value
- **Validation**: required, valid Base32 string (characters A-Z, 2-7, =), 16-32 characters
- **Help text**: "The TOTP secret key from your Zerodha authenticator setup. Used for automated 2FA code generation."
- **Storage**: AES-256-GCM encrypted at rest in database
- **API response**: always returned as `"********"` — never as plaintext
- **Error messages**: "TOTP secret is required" (empty), "Invalid Base32 format" (invalid characters)

#### FR-ST-004: Test Connection Button

A button labeled "Test Connection" SHALL be provided that, when clicked:

1. Disables the button and shows a loading spinner with text "Testing..."
2. Sends `POST /api/settings/test-zerodha` with no body (uses stored credentials)
3. Backend attempts the full login flow: submit user ID + password, generate TOTP from secret, complete 2FA, obtain enctoken
4. **On success**: display a green success badge: "Connected successfully. Enctoken obtained." with a checkmark icon
5. **On failure**: display a red error badge with the specific failure reason:
   - "Invalid user ID or password" (login step failed)
   - "TOTP verification failed — check your TOTP secret" (2FA step failed)
   - "Network error — Zerodha servers unreachable" (connection timeout)
   - "Unexpected error: [message]" (catch-all)
6. The test result SHALL persist visually until the next test or page navigation

#### FR-ST-005: Connection Status Indicator

Below the credential fields, a status panel SHALL display the current connection state:

- **Connected** (green dot + "Connected"): enctoken is present and has been validated within the last 30 minutes
- **Disconnected** (red dot + "Disconnected"): no enctoken or the last validation failed
- **Expired** (yellow dot + "Expired"): enctoken was previously valid but has expired (Zerodha enctokens expire ~24 hours after login)

The status SHALL auto-refresh every 60 seconds via polling `GET /api/settings/test-zerodha` (lightweight status check, not full login).

#### FR-ST-006: Auto-Login Toggle

A toggle switch labeled "Auto-Login" SHALL be provided with:

- **Default state**: OFF
- **When enabled**: the backend SHALL automatically attempt Zerodha login at 08:45 AM IST on every trading day (non-holiday weekday) to ensure a fresh enctoken before market opens at 09:15
- **Dependency**: toggle SHALL be disabled with tooltip "Configure all credentials first" if any of User ID, Password, or TOTP Secret is empty
- **Help text**: "Automatically login to Zerodha before market opens each trading day"
- **Error handling**: if auto-login fails, the system SHALL retry up to 3 times at 2-minute intervals, then log a warning and send a notification (if notifications are enabled)

#### FR-ST-007: Last Login Timestamp Display

A read-only field labeled "Last Login" SHALL display the timestamp of the last successful Zerodha login in the format: `"14 Feb 2026, 08:45:12 AM IST"`. If no login has ever occurred, display `"Never"` in grey text.

#### FR-ST-008: Enctoken Display

A read-only field labeled "Enctoken" SHALL display:

- The enctoken value masked as `"enct_****...****"` (first 5 and last 4 characters visible)
- A "Copy" button (clipboard icon) that copies the full unmasked enctoken to the clipboard with toast: "Enctoken copied to clipboard"
- Help text: "For debugging purposes only. This token authenticates market data requests."
- If no enctoken exists, display `"Not available"` in grey text

### 3.2 Flattrade (Order Execution)

Flattrade is used exclusively for order placement and execution via the PiConnect API. No market data is sourced from Flattrade.

#### FR-ST-010: Flattrade Client ID Input

The section SHALL include a text input field labeled "Client ID" with:

- **Field type**: `<input type="text">`
- **Placeholder**: `"e.g., FT001234"`
- **Validation**: required, alphanumeric, 4-10 characters
- **Help text**: "Your Flattrade trading account client ID (same as user_id / actid in PiConnect API)"
- **Storage**: plaintext in database
- **Error messages**: "Client ID is required" (empty), "Client ID must be 4-10 alphanumeric characters" (invalid)

#### FR-ST-011: Flattrade API Key Input

The section SHALL include a text input field labeled "API Key" with:

- **Field type**: `<input type="text">`
- **Validation**: required, non-empty, hexadecimal or alphanumeric string
- **Help text**: "API Key from your Flattrade PiConnect API dashboard"
- **Storage**: plaintext in database (API keys are identifiers, not secrets)
- **Error messages**: "API Key is required" (empty)

#### FR-ST-012: Flattrade API Secret Input

The section SHALL include a password input field labeled "API Secret" with:

- **Field type**: `<input type="password">`
- **Toggle**: eye icon to reveal/hide value
- **Validation**: required, non-empty
- **Help text**: "API Secret from your Flattrade PiConnect API dashboard. Keep this confidential."
- **Storage**: AES-256-GCM encrypted at rest in database
- **API response**: always returned as `"********"` — never as plaintext
- **Error messages**: "API Secret is required" (empty)

#### FR-ST-013: Flattrade Redirect URL

A text input field labeled "Redirect URL" SHALL be provided with:

- **Field type**: `<input type="url">`
- **Default value**: `"http://localhost:3001/api/auth/flattrade/callback"` (based on configured backend port)
- **Validation**: required, valid URL format (must start with `http://` or `https://`)
- **Help text**: "Set this exact URL as the redirect URL in your Flattrade API dashboard. Must match exactly."
- **Copy button**: copies the URL to clipboard with toast "Redirect URL copied"
- **Error messages**: "Redirect URL is required" (empty), "Invalid URL format" (malformed)

#### FR-ST-014: Test Connection Button

A button labeled "Test Connection" SHALL be provided that, when clicked:

1. Disables the button and shows a loading spinner with text "Testing..."
2. Sends `POST /api/settings/test-flattrade` with no body (uses stored credentials and token)
3. Backend calls the Flattrade `UserDetails` API using the stored session token (`jKey`)
4. **On success**: display green badge: "Connected. Logged in as [client_id]."
5. **On failure**: display red badge with reason:
   - "No session token — please login to Flattrade first"
   - "Session expired — please login again"
   - "Invalid credentials — check API Key and Secret"
   - "Network error — Flattrade servers unreachable"

#### FR-ST-015: Token Status Display

A status indicator SHALL show the current Flattrade token state:

- **Valid** (green dot + "Valid"): jKey/session token is present and the last UserDetails call succeeded
- **Expired** (yellow dot + "Expired"): token was previously valid but has expired (Flattrade tokens expire daily at end of trading session)
- **Not Set** (grey dot + "Not Set"): no token has been obtained yet

#### FR-ST-016: Last Token Refresh Timestamp

A read-only field labeled "Last Token Refresh" SHALL display the timestamp of the last successful Flattrade token exchange in the format: `"14 Feb 2026, 09:01:33 AM IST"`. If no token has been obtained, display `"Never"`.

#### FR-ST-017: Auto-Refresh Note

A persistent info callout (blue background, info icon) SHALL display:

> "Flattrade session tokens expire daily. You must login via browser each trading day before placing orders. Auto-refresh is not possible due to OAuth requirements."

---

## 4. Risk Management Settings

All risk management parameters are referenced from and consumed by the Risk Management Engine (see `05-LIVE-TRADING/03-risk-management.md`). Changes to these settings take effect immediately for new checks; in-flight orders already submitted are not affected.

### FR-ST-020: Daily Loss Limit (Absolute)

- **Label**: "Daily Loss Limit (INR)"
- **Field type**: `<input type="number">`
- **Default**: `10000`
- **Validation**: min 0, step 100, integer only
- **Prefix**: INR symbol
- **Help text**: "Maximum net loss allowed in a single trading day. When breached, the circuit breaker activates."
- **Error messages**: "Value must be 0 or greater" (negative), "Must be a whole number" (decimal)
- **Format**: Indian number format with commas (displayed as `10,000`)

### FR-ST-021: Daily Loss Limit (Percentage)

- **Label**: "Daily Loss Limit (%)"
- **Field type**: `<input type="number">`
- **Default**: `2`
- **Validation**: min 0, max 100, step 0.1, up to 1 decimal place
- **Suffix**: `%`
- **Help text**: "Maximum daily loss as a percentage of total capital. Whichever limit (absolute or percentage) is hit first triggers the circuit breaker."
- **Error messages**: "Value must be between 0 and 100"

### FR-ST-022: Maximum Open Positions

- **Label**: "Max Open Positions"
- **Field type**: `<input type="number">`
- **Default**: `10`
- **Validation**: min 1, max 50, integer only
- **Help text**: "Maximum number of simultaneous open positions across all strategies and manual trades. New orders are blocked when this limit is reached."
- **Error messages**: "Value must be between 1 and 50"

### FR-ST-023: Maximum Capital Deployed

- **Label**: "Max Capital Deployed (%)"
- **Field type**: slider with numeric input
- **Default**: `80`
- **Validation**: min 10, max 100, step 5
- **Suffix**: `%`
- **Help text**: "Maximum percentage of total capital that can be deployed in open positions at any time. Keeps a cash reserve for margin calls or new opportunities."
- **Visual**: slider track with labeled ticks at 10%, 25%, 50%, 75%, 100%
- **Error messages**: "Value must be between 10 and 100"

### FR-ST-024: Maximum Single Order Value

- **Label**: "Max Single Order Value (INR)"
- **Field type**: `<input type="number">`
- **Default**: `500000`
- **Validation**: min 0, step 1000, integer only
- **Prefix**: INR symbol
- **Help text**: "Maximum value for any single order. Orders exceeding this are rejected before submission to the broker."
- **Format**: Indian number format (displayed as `5,00,000`)
- **Error messages**: "Value must be 0 or greater"

### FR-ST-025: Kill Switch Loss Multiplier

- **Label**: "Kill Switch Loss Multiplier"
- **Field type**: `<input type="number">`
- **Default**: `2`
- **Validation**: min 1.5, max 5, step 0.1, up to 1 decimal place
- **Suffix**: `x`
- **Help text**: "Kill switch activates when daily loss exceeds this multiplier times the daily loss limit. E.g., if daily loss limit is 10,000 and multiplier is 2x, kill switch triggers at 20,000 loss. Closes all positions and halts all trading."
- **Error messages**: "Value must be between 1.5 and 5"

### FR-ST-026: Auto Square-Off Time

- **Label**: "Auto Square-Off Time"
- **Field type**: time picker (`<input type="time">`)
- **Default**: `"15:15"` (3:15 PM IST)
- **Validation**: must be between 09:15 and 15:30 (within market hours)
- **Help text**: "All intraday (MIS) positions are automatically squared off at this time. Set 15-20 minutes before market close for safety."
- **Error messages**: "Time must be between 09:15 and 15:30"

### FR-ST-027: Auto Square-Off Enabled

- **Label**: "Enable Auto Square-Off"
- **Field type**: toggle switch
- **Default**: `true` (ON)
- **Help text**: "When enabled, all intraday positions are automatically closed at the configured time. Strongly recommended to leave enabled."
- **Warning**: when toggled OFF, show an inline warning: "Disabling auto square-off may result in positions being converted to delivery or penalties from the broker."

### FR-ST-028: Circuit Breaker — Consecutive Losses

- **Label**: "Circuit Breaker: Consecutive Losses"
- **Field type**: `<input type="number">`
- **Default**: `3`
- **Validation**: min 1, max 10, integer only
- **Help text**: "Number of consecutive losing trades that triggers the circuit breaker cooldown. Pauses all automated trading for the cooldown period."
- **Error messages**: "Value must be between 1 and 10"

### FR-ST-029: Circuit Breaker — Cooldown Period

- **Label**: "Circuit Breaker: Cooldown (minutes)"
- **Field type**: `<input type="number">`
- **Default**: `15`
- **Validation**: min 5, max 60, step 5, integer only
- **Suffix**: `min`
- **Help text**: "Duration in minutes that automated trading is paused after the circuit breaker triggers. Manual trading remains available during cooldown."
- **Error messages**: "Value must be between 5 and 60"

### FR-ST-02A: Drawdown Limit

- **Label**: "Maximum Drawdown (%)"
- **Field type**: `<input type="number">`
- **Default**: `5`
- **Validation**: min 1, max 20, step 0.5, up to 1 decimal place
- **Suffix**: `%`
- **Help text**: "Maximum drawdown from peak portfolio value. When breached, all strategies are paused. Calculated as: (Peak Value - Current Value) / Peak Value x 100."
- **Error messages**: "Value must be between 1 and 20"

### Risk Management Settings Summary Table

| FR ID | Parameter | Field Type | Default | Min | Max | Step | Unit |
|-------|-----------|-----------|---------|-----|-----|------|------|
| FR-ST-020 | Daily Loss Limit (INR) | number | 10,000 | 0 | -- | 100 | INR |
| FR-ST-021 | Daily Loss Limit (%) | number | 2 | 0 | 100 | 0.1 | % |
| FR-ST-022 | Max Open Positions | number | 10 | 1 | 50 | 1 | -- |
| FR-ST-023 | Max Capital Deployed (%) | slider | 80 | 10 | 100 | 5 | % |
| FR-ST-024 | Max Single Order Value | number | 5,00,000 | 0 | -- | 1000 | INR |
| FR-ST-025 | Kill Switch Loss Multiplier | number | 2 | 1.5 | 5 | 0.1 | x |
| FR-ST-026 | Auto Square-Off Time | time | 15:15 | 09:15 | 15:30 | -- | HH:MM |
| FR-ST-027 | Auto Square-Off Enabled | toggle | true | -- | -- | -- | bool |
| FR-ST-028 | Circuit Breaker Consec. Losses | number | 3 | 1 | 10 | 1 | -- |
| FR-ST-029 | Circuit Breaker Cooldown | number | 15 | 5 | 60 | 5 | min |
| FR-ST-02A | Drawdown Limit (%) | number | 5 | 1 | 20 | 0.5 | % |

---

## 5. Trading Preferences

### FR-ST-030: Default Exchange

- **Label**: "Default Exchange"
- **Field type**: dropdown select (`<select>`)
- **Options**: `NSE` (National Stock Exchange — Equity), `NFO` (NSE Futures & Options)
- **Default**: `NSE`
- **Help text**: "Pre-selected exchange when opening the Trading Terminal or creating a new strategy."

### FR-ST-031: Default Product Type

- **Label**: "Default Product Type"
- **Field type**: dropdown select
- **Options**: `MIS` (Margin Intraday Square-off), `CNC` (Cash and Carry / Delivery), `NRML` (Normal — F&O carry forward)
- **Default**: `MIS`
- **Help text**: "Pre-selected product type for new orders. MIS for intraday, CNC for equity delivery, NRML for F&O overnight."

### FR-ST-032: Default Order Type

- **Label**: "Default Order Type"
- **Field type**: dropdown select
- **Options**: `MARKET`, `LIMIT`
- **Default**: `MARKET`
- **Help text**: "Pre-selected order type. Market orders execute immediately at best price. Limit orders execute at your specified price or better."

### FR-ST-033: Default Quantity

- **Label**: "Default Quantity"
- **Field type**: `<input type="number">`
- **Default**: `1`
- **Validation**: min 1, max 10000, integer only
- **Help text**: "Default number of shares/lots pre-filled in order forms."
- **Error messages**: "Quantity must be between 1 and 10,000"

### FR-ST-034: Slippage Model

- **Label**: "Slippage Model"
- **Field type**: dropdown + numeric input (composite)
- **Dropdown options**:
  - `Fixed (bps)` — slippage as basis points (1 bps = 0.01%)
  - `Percentage` — slippage as a percentage of order value
  - `Volume-based` — slippage calculated from order size relative to average volume
- **Default**: `Fixed (bps)` with value `5`
- **Numeric input validation**: min 0, max 100, step 0.5
- **Help text**: "Slippage model used in backtesting and paper trading to simulate real-world execution costs. Fixed bps is recommended for most use cases."
- **Error messages**: "Slippage value must be between 0 and 100"

### FR-ST-035: Commission Model

- **Label**: "Commission Model"
- **Field type**: dropdown + numeric input (composite)
- **Dropdown options**:
  - `Flat per order` — fixed INR amount per executed order
  - `Per lot` — fixed INR amount per lot (F&O)
- **Default**: `Flat per order` with value `20`
- **Numeric input validation**: min 0, step 1
- **Prefix**: INR symbol
- **Help text**: "Brokerage commission model for P&L calculations and backtest cost simulation."
- **Note**: for detailed commission breakdown (STT, exchange charges, SEBI fee, stamp duty, GST), link to a "Commission Details" expandable panel below with fields:

| Sub-field | Default | Validation | Help Text |
|-----------|---------|------------|-----------|
| STT Delivery (%) | 0.1 | 0-1, 4 decimals | "STT on delivery buy+sell side" |
| STT Intraday (%) | 0.025 | 0-1, 4 decimals | "STT on intraday sell side only" |
| STT Futures (%) | 0.0125 | 0-1, 4 decimals | "STT on futures sell side only" |
| STT Options (%) | 0.0625 | 0-1, 4 decimals | "STT on options sell side only" |
| Exchange Charges (%) | 0.00325 | 0-1, 6 decimals | "NSE transaction charges" |
| SEBI Fee (%) | 0.0001 | 0-1, 6 decimals | "SEBI turnover fee" |
| Stamp Duty (%) | 0.003 | 0-1, 4 decimals | "Stamp duty on buy side" |
| GST (%) | 18 | 0-100, 0 decimals | "GST on brokerage + exchange charges" |
| DP Charges (INR) | 15.93 | min 0, 2 decimals | "Per ISIN per delivery sell" |

### FR-ST-036: Paper Trading Starting Capital

- **Label**: "Paper Trading Starting Capital (INR)"
- **Field type**: `<input type="number">`
- **Default**: `1000000` (10,00,000 / 10 Lakh)
- **Validation**: min 10000, step 10000, integer only
- **Prefix**: INR symbol
- **Help text**: "Initial virtual capital allocated when creating a new paper trading session."
- **Format**: Indian number format (displayed as `10,00,000`)
- **Error messages**: "Capital must be at least 10,000"

### FR-ST-037: Enable Sound Alerts

- **Label**: "Sound Alerts"
- **Field type**: toggle switch
- **Default**: `true` (ON)
- **Help text**: "Master toggle for all sound alerts. When off, no sounds play regardless of individual event settings."

### FR-ST-038: Enable Desktop Notifications

- **Label**: "Desktop Notifications"
- **Field type**: toggle switch
- **Default**: `false` (OFF)
- **Help text**: "Enable browser push notifications for trading events. You will be prompted to grant browser permission."
- **Behavior on first enable**: calls `Notification.requestPermission()`. If denied, reverts toggle to OFF with message: "Browser notification permission denied. Enable it in browser settings."

---

## 6. Market Hours Configuration

### FR-ST-040: Market Open Time

- **Label**: "Market Open Time"
- **Field type**: time picker (`<input type="time">`)
- **Default**: `"09:15"` (9:15 AM IST)
- **Validation**: must be between 00:00 and 23:59
- **Help text**: "Normal NSE market open time. Editable for testing or special trading sessions."
- **Warning**: if changed from 09:15, show inline warning: "Non-standard market open time. Reset to 09:15 for production use."

### FR-ST-041: Market Close Time

- **Label**: "Market Close Time"
- **Field type**: time picker
- **Default**: `"15:30"` (3:30 PM IST)
- **Validation**: must be after Market Open Time
- **Help text**: "Normal NSE market close time."
- **Error messages**: "Close time must be after open time"

### FR-ST-042: Pre-Open Session Start

- **Label**: "Pre-Open Session Start"
- **Field type**: time picker
- **Default**: `"09:00"` (9:00 AM IST)
- **Validation**: must be before Market Open Time
- **Help text**: "NSE pre-open auction session start time. Used for market status display."
- **Error messages**: "Pre-open time must be before market open time"

### FR-ST-043: Post-Close Time

- **Label**: "Post-Close Time"
- **Field type**: time picker
- **Default**: `"15:40"` (3:40 PM IST)
- **Validation**: must be after Market Close Time
- **Help text**: "Time after which the market is considered fully closed (post-close session ends). Used for end-of-day processing."
- **Error messages**: "Post-close time must be after market close time"

### FR-ST-044: Holiday Calendar

- **Label**: "NSE Holiday Calendar"
- **Field type**: interactive calendar/list with add/remove
- **Default data source**: auto-fetched from NSE website at the start of each calendar year
- **Display**: table with columns: Date, Day, Holiday Name, Type (Trading Holiday / Settlement Holiday)
- **Actions**:
  - **Add Holiday**: date picker + text input for holiday name; adds a custom holiday entry
  - **Remove Holiday**: delete button per row with confirmation: "Remove [date] from holiday list?"
  - **Refresh from NSE**: button that re-fetches the official NSE holiday list, merging with any manual entries
- **Validation**: cannot add a date that already exists; date must be in the current or next calendar year
- **Help text**: "NSE holidays when the market is closed. Auto-fetched from NSE; you can add/remove entries for custom non-trading days."

### FR-ST-045: Timezone Display

- **Label**: "Timezone"
- **Field type**: read-only display (not editable)
- **Value**: `"IST (Asia/Kolkata, UTC+05:30)"`
- **Help text**: "All times in the platform are displayed in Indian Standard Time. This is not configurable."

---

## 7. Notification Settings

### FR-ST-050: In-App Toast Notifications Toggle

- **Label**: "In-App Toast Notifications"
- **Field type**: toggle switch
- **Default**: `true` (ON)
- **Help text**: "Show toast popups in the bottom-right corner for trading events. Disabling this silences all toasts except critical errors."

### FR-ST-051: Desktop/Browser Push Notifications Toggle

- **Label**: "Browser Push Notifications"
- **Field type**: toggle switch
- **Default**: `false` (OFF)
- **Help text**: "Send browser notifications even when the Fortune Theorem tab is not focused. Requires browser permission."
- **Behavior**: on first enable, requests `Notification.requestPermission()`. Reverts to OFF if denied.

### FR-ST-052: Sound Alerts with Volume

- **Label**: "Sound Alerts"
- **Sub-fields**:
  1. **Master toggle**: ON/OFF (default ON)
  2. **Volume slider**: horizontal slider, 0-100%, default 70%
     - Slider shows current percentage value
     - Speaker icon changes: muted (0%), low (1-33%), medium (34-66%), high (67-100%)
     - Slider disabled when master toggle is OFF
  3. **Preview button**: small play icon button that plays a sample alert sound at the current volume level

### FR-ST-053: Event Notification Matrix

A table/grid SHALL allow the user to configure notification channels per event:

| Event | Toast (Default) | Sound (Default) | Desktop (Default) |
|-------|:---------------:|:---------------:|:------------------:|
| Order Placed | ON | OFF | OFF |
| Order Filled | ON | ON | ON |
| Order Rejected | ON | ON | ON |
| Strategy Started | ON | OFF | OFF |
| Strategy Stopped | ON | ON | OFF |
| Risk Alert | ON | ON | ON |
| Kill Switch Triggered | ON | ON | ON |
| Broker Disconnected | ON | ON | ON |
| Daily Target Hit | ON | ON | ON |
| Market Open/Close | ON | OFF | OFF |

Each cell in the grid SHALL be a checkbox toggle. The grid headers (Toast, Sound, Desktop) SHALL have "Select All" / "Deselect All" toggles.

- **Sound column**: all checkboxes disabled when master sound toggle (FR-ST-052) is OFF
- **Desktop column**: all checkboxes disabled when browser push toggle (FR-ST-051) is OFF
- **Toast column**: all checkboxes disabled when toast toggle (FR-ST-050) is OFF

---

## 8. Data Management

### FR-ST-060: Database Size Overview

A read-only panel SHALL display current database statistics:

- **Total database size**: e.g., `"245 MB"` (from `pg_database_size()`)
- **Per-table breakdown** (collapsible):

| Table | Rows | Size | Compression |
|-------|------|------|-------------|
| candles_1min | 12,345,678 | 180 MB | 65% ratio |
| candles_5min | 2,469,135 | 35 MB | 60% ratio |
| candles_1day | 45,000 | 2 MB | N/A |
| trades | 5,432 | 1 MB | N/A |
| orders | 8,765 | 2 MB | N/A |
| settings | 48 | <1 MB | N/A |
| strategies | 12 | <1 MB | N/A |

- **Refresh button**: re-queries database statistics on demand
- Help text: "Database storage usage. TimescaleDB hypertables with compression enabled use significantly less disk space."

### FR-ST-061: Historical Data Retention Period

- **Label**: "Data Retention Period"
- **Field type**: dropdown select
- **Options**: `1 Year`, `2 Years`, `5 Years`, `Unlimited` (default)
- **Default**: `Unlimited`
- **Help text**: "Data older than the retention period is automatically deleted during nightly maintenance. 'Unlimited' keeps all data."
- **Warning on change**: if changed from Unlimited to a finite period, show: "Data older than [period] will be deleted during the next maintenance window. This cannot be undone."

### FR-ST-062: TimescaleDB Compression Toggle

- **Label**: "Enable Data Compression"
- **Field type**: toggle switch
- **Default**: `true` (ON)
- **Help text**: "TimescaleDB native compression for historical candle data. Reduces storage by 60-90% with minimal query performance impact. Applies to data older than 7 days."
- **Visual**: when enabled, show current compression ratio (e.g., "Current compression ratio: 65%")

### FR-ST-063: Clean Old Data

A button labeled "Clean Old Data" SHALL be provided with:

1. **Date picker**: user selects a cutoff date
2. **Preview**: before execution, show "This will delete X records (Y MB) older than [date]"
3. **Confirmation**: "Permanently delete all data before [date]? This cannot be undone. Type 'DELETE' to confirm."
4. **Execution**: runs `DELETE FROM candles WHERE timestamp < [date]` (or equivalent hypertable operation)
5. **Result toast**: "Deleted X records. Freed approximately Y MB."

### FR-ST-064: Export All Data

A button labeled "Export Database" SHALL be provided that:

1. Shows a loading indicator: "Generating database export..."
2. Executes `pg_dump` of the Fortune Theorem database (compressed, `.sql.gz` format)
3. Triggers a browser download of the file: `fortune_theorem_export_YYYYMMDD_HHMMSS.sql.gz`
4. Shows toast: "Database exported successfully ([size])"
5. On failure: "Export failed: [error message]"

### FR-ST-065: Import Data

A button labeled "Import Database" SHALL be provided with:

1. **File upload**: accepts `.sql` or `.sql.gz` files
2. **Warning dialog**: "Importing a database dump will REPLACE ALL current data. Create a backup first? [Cancel / Backup & Import / Import Only]"
3. If "Backup & Import" selected: creates a backup first (FR-ST-064), then proceeds with import
4. **Execution**: runs `pg_restore` or `psql` to restore the dump
5. **Result toast**: "Database imported successfully from [filename]"
6. **Requires backend restart** after import (show warning)

### FR-ST-066: Active Hypertable Chunks

A read-only panel SHALL display TimescaleDB chunk information:

- List of active chunks with: chunk name, time range, size, compression status (compressed/uncompressed)
- **Compress button** per uncompressed chunk: manually triggers compression for that chunk
- **Decompress button** per compressed chunk: decompresses for faster query access
- Help text: "TimescaleDB organizes time-series data into chunks. Compression reduces storage but slightly increases query time."

### FR-ST-067: Manual Vacuum/Analyze

A button labeled "Run Maintenance" SHALL be provided that:

1. Executes `VACUUM ANALYZE` on all Fortune Theorem tables
2. Shows progress indicator: "Running database maintenance..."
3. Displays result: "Maintenance complete. Tables vacuumed and statistics updated."
4. **Schedule note**: "PostgreSQL auto-vacuum handles this automatically. Manual runs are rarely needed."

---

## 9. System Configuration

### FR-ST-070: Backend Port

- **Label**: "Backend Port"
- **Field type**: `<input type="number">`
- **Default**: `3001`
- **Validation**: min 1024, max 65535, integer only
- **Help text**: "Port the Elysia backend server listens on. Requires restart to take effect."
- **Warning on change**: "Changing the port requires a backend restart. The frontend must also be updated to connect to the new port."
- **Error messages**: "Port must be between 1024 and 65535"

### FR-ST-071: Frontend Port

- **Label**: "Frontend Port"
- **Field type**: `<input type="number">`
- **Default**: `5173`
- **Validation**: min 1024, max 65535, integer only, must differ from backend port
- **Help text**: "Port the Vite dev server / frontend serves on. Requires restart to take effect."
- **Error messages**: "Port must be between 1024 and 65535", "Frontend and backend ports must be different"

### FR-ST-072: Database Connection String

- **Label**: "Database Connection"
- **Field type**: read-only text display
- **Value**: sourced from `DATABASE_URL` environment variable, with password masked (e.g., `postgresql://fortune:****@localhost:5432/fortune_theorem`)
- **Copy button**: copies the masked string to clipboard
- **Help text**: "Database connection is configured via the DATABASE_URL environment variable. Cannot be changed from the UI."
- **Status indicator**: green "Connected" or red "Disconnected" based on current connection state

### FR-ST-073: Claude CLI Path

- **Label**: "Claude CLI Path"
- **Field type**: `<input type="text">`
- **Default**: auto-detected from system PATH (runs `which claude` on startup)
- **Validation**: must be a valid file path; backend verifies the file exists and is executable
- **Status badge**: "Detected" (green) if auto-detected, "Not Found" (yellow) if not found, "Custom" (blue) if manually set
- **Help text**: "Path to the Claude CLI executable. Used by the AI Assistant module. Auto-detected from your system PATH."
- **Detect button**: re-runs auto-detection and updates the field
- **Error messages**: "File not found at specified path", "File is not executable"

### FR-ST-074: Log Level

- **Label**: "Log Level"
- **Field type**: dropdown select
- **Options**: `debug`, `info` (default), `warn`, `error`
- **Default**: `info`
- **Help text**: "Controls verbosity of backend logging. 'debug' logs everything (verbose). 'error' logs only errors."
- **Behavior**: change takes effect immediately without restart

### FR-ST-075: Enable Request Logging

- **Label**: "Request Logging"
- **Field type**: toggle switch
- **Default**: `false` (OFF)
- **Help text**: "Log all HTTP requests to the backend (method, URL, status, duration). Useful for debugging. May impact performance if left on."

### FR-ST-076: WebSocket Reconnect Interval

- **Label**: "WebSocket Reconnect Interval"
- **Field type**: `<input type="number">`
- **Default**: `5`
- **Validation**: min 1, max 60, integer only
- **Suffix**: `seconds`
- **Help text**: "How often the frontend attempts to reconnect after a WebSocket disconnection. Lower values mean faster recovery but more reconnect attempts."
- **Error messages**: "Value must be between 1 and 60"

### FR-ST-077: Tick Batch Interval

- **Label**: "Tick Batch Interval"
- **Field type**: `<input type="number">`
- **Default**: `250`
- **Validation**: min 50, max 2000, step 50, integer only
- **Suffix**: `ms`
- **Help text**: "How often market ticks are batched and broadcast via WebSocket. Lower values give faster updates but increase CPU usage. 250ms is recommended."
- **Error messages**: "Value must be between 50 and 2000"

---

## 10. Appearance

### FR-ST-080: Theme Selection

- **Label**: "Theme"
- **Field type**: radio group or segmented control
- **Options**: `Dark` (default) — only dark theme supported initially
- **Default**: `Dark`
- **Help text**: "Dark theme is optimized for extended screen time during market hours. Light theme will be available in a future release."
- **Visual**: show a small preview swatch next to each option
- **Persistence**: stored in both database and `localStorage` (key: `app_theme`) for instant load before API response

### FR-ST-081: Chart Color Scheme

- **Label**: "Chart Colors"
- **Field type**: radio group
- **Options**:
  1. **Green / Red** (default): bullish candles green (#22C55E), bearish candles red (#EF4444)
  2. **Blue / Orange**: bullish candles blue (#3B82F6), bearish candles orange (#F97316)
- **Default**: `Green / Red`
- **Help text**: "Color scheme for candlestick charts. Blue/Orange option is provided for users with red-green color vision deficiency."
- **Preview**: show a small 4-candle sample chart in the selected color scheme

### FR-ST-082: Number Format

- **Label**: "Number Format"
- **Field type**: read-only display (not configurable)
- **Value**: `"Indian (1,00,000)"` — always Indian lakhs/crores grouping
- **Help text**: "All monetary values are displayed in Indian number format (lakhs, crores). This is not configurable."

### FR-ST-083: Decimal Precision for Prices

- **Label**: "Price Decimal Places"
- **Field type**: dropdown select
- **Options**: `0`, `1`, `2` (default), `3`, `4`
- **Default**: `2`
- **Help text**: "Number of decimal places shown for stock prices. 2 is standard for NSE. Use 4 for sub-paise precision in F&O."

### FR-ST-084: Font Size

- **Label**: "Font Size"
- **Field type**: segmented control / radio group
- **Options**: `Small` (12px base), `Medium` (14px base, default), `Large` (16px base)
- **Default**: `Medium`
- **Help text**: "Base font size for the entire application. Affects all text elements proportionally."
- **Preview**: sample text in each size shown inline
- **Persistence**: stored in both database and `localStorage` (key: `app_font_size`) for instant load

---

## 11. API Endpoints

### 11.1 Settings CRUD

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|-------------|----------|
| `GET` | `/api/settings` | Get all settings grouped by section | — | Full settings object |
| `PUT` | `/api/settings` | Update multiple settings (partial merge) | `{ section: { key: value } }` | Updated settings |
| `GET` | `/api/settings/:section` | Get a specific section | — | Section settings object |
| `PUT` | `/api/settings/:section` | Update a specific section | `{ key: value }` | Updated section |

#### GET /api/settings — Response

```json
{
  "status": "success",
  "data": {
    "broker_zerodha": {
      "user_id": "AB1234",
      "password": "********",
      "totp_secret": "********",
      "auto_login": true,
      "last_login": "2026-02-14T08:45:12+05:30",
      "connection_status": "connected"
    },
    "broker_flattrade": {
      "client_id": "FT001234",
      "api_key": "abc123def456",
      "api_secret": "********",
      "redirect_url": "http://localhost:3001/api/auth/flattrade/callback",
      "token_status": "valid",
      "last_token_refresh": "2026-02-14T09:01:33+05:30"
    },
    "risk_management": {
      "daily_loss_limit_inr": 10000,
      "daily_loss_limit_pct": 2,
      "max_open_positions": 10,
      "max_capital_deployed_pct": 80,
      "max_single_order_value": 500000,
      "kill_switch_loss_multiplier": 2,
      "auto_squareoff_time": "15:15",
      "auto_squareoff_enabled": true,
      "circuit_breaker_consecutive_losses": 3,
      "circuit_breaker_cooldown_min": 15,
      "drawdown_limit_pct": 5
    },
    "trading_preferences": {
      "default_exchange": "NSE",
      "default_product_type": "MIS",
      "default_order_type": "MARKET",
      "default_quantity": 1,
      "slippage_model": "fixed_bps",
      "slippage_value": 5,
      "commission_model": "flat_per_order",
      "commission_value": 20,
      "commission_details": {
        "stt_delivery": 0.1,
        "stt_intraday": 0.025,
        "stt_futures": 0.0125,
        "stt_options": 0.0625,
        "exchange_charges": 0.00325,
        "sebi_fee": 0.0001,
        "stamp_duty": 0.003,
        "gst": 18,
        "dp_charges": 15.93
      },
      "paper_trading_capital": 1000000,
      "sound_alerts": true,
      "desktop_notifications": false
    },
    "market_hours": {
      "market_open": "09:15",
      "market_close": "15:30",
      "pre_open_start": "09:00",
      "post_close": "15:40",
      "timezone": "Asia/Kolkata"
    },
    "notifications": {
      "toast_enabled": true,
      "desktop_enabled": false,
      "sound_enabled": true,
      "sound_volume": 70,
      "event_config": {
        "order_placed": { "toast": true, "sound": false, "desktop": false },
        "order_filled": { "toast": true, "sound": true, "desktop": true },
        "order_rejected": { "toast": true, "sound": true, "desktop": true },
        "strategy_started": { "toast": true, "sound": false, "desktop": false },
        "strategy_stopped": { "toast": true, "sound": true, "desktop": false },
        "risk_alert": { "toast": true, "sound": true, "desktop": true },
        "kill_switch": { "toast": true, "sound": true, "desktop": true },
        "broker_disconnected": { "toast": true, "sound": true, "desktop": true },
        "daily_target_hit": { "toast": true, "sound": true, "desktop": true },
        "market_open_close": { "toast": true, "sound": false, "desktop": false }
      }
    },
    "data_management": {
      "retention_period": "unlimited",
      "compression_enabled": true
    },
    "system": {
      "backend_port": 3001,
      "frontend_port": 5173,
      "database_url": "postgresql://fortune:****@localhost:5432/fortune_theorem",
      "claude_cli_path": "/usr/local/bin/claude",
      "log_level": "info",
      "request_logging": false,
      "websocket_reconnect_interval": 5,
      "tick_batch_interval": 250
    },
    "appearance": {
      "theme": "dark",
      "chart_color_scheme": "green_red",
      "number_format": "indian",
      "decimal_precision": 2,
      "font_size": "medium"
    }
  }
}
```

#### PUT /api/settings — Request

```json
{
  "risk_management": {
    "daily_loss_limit_inr": 15000,
    "max_open_positions": 8
  }
}
```

#### PUT /api/settings — Response

```json
{
  "status": "success",
  "message": "Settings updated successfully",
  "updated_sections": ["risk_management"],
  "updated_keys": ["daily_loss_limit_inr", "max_open_positions"]
}
```

### 11.2 Broker Connection Testing

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|-------------|----------|
| `POST` | `/api/settings/test-zerodha` | Test Zerodha connection | — | Success/failure with details |
| `POST` | `/api/settings/test-flattrade` | Test Flattrade connection | — | Success/failure with details |

#### POST /api/settings/test-zerodha — Response (Success)

```json
{
  "status": "success",
  "message": "Zerodha connection successful",
  "data": {
    "user_id": "AB1234",
    "enctoken_obtained": true,
    "login_time": "2026-02-14T08:45:12+05:30"
  }
}
```

#### POST /api/settings/test-zerodha — Response (Failure)

```json
{
  "status": "error",
  "message": "TOTP verification failed",
  "error_code": "TOTP_FAILED",
  "step": "2fa"
}
```

#### POST /api/settings/test-flattrade — Response (Success)

```json
{
  "status": "success",
  "message": "Flattrade connection verified",
  "data": {
    "client_id": "FT001234",
    "account_name": "John Doe",
    "token_valid": true
  }
}
```

### 11.3 Database Operations

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|-------------|----------|
| `GET` | `/api/settings/db-stats` | Get database size and table stats | — | Size, row counts, compression info |
| `POST` | `/api/settings/db-export` | Trigger database export (download) | — | File download (`.sql.gz`) |
| `POST` | `/api/settings/db-import` | Import database from upload | multipart file | Success/failure |
| `POST` | `/api/settings/db-clean` | Delete data older than date | `{ "before_date": "2025-01-01" }` | Deleted count and freed space |

#### GET /api/settings/db-stats — Response

```json
{
  "status": "success",
  "data": {
    "total_size": "245 MB",
    "total_size_bytes": 256901120,
    "tables": [
      {
        "name": "candles_1min",
        "rows": 12345678,
        "size": "180 MB",
        "size_bytes": 188743680,
        "compression_ratio": 0.65,
        "is_hypertable": true
      },
      {
        "name": "candles_5min",
        "rows": 2469135,
        "size": "35 MB",
        "size_bytes": 36700160,
        "compression_ratio": 0.60,
        "is_hypertable": true
      },
      {
        "name": "trades",
        "rows": 5432,
        "size": "1 MB",
        "size_bytes": 1048576,
        "is_hypertable": false
      }
    ],
    "chunks": [
      {
        "chunk_name": "_hyper_1_1_chunk",
        "hypertable": "candles_1min",
        "time_range": "2025-01-01 to 2025-01-07",
        "size": "12 MB",
        "compressed": true
      }
    ]
  }
}
```

### 11.4 Holiday Calendar

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|-------------|----------|
| `GET` | `/api/settings/holidays` | Get all holidays for current year | — | Holiday list |
| `POST` | `/api/settings/holidays` | Add a custom holiday | `{ "date": "2026-03-15", "name": "Custom Holiday", "type": "trading" }` | Created holiday |
| `DELETE` | `/api/settings/holidays/:date` | Remove a holiday by date | — | Deletion confirmation |

#### GET /api/settings/holidays — Response

```json
{
  "status": "success",
  "data": {
    "year": 2026,
    "holidays": [
      {
        "date": "2026-01-26",
        "day": "Monday",
        "name": "Republic Day",
        "type": "trading",
        "source": "nse"
      },
      {
        "date": "2026-03-10",
        "day": "Tuesday",
        "name": "Maha Shivaratri",
        "type": "trading",
        "source": "nse"
      },
      {
        "date": "2026-03-15",
        "day": "Sunday",
        "name": "Custom Holiday",
        "type": "trading",
        "source": "manual"
      }
    ],
    "last_synced_from_nse": "2026-01-02T10:00:00+05:30"
  }
}
```

---

## 12. Database Storage

### 12.1 Settings Table Schema

```sql
CREATE TABLE settings (
    id              SERIAL PRIMARY KEY,
    section         VARCHAR(50) NOT NULL,       -- e.g., 'risk_management', 'broker_zerodha'
    key             VARCHAR(100) NOT NULL,       -- e.g., 'daily_loss_limit_inr', 'user_id'
    value           JSONB NOT NULL,              -- stores typed values: numbers, strings, booleans, objects
    is_encrypted    BOOLEAN DEFAULT FALSE,       -- flag indicating value is AES-256-GCM encrypted
    default_value   JSONB NOT NULL,              -- hardcoded default for reset operations
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(section, key)
);

-- Index for fast lookups by section
CREATE INDEX idx_settings_section ON settings(section);

-- Trigger to auto-update updated_at
CREATE TRIGGER settings_updated_at
    BEFORE UPDATE ON settings
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();
```

### 12.2 Holiday Calendar Table

```sql
CREATE TABLE holidays (
    id              SERIAL PRIMARY KEY,
    date            DATE NOT NULL UNIQUE,
    name            VARCHAR(100) NOT NULL,
    day_of_week     VARCHAR(10) NOT NULL,       -- 'Monday', 'Tuesday', etc.
    type            VARCHAR(20) NOT NULL DEFAULT 'trading',  -- 'trading' or 'settlement'
    source          VARCHAR(10) NOT NULL DEFAULT 'nse',      -- 'nse' (auto-fetched) or 'manual'
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_holidays_date ON holidays(date);
CREATE INDEX idx_holidays_year ON holidays(EXTRACT(YEAR FROM date));
```

### 12.3 Encryption

All sensitive values SHALL be encrypted using AES-256-GCM:

1. **Encryption key**: derived from the `ENCRYPTION_KEY` environment variable using PBKDF2 with a random salt (stored alongside ciphertext)
2. **Encrypted fields**: Zerodha password, Zerodha TOTP secret, Flattrade API secret
3. **Storage format**: `{ "iv": "<hex>", "salt": "<hex>", "ciphertext": "<hex>", "tag": "<hex>" }` stored as JSONB
4. **Key rotation**: a `POST /api/settings/rotate-encryption-key` endpoint SHALL re-encrypt all sensitive values with a new key

### 12.4 In-Memory Cache

Settings SHALL be cached in memory on the Elysia backend:

1. **Cache load**: all settings loaded from database into a `Map<string, SettingsSection>` on server startup
2. **Cache invalidation**: cache entry updated immediately when a `PUT /api/settings` request modifies a value
3. **Cache read**: all `GET /api/settings` requests read from cache (0ms database overhead)
4. **Fallback**: if a setting is missing from cache and database, the hardcoded default value is returned

---

## 13. Environment Variables

Settings that can be overridden via `.env` file. Environment variables take precedence over database-stored values.

```bash
# Database
DATABASE_URL=postgresql://fortune:password@localhost:5432/fortune_theorem

# Server Ports
BACKEND_PORT=3001
FRONTEND_PORT=5173

# Encryption
ENCRYPTION_KEY=your-32-byte-encryption-key-here

# Zerodha Credentials (optional — can also be set via UI)
ZERODHA_USER_ID=
ZERODHA_PASSWORD=
ZERODHA_TOTP_SECRET=

# Flattrade Credentials (optional — can also be set via UI)
FLATTRADE_CLIENT_ID=
FLATTRADE_API_KEY=
FLATTRADE_API_SECRET=
FLATTRADE_REDIRECT_URL=http://localhost:3001/api/auth/flattrade/callback

# AI Assistant
CLAUDE_CLI_PATH=/usr/local/bin/claude

# Logging
LOG_LEVEL=info

# Runtime
NODE_ENV=production
```

**Precedence rules**:

1. Environment variable (`.env` file or system env) — highest priority
2. Database-stored setting — normal priority
3. Hardcoded default — lowest priority (fallback)

When a setting is overridden by an env var, the UI SHALL display a lock icon and tooltip: "This setting is overridden by the [VAR_NAME] environment variable" and the field SHALL be read-only.

---

## 14. Integration Points

This section documents how Settings integrates with and is consumed by other modules.

| Module | Document Reference | Settings Consumed |
|--------|-------------------|-------------------|
| Risk Management Engine | `05-LIVE-TRADING/03-risk-management.md` | All FR-ST-020 through FR-ST-02A risk parameters |
| Live Trading / Order Execution | `05-LIVE-TRADING/01-live-trading-engine.md` | Broker credentials, trading preferences (FR-ST-030-038) |
| Zerodha Integration | `15-BROKER-INTEGRATIONS/01-zerodha-integration.md` | Zerodha credentials (FR-ST-001-008), auto-login settings |
| Flattrade Integration | `15-BROKER-INTEGRATIONS/02-flattrade-integration.md` | Flattrade credentials (FR-ST-010-017) |
| AI Assistant | `09-AI-ASSISTANT/01-ai-assistant.md` | Claude CLI path (FR-ST-073) |
| Historical Data | `14-HISTORICAL-DATA/01-historical-data.md` | Data retention (FR-ST-061), compression (FR-ST-062) |
| WebSocket / Real-time | `17-WEBSOCKET-REALTIME/01-websocket-realtime.md` | Reconnect interval (FR-ST-076), tick batch interval (FR-ST-077) |
| Market Status | `13-MARKET-STATUS/01-market-status.md` | Market hours (FR-ST-040-043), holidays (FR-ST-044), timezone (FR-ST-045) |
| Dashboard | `01-DASHBOARD/01-dashboard.md` | Appearance settings (FR-ST-080-084) |
| Paper Trading | `04-PAPER-TRADING/01-paper-trading.md` | Paper trading capital (FR-ST-036), slippage model (FR-ST-034) |
| Backtesting | `03-BACKTESTING/01-backtesting.md` | Commission model (FR-ST-035), slippage model (FR-ST-034) |

---

## 15. Edge Cases

### EC-ST-001: Invalid Settings Prevention

All form inputs SHALL validate on blur and on submit. Invalid values SHALL NOT be persisted to the database. Field-level inline error messages SHALL display below the invalid field. The Save button SHALL be disabled while any validation error exists.

### EC-ST-002: Database Connection String Change

If the `DATABASE_URL` environment variable is changed, the backend requires a full restart. The UI SHALL display a warning: "Database connection changes require a backend restart. Current session will be interrupted." This field is read-only in the UI (env var only).

### EC-ST-003: Encrypted Credential Migration

When the `ENCRYPTION_KEY` environment variable is changed:

1. The system SHALL detect the key change on startup by attempting to decrypt a known test value
2. If decryption fails with the new key, the system SHALL prompt the admin to provide the old key for re-encryption
3. A `POST /api/settings/rotate-encryption-key` endpoint SHALL accept the old key and re-encrypt all sensitive values with the new key
4. If the old key is unavailable, all encrypted settings must be re-entered manually

### EC-ST-004: Settings Import Schema Compatibility

When importing settings from a database backup:

1. The system SHALL check the schema version of the imported data against the current schema
2. If versions match: import proceeds normally
3. If imported version is older: the system SHALL run migration transforms to upgrade setting keys/values to the current schema
4. If imported version is newer: the import SHALL be rejected with message "Backup is from a newer version. Please update Fortune Theorem first."

### EC-ST-005: Concurrent Settings Updates

Since Fortune Theorem is a single-user platform, concurrent updates are unlikely. However, if two browser tabs update the same setting simultaneously:

1. Last-write-wins semantics apply
2. The `updated_at` timestamp ensures the most recent write is preserved
3. Both tabs receive a success response

### EC-ST-006: Missing or Corrupt Settings

On backend startup, if the settings table is missing entries or contains corrupt JSONB:

1. Missing entries SHALL be auto-populated with default values
2. Corrupt JSONB SHALL be replaced with the default value and a warning logged
3. The system SHALL always start successfully even with a completely empty settings table

### EC-ST-007: Broker Credential Expiry During Active Trading

If Zerodha enctoken expires during active market hours:

1. The system SHALL detect the expiry (WebSocket disconnection or HTTP 401)
2. If auto-login (FR-ST-006) is enabled, attempt immediate re-login
3. If re-login fails or auto-login is disabled, send a "Broker Disconnected" notification
4. All active strategies that depend on market data SHALL be paused (not stopped)
5. Strategies auto-resume when connection is re-established

### EC-ST-008: Port Conflict on Startup

If the configured backend or frontend port is already in use:

1. The system SHALL log an error: "Port [X] is already in use"
2. The system SHALL NOT auto-select an alternate port (to prevent confusion)
3. The user must change the port in settings or environment variable and restart

---

## 16. Acceptance Criteria

### Settings Page Layout

- **AC-ST-001**: The Settings page SHALL load at route `/settings` within 500ms, displaying the sidebar with all 8 sections and the first section (Broker Configuration) pre-selected.
- **AC-ST-002**: Clicking any sidebar section SHALL load its form content within 200ms without a full page reload.
- **AC-ST-003**: The Save button SHALL be disabled (greyed out) when no changes have been made to the current section.
- **AC-ST-004**: The Save button SHALL become enabled (primary color) when any field value differs from the last-saved value.
- **AC-ST-005**: Clicking Save SHALL persist all changes for the current section and display a success toast within 500ms.
- **AC-ST-006**: The Reset button SHALL revert all fields to their last-saved values without making any API call.
- **AC-ST-007**: Navigating away from a section with unsaved changes SHALL display the unsaved changes confirmation dialog.

### Broker Configuration — Zerodha

- **AC-ST-010**: Entering a valid User ID (e.g., "AB1234"), Password, and TOTP Secret and clicking Save SHALL persist the values and show a success toast.
- **AC-ST-011**: The Password and TOTP Secret fields SHALL display as "********" when loaded from the API, never showing the actual values.
- **AC-ST-012**: Clicking "Test Connection" with valid credentials SHALL show a green "Connected successfully" badge within 15 seconds.
- **AC-ST-013**: Clicking "Test Connection" with invalid credentials SHALL show a red error message specifying the failure reason within 15 seconds.
- **AC-ST-014**: The connection status indicator SHALL update automatically every 60 seconds to reflect the current enctoken validity.
- **AC-ST-015**: The Auto-Login toggle SHALL be disabled with a tooltip when any credential field is empty.
- **AC-ST-016**: The Copy button on the enctoken field SHALL copy the full enctoken to the clipboard and show a confirmation toast.

### Broker Configuration — Flattrade

- **AC-ST-020**: Entering valid Flattrade Client ID, API Key, and API Secret and clicking Save SHALL persist the values and show a success toast.
- **AC-ST-021**: The API Secret field SHALL display as "********" when loaded, never showing the actual value.
- **AC-ST-022**: Clicking "Test Connection" with a valid session token SHALL show "Connected" with the account name within 10 seconds.
- **AC-ST-023**: Clicking "Test Connection" with no token or expired token SHALL show an appropriate error message.
- **AC-ST-024**: The auto-refresh note SHALL always be visible in the Flattrade section.

### Risk Management

- **AC-ST-030**: All 11 risk management fields SHALL display with their correct default values on first load.
- **AC-ST-031**: Entering a value outside the min/max range SHALL display an inline validation error on blur.
- **AC-ST-032**: The Max Capital Deployed slider SHALL update the numeric display in real-time as the slider is dragged.
- **AC-ST-033**: Saving risk management settings SHALL immediately make them available to the Risk Management Engine without a restart.
- **AC-ST-034**: Toggling Auto Square-Off to OFF SHALL display the inline warning about position conversion.

### Trading Preferences

- **AC-ST-040**: All trading preference dropdowns SHALL display the correct default selections on first load.
- **AC-ST-041**: Changing the slippage model dropdown SHALL update the numeric input label and validation rules accordingly.
- **AC-ST-042**: The paper trading capital field SHALL display in Indian number format (e.g., "10,00,000").
- **AC-ST-043**: The commission details expandable panel SHALL show all 9 sub-fields with correct defaults.

### Market Hours

- **AC-ST-050**: The market hours fields SHALL default to standard NSE timings (09:00, 09:15, 15:30, 15:40).
- **AC-ST-051**: Changing the market open time to a non-standard value SHALL display the inline warning.
- **AC-ST-052**: The close time field SHALL reject any value that is before or equal to the open time.
- **AC-ST-053**: Adding a holiday via the calendar SHALL create a new entry that appears in the table.
- **AC-ST-054**: Removing a holiday SHALL remove it from the table after confirmation.
- **AC-ST-055**: The "Refresh from NSE" button SHALL update the holiday list and show a toast with the count of changes.

### Notifications

- **AC-ST-060**: The event notification matrix SHALL render all 10 events with 3 checkboxes each (30 checkboxes total).
- **AC-ST-061**: Toggling the master sound toggle to OFF SHALL visually disable all Sound column checkboxes.
- **AC-ST-062**: The volume slider SHALL play a preview sound at the new volume level when the Preview button is clicked.
- **AC-ST-063**: Enabling desktop notifications for the first time SHALL trigger the browser permission dialog.

### Data Management

- **AC-ST-070**: The database size panel SHALL display accurate total and per-table sizes within 2 seconds of loading.
- **AC-ST-071**: Clicking "Clean Old Data" SHALL show a preview of affected records before requiring confirmation.
- **AC-ST-072**: The "Export Database" button SHALL generate and trigger a browser download of a `.sql.gz` file.
- **AC-ST-073**: The "Import Database" button SHALL accept only `.sql` or `.sql.gz` files.
- **AC-ST-074**: The compression toggle SHALL enable/disable TimescaleDB compression and show the current ratio.

### System Configuration

- **AC-ST-080**: The database connection string SHALL display with the password masked (asterisks).
- **AC-ST-081**: Changing the log level SHALL take effect immediately (verified by observing backend log output).
- **AC-ST-082**: The Claude CLI path SHALL auto-detect on load and show a "Detected" or "Not Found" badge.
- **AC-ST-083**: Port fields SHALL reject values outside the 1024-65535 range.
- **AC-ST-084**: Settings overridden by environment variables SHALL display as read-only with a lock icon.

### Appearance

- **AC-ST-090**: Changing the chart color scheme SHALL update chart previews in real-time.
- **AC-ST-091**: Changing font size SHALL immediately resize all text elements across the application.
- **AC-ST-092**: The decimal precision setting SHALL affect all price displays across the platform.
- **AC-ST-093**: Appearance settings SHALL persist across browser refreshes (via localStorage).

### Security

- **AC-ST-100**: No password, TOTP secret, or API secret SHALL ever appear in plaintext in API responses.
- **AC-ST-101**: No sensitive value SHALL appear in backend log output at any log level.
- **AC-ST-102**: All encrypted values in the database SHALL be stored as AES-256-GCM ciphertext, verifiable by querying the `settings` table directly.
- **AC-ST-103**: The encryption key rotation endpoint SHALL successfully re-encrypt all sensitive values without data loss.

### Performance

- **AC-ST-110**: `GET /api/settings` SHALL respond within 50ms (served from cache).
- **AC-ST-111**: `PUT /api/settings` SHALL persist and update cache within 200ms.
- **AC-ST-112**: The Settings page frontend SHALL load all sections and render the active form within 500ms.
- **AC-ST-113**: Database statistics (`GET /api/settings/db-stats`) SHALL respond within 2 seconds.

---

## 17. TypeScript Interfaces

### 17.1 Settings Data Model

```typescript
// ============================================================
// Settings Data Model — TypeScript Interfaces
// ============================================================

// --- Top-Level Settings Object ---

export interface AppSettings {
  broker_zerodha: ZerodhaSettings;
  broker_flattrade: FlattradeSettings;
  risk_management: RiskManagementSettings;
  trading_preferences: TradingPreferences;
  market_hours: MarketHoursSettings;
  notifications: NotificationSettings;
  data_management: DataManagementSettings;
  system: SystemSettings;
  appearance: AppearanceSettings;
}

// --- Broker: Zerodha ---

export interface ZerodhaSettings {
  user_id: string;                          // FR-ST-001
  password: string;                         // FR-ST-002 (always "********" in API responses)
  totp_secret: string;                      // FR-ST-003 (always "********" in API responses)
  auto_login: boolean;                      // FR-ST-006
  last_login: string | null;                // FR-ST-007 (ISO 8601 timestamp or null)
  connection_status: ZerodhaConnectionStatus; // FR-ST-005
  enctoken_masked: string | null;           // FR-ST-008 (masked display value)
}

export type ZerodhaConnectionStatus = 'connected' | 'disconnected' | 'expired';

// --- Broker: Flattrade ---

export interface FlattradeSettings {
  client_id: string;                        // FR-ST-010
  api_key: string;                          // FR-ST-011
  api_secret: string;                       // FR-ST-012 (always "********" in API responses)
  redirect_url: string;                     // FR-ST-013
  token_status: FlattradeTokenStatus;       // FR-ST-015
  last_token_refresh: string | null;        // FR-ST-016 (ISO 8601 timestamp or null)
}

export type FlattradeTokenStatus = 'valid' | 'expired' | 'not_set';

// --- Risk Management ---

export interface RiskManagementSettings {
  daily_loss_limit_inr: number;             // FR-ST-020 (default: 10000)
  daily_loss_limit_pct: number;             // FR-ST-021 (default: 2)
  max_open_positions: number;               // FR-ST-022 (default: 10)
  max_capital_deployed_pct: number;         // FR-ST-023 (default: 80)
  max_single_order_value: number;           // FR-ST-024 (default: 500000)
  kill_switch_loss_multiplier: number;      // FR-ST-025 (default: 2)
  auto_squareoff_time: string;              // FR-ST-026 (default: "15:15", format HH:MM)
  auto_squareoff_enabled: boolean;          // FR-ST-027 (default: true)
  circuit_breaker_consecutive_losses: number; // FR-ST-028 (default: 3)
  circuit_breaker_cooldown_min: number;     // FR-ST-029 (default: 15)
  drawdown_limit_pct: number;              // FR-ST-02A (default: 5)
}

// --- Trading Preferences ---

export interface TradingPreferences {
  default_exchange: Exchange;               // FR-ST-030
  default_product_type: ProductType;        // FR-ST-031
  default_order_type: OrderType;            // FR-ST-032
  default_quantity: number;                 // FR-ST-033
  slippage_model: SlippageModel;            // FR-ST-034
  slippage_value: number;                   // FR-ST-034 (numeric value for selected model)
  commission_model: CommissionModel;        // FR-ST-035
  commission_value: number;                 // FR-ST-035 (numeric value for selected model)
  commission_details: CommissionDetails;    // FR-ST-035 (detailed breakdown)
  paper_trading_capital: number;            // FR-ST-036
  sound_alerts: boolean;                    // FR-ST-037
  desktop_notifications: boolean;           // FR-ST-038
}

export type Exchange = 'NSE' | 'NFO';
export type ProductType = 'MIS' | 'CNC' | 'NRML';
export type OrderType = 'MARKET' | 'LIMIT';
export type SlippageModel = 'fixed_bps' | 'percentage' | 'volume_based';
export type CommissionModel = 'flat_per_order' | 'per_lot';

export interface CommissionDetails {
  stt_delivery: number;                     // default: 0.1 (%)
  stt_intraday: number;                     // default: 0.025 (%)
  stt_futures: number;                      // default: 0.0125 (%)
  stt_options: number;                      // default: 0.0625 (%)
  exchange_charges: number;                 // default: 0.00325 (%)
  sebi_fee: number;                         // default: 0.0001 (%)
  stamp_duty: number;                       // default: 0.003 (%)
  gst: number;                              // default: 18 (%)
  dp_charges: number;                       // default: 15.93 (INR)
}

// --- Market Hours ---

export interface MarketHoursSettings {
  market_open: string;                      // FR-ST-040 (format HH:MM, default "09:15")
  market_close: string;                     // FR-ST-041 (format HH:MM, default "15:30")
  pre_open_start: string;                   // FR-ST-042 (format HH:MM, default "09:00")
  post_close: string;                       // FR-ST-043 (format HH:MM, default "15:40")
  timezone: string;                         // FR-ST-045 (always "Asia/Kolkata", read-only)
}

// --- Notifications ---

export interface NotificationSettings {
  toast_enabled: boolean;                   // FR-ST-050 (default: true)
  desktop_enabled: boolean;                 // FR-ST-051 (default: false)
  sound_enabled: boolean;                   // FR-ST-052 (default: true)
  sound_volume: number;                     // FR-ST-052 (default: 70, range 0-100)
  event_config: EventNotificationConfig;    // FR-ST-053
}

export interface EventNotificationConfig {
  order_placed: NotificationChannels;
  order_filled: NotificationChannels;
  order_rejected: NotificationChannels;
  strategy_started: NotificationChannels;
  strategy_stopped: NotificationChannels;
  risk_alert: NotificationChannels;
  kill_switch: NotificationChannels;
  broker_disconnected: NotificationChannels;
  daily_target_hit: NotificationChannels;
  market_open_close: NotificationChannels;
}

export interface NotificationChannels {
  toast: boolean;
  sound: boolean;
  desktop: boolean;
}

// --- Data Management ---

export interface DataManagementSettings {
  retention_period: RetentionPeriod;        // FR-ST-061
  compression_enabled: boolean;             // FR-ST-062 (default: true)
}

export type RetentionPeriod = '1_year' | '2_years' | '5_years' | 'unlimited';

// --- System ---

export interface SystemSettings {
  backend_port: number;                     // FR-ST-070 (default: 3001)
  frontend_port: number;                    // FR-ST-071 (default: 5173)
  database_url: string;                     // FR-ST-072 (read-only, masked)
  claude_cli_path: string;                  // FR-ST-073
  log_level: LogLevel;                      // FR-ST-074
  request_logging: boolean;                 // FR-ST-075 (default: false)
  websocket_reconnect_interval: number;     // FR-ST-076 (default: 5, seconds)
  tick_batch_interval: number;              // FR-ST-077 (default: 250, ms)
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

// --- Appearance ---

export interface AppearanceSettings {
  theme: Theme;                             // FR-ST-080
  chart_color_scheme: ChartColorScheme;     // FR-ST-081
  number_format: NumberFormat;              // FR-ST-082 (always 'indian')
  decimal_precision: number;                // FR-ST-083 (default: 2, range 0-4)
  font_size: FontSize;                      // FR-ST-084
}

export type Theme = 'dark';                 // Only dark supported initially
export type ChartColorScheme = 'green_red' | 'blue_orange';
export type NumberFormat = 'indian';        // Only Indian format supported
export type FontSize = 'small' | 'medium' | 'large';

// --- Holiday ---

export interface Holiday {
  date: string;                             // ISO date string (YYYY-MM-DD)
  day: string;                              // Day of week name
  name: string;                             // Holiday name
  type: 'trading' | 'settlement';
  source: 'nse' | 'manual';
}

// --- Database Stats ---

export interface DatabaseStats {
  total_size: string;                       // Human-readable (e.g., "245 MB")
  total_size_bytes: number;
  tables: TableStats[];
  chunks: ChunkInfo[];
}

export interface TableStats {
  name: string;
  rows: number;
  size: string;
  size_bytes: number;
  compression_ratio?: number;               // Only for hypertables
  is_hypertable: boolean;
}

export interface ChunkInfo {
  chunk_name: string;
  hypertable: string;
  time_range: string;
  size: string;
  compressed: boolean;
}

// --- API Response Wrappers ---

export interface ApiResponse<T = unknown> {
  status: 'success' | 'error';
  message?: string;
  data?: T;
  error_code?: string;
}

export interface SettingsUpdateResponse {
  status: 'success';
  message: string;
  updated_sections: string[];
  updated_keys: string[];
}

export interface ConnectionTestResponse {
  status: 'success' | 'error';
  message: string;
  data?: {
    user_id?: string;
    client_id?: string;
    account_name?: string;
    enctoken_obtained?: boolean;
    token_valid?: boolean;
    login_time?: string;
  };
  error_code?: string;
  step?: string;
}
```

### 17.2 Validation Schema (Zod)

```typescript
import { z } from 'zod';

// --- Risk Management Validation ---

export const riskManagementSchema = z.object({
  daily_loss_limit_inr: z.number().int().min(0),
  daily_loss_limit_pct: z.number().min(0).max(100),
  max_open_positions: z.number().int().min(1).max(50),
  max_capital_deployed_pct: z.number().int().min(10).max(100).multipleOf(5),
  max_single_order_value: z.number().int().min(0),
  kill_switch_loss_multiplier: z.number().min(1.5).max(5),
  auto_squareoff_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Invalid time format'),
  auto_squareoff_enabled: z.boolean(),
  circuit_breaker_consecutive_losses: z.number().int().min(1).max(10),
  circuit_breaker_cooldown_min: z.number().int().min(5).max(60).multipleOf(5),
  drawdown_limit_pct: z.number().min(1).max(20),
});

// --- Trading Preferences Validation ---

export const tradingPreferencesSchema = z.object({
  default_exchange: z.enum(['NSE', 'NFO']),
  default_product_type: z.enum(['MIS', 'CNC', 'NRML']),
  default_order_type: z.enum(['MARKET', 'LIMIT']),
  default_quantity: z.number().int().min(1).max(10000),
  slippage_model: z.enum(['fixed_bps', 'percentage', 'volume_based']),
  slippage_value: z.number().min(0).max(100),
  commission_model: z.enum(['flat_per_order', 'per_lot']),
  commission_value: z.number().min(0),
  paper_trading_capital: z.number().int().min(10000),
  sound_alerts: z.boolean(),
  desktop_notifications: z.boolean(),
});

// --- Market Hours Validation ---

export const marketHoursSchema = z.object({
  market_open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  market_close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  pre_open_start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  post_close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
}).refine(
  (data) => data.pre_open_start < data.market_open,
  { message: 'Pre-open time must be before market open time', path: ['pre_open_start'] }
).refine(
  (data) => data.market_open < data.market_close,
  { message: 'Market close must be after market open', path: ['market_close'] }
).refine(
  (data) => data.market_close < data.post_close,
  { message: 'Post-close must be after market close', path: ['post_close'] }
);

// --- Zerodha Credentials Validation ---

export const zerodhaSettingsSchema = z.object({
  user_id: z.string().min(6).max(8).regex(/^[A-Z0-9]+$/, 'Must be alphanumeric uppercase'),
  password: z.string().min(6),
  totp_secret: z.string().min(16).max(32).regex(/^[A-Z2-7=]+$/, 'Must be valid Base32'),
  auto_login: z.boolean(),
});

// --- Flattrade Credentials Validation ---

export const flattradeSettingsSchema = z.object({
  client_id: z.string().min(4).max(10).regex(/^[A-Za-z0-9]+$/),
  api_key: z.string().min(1),
  api_secret: z.string().min(1),
  redirect_url: z.string().url(),
});

// --- System Settings Validation ---

export const systemSettingsSchema = z.object({
  backend_port: z.number().int().min(1024).max(65535),
  frontend_port: z.number().int().min(1024).max(65535),
  claude_cli_path: z.string().min(1),
  log_level: z.enum(['debug', 'info', 'warn', 'error']),
  request_logging: z.boolean(),
  websocket_reconnect_interval: z.number().int().min(1).max(60),
  tick_batch_interval: z.number().int().min(50).max(2000).multipleOf(50),
}).refine(
  (data) => data.backend_port !== data.frontend_port,
  { message: 'Frontend and backend ports must be different', path: ['frontend_port'] }
);

// --- Appearance Validation ---

export const appearanceSchema = z.object({
  theme: z.literal('dark'),
  chart_color_scheme: z.enum(['green_red', 'blue_orange']),
  decimal_precision: z.number().int().min(0).max(4),
  font_size: z.enum(['small', 'medium', 'large']),
});

// --- Notification Settings Validation ---

export const notificationChannelsSchema = z.object({
  toast: z.boolean(),
  sound: z.boolean(),
  desktop: z.boolean(),
});

export const notificationSettingsSchema = z.object({
  toast_enabled: z.boolean(),
  desktop_enabled: z.boolean(),
  sound_enabled: z.boolean(),
  sound_volume: z.number().int().min(0).max(100),
  event_config: z.object({
    order_placed: notificationChannelsSchema,
    order_filled: notificationChannelsSchema,
    order_rejected: notificationChannelsSchema,
    strategy_started: notificationChannelsSchema,
    strategy_stopped: notificationChannelsSchema,
    risk_alert: notificationChannelsSchema,
    kill_switch: notificationChannelsSchema,
    broker_disconnected: notificationChannelsSchema,
    daily_target_hit: notificationChannelsSchema,
    market_open_close: notificationChannelsSchema,
  }),
});

// --- Holiday Validation ---

export const holidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD format'),
  name: z.string().min(1).max(100),
  type: z.enum(['trading', 'settlement']),
});

// --- Data Management Validation ---

export const dataManagementSchema = z.object({
  retention_period: z.enum(['1_year', '2_years', '5_years', 'unlimited']),
  compression_enabled: z.boolean(),
});
```

### 17.3 Default Values Constant

```typescript
export const DEFAULT_SETTINGS: AppSettings = {
  broker_zerodha: {
    user_id: '',
    password: '',
    totp_secret: '',
    auto_login: false,
    last_login: null,
    connection_status: 'disconnected',
    enctoken_masked: null,
  },
  broker_flattrade: {
    client_id: '',
    api_key: '',
    api_secret: '',
    redirect_url: 'http://localhost:3001/api/auth/flattrade/callback',
    token_status: 'not_set',
    last_token_refresh: null,
  },
  risk_management: {
    daily_loss_limit_inr: 10000,
    daily_loss_limit_pct: 2,
    max_open_positions: 10,
    max_capital_deployed_pct: 80,
    max_single_order_value: 500000,
    kill_switch_loss_multiplier: 2,
    auto_squareoff_time: '15:15',
    auto_squareoff_enabled: true,
    circuit_breaker_consecutive_losses: 3,
    circuit_breaker_cooldown_min: 15,
    drawdown_limit_pct: 5,
  },
  trading_preferences: {
    default_exchange: 'NSE',
    default_product_type: 'MIS',
    default_order_type: 'MARKET',
    default_quantity: 1,
    slippage_model: 'fixed_bps',
    slippage_value: 5,
    commission_model: 'flat_per_order',
    commission_value: 20,
    commission_details: {
      stt_delivery: 0.1,
      stt_intraday: 0.025,
      stt_futures: 0.0125,
      stt_options: 0.0625,
      exchange_charges: 0.00325,
      sebi_fee: 0.0001,
      stamp_duty: 0.003,
      gst: 18,
      dp_charges: 15.93,
    },
    paper_trading_capital: 1000000,
    sound_alerts: true,
    desktop_notifications: false,
  },
  market_hours: {
    market_open: '09:15',
    market_close: '15:30',
    pre_open_start: '09:00',
    post_close: '15:40',
    timezone: 'Asia/Kolkata',
  },
  notifications: {
    toast_enabled: true,
    desktop_enabled: false,
    sound_enabled: true,
    sound_volume: 70,
    event_config: {
      order_placed:       { toast: true,  sound: false, desktop: false },
      order_filled:       { toast: true,  sound: true,  desktop: true  },
      order_rejected:     { toast: true,  sound: true,  desktop: true  },
      strategy_started:   { toast: true,  sound: false, desktop: false },
      strategy_stopped:   { toast: true,  sound: true,  desktop: false },
      risk_alert:         { toast: true,  sound: true,  desktop: true  },
      kill_switch:        { toast: true,  sound: true,  desktop: true  },
      broker_disconnected:{ toast: true,  sound: true,  desktop: true  },
      daily_target_hit:   { toast: true,  sound: true,  desktop: true  },
      market_open_close:  { toast: true,  sound: false, desktop: false },
    },
  },
  data_management: {
    retention_period: 'unlimited',
    compression_enabled: true,
  },
  system: {
    backend_port: 3001,
    frontend_port: 5173,
    database_url: '',
    claude_cli_path: '/usr/local/bin/claude',
    log_level: 'info',
    request_logging: false,
    websocket_reconnect_interval: 5,
    tick_batch_interval: 250,
  },
  appearance: {
    theme: 'dark',
    chart_color_scheme: 'green_red',
    number_format: 'indian',
    decimal_precision: 2,
    font_size: 'medium',
  },
};
```
