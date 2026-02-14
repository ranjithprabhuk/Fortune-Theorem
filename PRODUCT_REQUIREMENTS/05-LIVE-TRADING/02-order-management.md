# Order Management

> **Module:** 05-LIVE-TRADING | **File:** 02-order-management.md
> **Last Updated:** 2026-02-14

## 1. Purpose & Overview

The Order Management system handles the **complete order lifecycle** for live trading via the Flattrade broker API. It provides the translation layer between Fortune Theorem's internal order model and Flattrade's API format, manages order state transitions, supports all Indian market order types, and provides a comprehensive order book view.

### Design Principles

- **Complete type coverage** -- support every order type that Flattrade offers, mapped cleanly from the internal model.
- **State machine rigor** -- every order follows a well-defined state machine; no ambiguous states.
- **Pre-validation** -- validate orders locally before sending to the broker to catch errors early and reduce API round-trips.
- **Full audit trail** -- every order action (place, modify, cancel) is logged with request/response pairs.

---

## 2. Supported Order Types

### 2.1 Market Order (MKT)

- **FR-OM-001**: The system shall support **Market Orders** for immediate execution at the best available price:

  | Parameter       | Value                                              |
  |----------------|----------------------------------------------------|
  | prctyp         | `"MKT"`                                            |
  | prc            | `"0"` (price not applicable for market orders)      |
  | mkt_protection | `"5"` (5% market protection, configurable)          |

  - **Use case**: When execution speed is more important than price precision. Suitable for liquid instruments where bid-ask spread is tight.
  - **Behavior**: Executes at the best available price in the order book. Market protection prevents fills at prices more than 5% away from LTP.
  - **Risk note**: In illiquid stocks or during high volatility, market orders may fill at significantly different prices than LTP. The 5% market protection mitigates extreme slippage.
  - **Validation**: Quantity must be > 0 and within lot size constraints. No price validation needed.

### 2.2 Limit Order (LMT)

- **FR-OM-002**: The system shall support **Limit Orders** for execution at a specific price or better:

  | Parameter       | Value                                              |
  |----------------|----------------------------------------------------|
  | prctyp         | `"LMT"`                                            |
  | prc            | `"{specified_price}"` (as string)                   |

  - **Use case**: When you want to buy at a specific price or lower, or sell at a specific price or higher. Preferred for strategies with price-sensitive entry/exit logic.
  - **Behavior**: Buy limit fills at limit price or lower; sell limit fills at limit price or higher. If the current market price is already favorable, fills immediately.
  - **Validation**:
    - Price must be > 0
    - Price must be a valid tick size increment (e.g., multiples of 0.05 for equities)
    - Price must be within the day's circuit limits (upper and lower price bands)
    - Buy price should not be unreasonably above LTP (configurable threshold, default 5%)
    - Sell price should not be unreasonably below LTP (configurable threshold, default 5%)

### 2.3 Stop-Loss Limit (SL-LMT)

- **FR-OM-003**: The system shall support **Stop-Loss Limit Orders** that activate at a trigger price and then execute as a limit order:

  | Parameter       | Value                                              |
  |----------------|----------------------------------------------------|
  | prctyp         | `"SL-LMT"`                                        |
  | prc            | `"{limit_price}"` (as string)                       |
  | trgprc         | `"{trigger_price}"` (as string)                     |

  - **Use case**: Stop-loss with a price limit to prevent fills at unfavorable prices. Preferred when you want protection against adverse moves but don't want to accept any price.
  - **Behavior**: Order remains dormant until LTP crosses the trigger price. Once triggered, it becomes a limit order at the specified limit price.
  - **Validation**:
    - Both `prc` and `trgprc` must be > 0
    - For sell SL: `trigger_price` should be below current LTP; `limit_price` should be at or below `trigger_price`
    - For buy SL: `trigger_price` should be above current LTP; `limit_price` should be at or above `trigger_price`
    - Trigger price must be within circuit limits
  - **Risk note**: If the price gaps through the trigger and past the limit price, the order may not fill (unlike SL-MKT).

### 2.4 Stop-Loss Market (SL-MKT)

- **FR-OM-004**: The system shall support **Stop-Loss Market Orders** that activate at a trigger price and then execute as a market order:

  | Parameter       | Value                                              |
  |----------------|----------------------------------------------------|
  | prctyp         | `"SL-MKT"`                                        |
  | prc            | `"0"`                                              |
  | trgprc         | `"{trigger_price}"` (as string)                     |
  | mkt_protection | `"5"` (5% market protection, configurable)          |

  - **Use case**: Guaranteed stop-loss execution. When you must exit a position regardless of price once the trigger is hit. Preferred for risk management in volatile markets.
  - **Behavior**: Order remains dormant until LTP crosses the trigger price. Once triggered, it becomes a market order and fills at the best available price.
  - **Validation**:
    - `trgprc` must be > 0
    - For sell SL: trigger price should be below current LTP
    - For buy SL: trigger price should be above current LTP
    - Trigger price must be within circuit limits
  - **Risk note**: In fast-moving markets, the fill price may be significantly different from the trigger price. Market protection limits extreme adverse fills.

### 2.5 Bracket Order (BO)

- **FR-OM-005**: The system shall support **Bracket Orders** that automatically place target and stop-loss orders upon entry fill:

  | Parameter       | Value                                              |
  |----------------|----------------------------------------------------|
  | prd            | `"B"`                                              |
  | blprc          | `"{stoploss_price}"` (as string)                    |
  | bpprc          | `"{target_price}"` (as string)                      |
  | trailprc       | `"{trailing_sl_points}"` (as string, optional)      |

  - **Use case**: Primary order type for algorithmic strategies with built-in risk management. Entry order + automatic target + automatic stop-loss in a single order.
  - **Behavior**:
    1. Entry order is placed (MKT or LMT)
    2. Upon entry fill, two child orders are created by the exchange:
       - **Target**: Limit order to book profit at `entry_price + target_points` (long) or `entry_price - target_points` (short)
       - **Stop-loss**: SL order at `entry_price - stoploss_points` (long) or `entry_price + stoploss_points` (short)
    3. When either child fills, the other is automatically cancelled (OCO)
    4. If `trailprc` is specified, the stop-loss moves in favor as the price moves:
       - Long: when price rises by `trail_points`, SL moves up by `trail_points`
       - Short: when price falls by `trail_points`, SL moves down by `trail_points`
  - **Validation**:
    - `blprc` (stop-loss) must be > 0
    - `bpprc` (target) must be > 0
    - For buy BO: target > entry price, stoploss < entry price
    - For sell BO: target < entry price, stoploss > entry price
    - Product must be intraday (MIS)
    - Only available during market hours
  - **Exit**: Use `ExitSNOOrder` API to exit a bracket order before target/SL is hit

### 2.6 Cover Order (CO)

- **FR-OM-006**: The system shall support **Cover Orders** that automatically place a stop-loss order upon entry fill:

  | Parameter       | Value                                              |
  |----------------|----------------------------------------------------|
  | prd            | `"H"`                                              |
  | blprc          | `"{stoploss_price}"` (as string)                    |

  - **Use case**: When you want guaranteed stop-loss protection but prefer to manage the target exit manually or via strategy logic. Lower margin requirement than regular MIS due to defined risk.
  - **Behavior**:
    1. Entry order is placed (MKT or LMT)
    2. Upon entry fill, a stop-loss child order is created at the specified stop-loss price
    3. No target order is created -- user/strategy must explicitly close the position
    4. The stop-loss order cannot be cancelled independently
  - **Validation**:
    - `blprc` (stop-loss) must be > 0
    - For buy CO: stoploss < entry price, within exchange-allowed SL range
    - For sell CO: stoploss > entry price, within exchange-allowed SL range
    - Product is intraday only
  - **Exit**: Use `ExitSNOOrder` API to exit the cover order

### 2.7 GTT Order (Good-Till-Triggered)

- **FR-OM-007**: The system shall support **GTT Orders** that remain active across trading sessions until the trigger condition is met:

  | Parameter       | Value                                              |
  |----------------|----------------------------------------------------|
  | API Endpoint   | `PlaceGTTOrder`                                    |
  | ai_t           | Trigger type: `"LTP_A_O"` (LTP above or equal), `"LTP_B_O"` (LTP below or equal) |
  | d              | Trigger value (price) as string                     |

  - **Use case**: Long-term entry/exit orders that persist across days. "Buy RELIANCE if it drops to 2400" without needing to place a new order every day.
  - **Behavior**:
    - GTT order is stored at the broker level and monitored against LTP
    - When the trigger condition is met, a limit order is placed automatically
    - GTT orders survive across trading sessions (unlike regular day orders)
    - Valid for up to 1 year from placement
  - **Validation**:
    - Trigger price must be > 0
    - Trigger type must be valid (`LTP_A_O` or `LTP_B_O`)
    - Order price (limit price for the triggered order) must be > 0
    - Instrument must be valid
  - **Tracking**: GTT orders are tracked separately via `GetPendingGTTOrder` API

### 2.8 OCO Order (One-Cancels-Other)

- **FR-OM-008**: The system shall support **OCO Orders** with two trigger conditions where the first triggered cancels the other:

  | Parameter       | Value                                              |
  |----------------|----------------------------------------------------|
  | API Endpoint   | `PlaceOCOOrder`                                    |
  | oivariable     | Array of two trigger conditions                     |
  | Two order sets | Each with its own price, quantity, side              |

  - **Use case**: "Sell INFY at 1600 (target) OR at 1400 (stop-loss), whichever happens first." Useful for bracket-style exits without needing a bracket order.
  - **Behavior**:
    - Two trigger conditions are specified with two corresponding orders
    - When the first trigger condition is met, its order is placed and the other is cancelled
    - Persists across trading sessions (like GTT)
  - **Validation**:
    - Both trigger conditions must be valid
    - Both orders must be valid (quantity, price, side)
    - The two triggers should not overlap (one should be above LTP, one below)

---

## 3. Order Lifecycle State Machine

### 3.1 Order States

- **FR-OM-010**: Every order shall follow a well-defined **state machine** with the following states:

  | State             | Description                                                    | Terminal? |
  |-------------------|----------------------------------------------------------------|-----------|
  | `PENDING`         | Order submitted to Fortune Theorem backend, not yet sent to Flattrade | No  |
  | `OPEN`            | Order placed at exchange via Flattrade, waiting for fill        | No        |
  | `TRIGGER_PENDING` | SL/GTT/OCO order waiting for trigger price to be hit            | No        |
  | `PARTIAL`         | Order partially filled; some quantity executed, remainder pending| No        |
  | `COMPLETE`        | Order fully filled; all quantity executed                       | Yes       |
  | `CANCELLED`       | Order cancelled by user, strategy, or system                    | Yes       |
  | `REJECTED`        | Order rejected by exchange or broker                            | Yes       |

  **Valid State Transitions:**
  ```
  PENDING -> OPEN                 (order acknowledged by exchange)
  PENDING -> REJECTED             (order rejected before reaching exchange)
  OPEN -> COMPLETE                (full fill)
  OPEN -> PARTIAL                 (partial fill)
  OPEN -> CANCELLED               (user/system cancel)
  OPEN -> REJECTED                (exchange rejection after placement)
  OPEN -> TRIGGER_PENDING         (SL order placed, waiting for trigger)
  TRIGGER_PENDING -> OPEN         (trigger hit, order active)
  TRIGGER_PENDING -> CANCELLED    (cancelled before trigger)
  PARTIAL -> COMPLETE             (remaining quantity filled)
  PARTIAL -> CANCELLED            (remaining quantity cancelled)
  ```

  **Invalid transitions** (must never occur):
  - Any terminal state to any other state
  - `COMPLETE` to anything
  - `CANCELLED` to anything
  - `REJECTED` to anything

### 3.2 State Transition Tracking

- **FR-OM-011**: Every state transition shall be recorded with:
  - Previous state
  - New state
  - Timestamp (IST, millisecond precision)
  - Trigger reason (e.g., "exchange_ack", "fill_received", "user_cancel", "risk_limit", "auto_squareoff")
  - Filled quantity and price (for fill-related transitions)
  - Additional context (rejection reason, cancellation source)
  - Stored in `order_state_transitions` table:
    ```sql
    CREATE TABLE order_state_transitions (
      id              BIGSERIAL PRIMARY KEY,
      order_id        VARCHAR(50) NOT NULL,
      previous_state  VARCHAR(20) NOT NULL,
      new_state       VARCHAR(20) NOT NULL,
      reason          VARCHAR(100),
      filled_qty      INTEGER,
      fill_price      DECIMAL(15,4),
      details         JSONB,
      transitioned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX idx_state_transitions_order ON order_state_transitions(order_id);
    ```

### 3.3 Order History

- **FR-OM-012**: For each order, the system shall maintain **complete order history** in Flattrade's `SingleOrdHist` format:
  - Call `SingleOrdHist` API with `norenordno` to get exchange-level order history
  - Store each history entry locally for offline access
  - History includes: order placement time, exchange acknowledgment time, trigger time (for SL), partial fill events, completion/cancellation time
  - Accessible via Order Detail view and API

---

## 4. Order Modification

### 4.1 Modifiable Fields

- **FR-OM-020**: The system shall support **modifying pending/open orders** with the following changes:
  - **Price** (`prc`): change limit price for LMT orders
  - **Trigger Price** (`trgprc`): change trigger price for SL orders
  - **Quantity** (`qty`): change order quantity (can only reduce for partially filled orders)
  - **Validity** (`ret`): change from DAY to IOC or vice versa
  - Multiple fields can be modified in a single request

### 4.2 Modification API Call

- **FR-OM-021**: Order modification shall use the Flattrade `ModifyOrder` API:
  - Request: `{ uid, norenordno, exch, tsym, qty, prc, trgprc, prctyp, ret }`
  - The `norenordno` (Flattrade order number) identifies the order to modify
  - Only changed fields need to be provided; unchanged fields should still be included with current values
  - Response: `{ stat: "Ok", result: norenordno }` on success
  - Response: `{ stat: "Not_Ok", emsg: "..." }` on failure
  - Log both request and response

### 4.3 Non-Modifiable Fields

- **FR-OM-022**: The following fields **cannot be modified** on an existing order:
  - Exchange (`exch`)
  - Trading symbol (`tsym`)
  - Side/Transaction type (`trantype`)
  - Product type (`prd`)
  - To change any of these: cancel the existing order and place a new order
  - If a strategy attempts to modify a non-modifiable field, the system shall:
    1. Cancel the existing order
    2. Place a new order with the desired parameters
    3. Log this as a "cancel-replace" operation

### 4.4 Modification Audit

- **FR-OM-023**: Every order modification shall be logged in the audit trail:
  - Before values (all fields)
  - After values (changed fields highlighted)
  - Modification source: user manual, strategy logic, risk management, system (auto-squareoff)
  - Timestamp and latency
  - Flattrade response (success/failure)
  - Stored in `audit_log` with `action = 'MODIFY_ORDER'`

---

## 5. Order Cancellation

### 5.1 Single Order Cancel

- **FR-OM-030**: The system shall support **cancelling individual pending/open orders** via Flattrade `CancelOrder` API:
  - Request: `{ uid, norenordno, ordersource: "API" }`
  - Response: `{ stat: "Ok", result: norenordno }` on success
  - On success: update local order status to `CANCELLED`, record cancellation time
  - On failure: log error, keep order in current state, alert user
  - Cannot cancel orders in terminal states (COMPLETE, CANCELLED, REJECTED)
  - If order fills between cancel request and exchange processing, the cancel is rejected (order already complete)

### 5.2 Strategy-Level Cancel All

- **FR-OM-031**: The system shall support **cancelling all pending orders for a specific strategy**:
  - Query local order book for all non-terminal orders belonging to the strategy
  - For each order: call `CancelOrder` API
  - Process cancellations in parallel (up to 5 concurrent cancel requests)
  - Report results: `{ cancelled: [...orderIds], failed: [...orderIds], alreadyTerminal: [...orderIds] }`
  - Used by: strategy Stop, strategy Force Close, strategy Pause (optional)

### 5.3 Global Cancel All (Kill Switch)

- **FR-OM-032**: The system shall support **cancelling all pending orders across all strategies**:
  - Fetch full OrderBook from Flattrade to get all active orders
  - For each order not in terminal state: call `CancelOrder` API
  - Process cancellations in parallel (up to 10 concurrent cancel requests)
  - This is part of the Kill Switch flow (FR-RM-030)
  - Report complete results and log in audit trail
  - Continue even if some cancellations fail (best-effort, retry failures once)

### 5.4 Bracket/Cover Order Exit

- **FR-OM-033**: For **Bracket Orders (BO) and Cover Orders (CO)**, regular `CancelOrder` does not work on child orders. The system shall use:
  - Flattrade `ExitSNOOrder` API to exit the entire bracket/cover order
  - Request: `{ uid, norenordno, ordersource: "API", product: "B" }` for BO or `{ ..., product: "H" }` for CO
  - This cancels the remaining child orders and closes the position at market price
  - `norenordno` should be the **child order** number (not the parent entry order)
  - On success: both target and stop-loss child orders are cancelled; a market exit order is placed
  - Log the exit with all child order IDs and the resulting market order

---

## 6. Order Book View

### 6.1 Order Book Table

- **FR-OM-040**: The Order Book page shall display a **table of all orders for the current trading day**:
  - Default view: today's orders, sorted by time descending (newest first)
  - Table supports: sorting by any column, pagination (50 orders per page), and inline actions

### 6.2 Table Columns

- **FR-OM-041**: The order book table shall include the following columns:

  | Column        | Description                                    | Format                    |
  |---------------|------------------------------------------------|---------------------------|
  | Order ID      | Flattrade `norenordno`                         | String                    |
  | Time          | Order placement time                           | HH:MM:SS                  |
  | Symbol        | Trading symbol                                 | e.g., RELIANCE-EQ         |
  | Exchange      | NSE / BSE / NFO                                | Badge                     |
  | Side          | Buy or Sell                                    | BUY (green) / SELL (red)  |
  | Type          | Order type                                     | MKT / LMT / SL-LMT / SL-MKT |
  | Product       | Product type                                   | MIS / CNC / NRML / BO / CO|
  | Qty           | Ordered quantity                               | Integer                   |
  | Filled Qty    | Quantity filled so far                         | Integer                   |
  | Price         | Limit price (0 for MKT)                        | Decimal (2 places)        |
  | Trigger Price | Trigger price for SL orders                    | Decimal (2 places) or --  |
  | Avg Fill Price| Average price of fills                         | Decimal (2 places) or --  |
  | Status        | Current order state                            | Badge with color          |
  | Strategy      | Strategy name (or "Manual" for manual orders)  | String                    |
  | Actions       | Available actions for the order                | Buttons                   |

### 6.3 Filters

- **FR-OM-042**: The order book shall support the following **filters**:
  - **Status filter**: dropdown multi-select with options:
    - Pending, Open, Trigger Pending, Partial, Complete, Cancelled, Rejected
    - Quick filters: "Active" (Pending + Open + Trigger Pending + Partial), "Completed", "All"
  - **Strategy filter**: dropdown with all deployed strategies + "Manual" + "All"
  - **Symbol filter**: text input with autocomplete
  - **Side filter**: Buy / Sell / All
  - **Product filter**: MIS / CNC / NRML / BO / CO / All
  - **Date range**: for historical order book (default: today)
  - Filters are combinable (AND logic)
  - Filter state preserved in URL query params for bookmarking

### 6.4 Order Actions

- **FR-OM-043**: Each order row shall display **context-appropriate action buttons**:
  - **Pending/Open orders**: "Modify" button, "Cancel" button
  - **Trigger Pending orders**: "Modify" button (change trigger/price), "Cancel" button
  - **Partial orders**: "Modify" button (change remaining qty/price), "Cancel" button (cancel remaining)
  - **BO/CO orders**: "Exit" button (calls ExitSNOOrder)
  - **Complete/Cancelled/Rejected orders**: "View Details" button (no actions)
  - **Modify** opens a dialog pre-populated with current order values
  - **Cancel** shows confirmation dialog: "Cancel order {orderId} for {symbol}?"

### 6.5 Auto-Refresh

- **FR-OM-044**: The order book shall **automatically refresh** to show current status:
  - Primary method: Server-Sent Events (SSE) push order status updates to the frontend
  - Fallback method: poll Flattrade OrderBook API every 5 seconds
  - On each update: animate changed rows (brief highlight), update status badge
  - New orders appear at the top with a slide-in animation
  - Status changes shown with a brief flash animation on the status badge
  - Manual refresh button available for on-demand full reload

### 6.6 Color Coding

- **FR-OM-045**: Order book rows shall use **color coding** for quick visual scanning:
  - **Filled buy orders**: light green background (`#E8F5E9`)
  - **Filled sell orders**: light red background (`#FFEBEE`)
  - **Pending/Open orders**: white background (default)
  - **Partial orders**: light yellow background (`#FFFDE7`)
  - **Cancelled orders**: light gray background (`#F5F5F5`), text slightly dimmed
  - **Rejected orders**: light gray background with red status badge
  - **Side column**: green text for BUY, red text for SELL
  - **P&L column** (if shown): green for profit, red for loss

---

## 7. Margin Pre-Check

### 7.1 Single Order Margin Check

- **FR-OM-050**: Before placing any order, the system shall call **Flattrade `GetOrderMargin`** to verify sufficient margin:
  - Request: `{ uid, actid, exch, tsym, qty, prc, trgprc, prd, trantype, prctyp, rorgqty, rorgprc, rorgtrprc }`
  - Response includes: `marginused` (margin required), `marginusedprev` (existing margin), `remarks`
  - Compare `marginused` with available funds from Flattrade `Limits` API
  - If `available_margin < marginused`:
    - Reject the order locally (do not send to Flattrade)
    - Return error: "Insufficient margin. Required: {marginused}, Available: {available}"
    - Notify strategy via `onOrderUpdate({ status: 'REJECTED', reason: 'Insufficient margin' })`
    - Display warning in UI
  - If margin check API call fails: log warning, proceed with order (exchange will reject if insufficient)

### 7.2 Basket Margin Check

- **FR-OM-051**: For strategies that place **multiple orders simultaneously** (basket orders, BO entry), the system shall call **Flattrade `GetBasketMargin`**:
  - Request includes an array of order parameters (all orders in the basket)
  - Response includes combined margin requirement considering cross-margining benefits
  - The combined margin may be less than sum of individual margins (hedge benefit)
  - If basket margin exceeds available funds: reject the entire basket, not individual orders
  - This prevents partial basket execution that leaves unhedged positions

### 7.3 Margin Insufficient Handling

- **FR-OM-052**: When margin is insufficient, the system shall:
  1. Reject the order locally with a clear error message
  2. Log the rejection: `{ reason: "INSUFFICIENT_MARGIN", required: X, available: Y, shortfall: X-Y }`
  3. Notify the strategy via `onOrderUpdate()` with status `REJECTED` and reason
  4. Display a warning toast in the UI: "Order rejected: Insufficient margin (shortfall: {amount})"
  5. Emit `risk.margin_insufficient` event on the event bus
  6. Do NOT automatically reduce order size (user/strategy must decide)

### 7.4 Available Margin Display

- **FR-OM-053**: Available margin shall be displayed prominently on:
  - **Trading Terminal page**: in the header/toolbar area
  - **Live Trading page**: in the strategy deployment panel
  - **Order placement dialog**: next to the margin required field
  - Display format:
    ```
    Available Margin: ₹2,45,000 | Used: ₹1,55,000 | Total: ₹4,00,000
    ```
  - Margin values refreshed:
    - On page load
    - After every order fill
    - Every 60 seconds during market hours
    - On demand (refresh button)

---

## 8. Complete Field Mapping (Internal to Flattrade)

### 8.1 Order Field Mapping

- **FR-OM-060**: The complete mapping from Fortune Theorem's internal order model to Flattrade's `jData` format:

  ```
  ┌─────────────────────────┬────────────────────────┬──────────────────────────────────────────┐
  │ Internal Field          │ Flattrade jData Field  │ Mapping Rules                            │
  ├─────────────────────────┼────────────────────────┼──────────────────────────────────────────┤
  │ order.exchange          │ jData.exch             │ Pass-through: "NSE", "NFO", "BSE"        │
  │ order.tradingSymbol     │ jData.tsym             │ Flattrade-format symbol from master data │
  │ order.side              │ jData.trantype         │ BUY → "B", SELL → "S"                    │
  │ order.quantity          │ jData.qty              │ Convert to string: String(quantity)       │
  │ order.orderType         │ jData.prctyp           │ MARKET → "MKT"                           │
  │                         │                        │ LIMIT → "LMT"                            │
  │                         │                        │ SL-LIMIT → "SL-LMT"                      │
  │                         │                        │ SL-MARKET → "SL-MKT"                     │
  │ order.product           │ jData.prd              │ CNC → "C"                                │
  │                         │                        │ MIS → "I"                                │
  │                         │                        │ NRML → "M"                               │
  │                         │                        │ BO → "B"                                 │
  │                         │                        │ CO → "H"                                 │
  │ order.price             │ jData.prc              │ Convert to string; "0" for MKT orders    │
  │ order.triggerPrice      │ jData.trgprc           │ Convert to string; required for SL orders│
  │ order.stopLoss          │ jData.blprc            │ Convert to string; for BO/CO orders      │
  │ order.target            │ jData.bpprc            │ Convert to string; for BO orders         │
  │ order.trailingSL        │ jData.trailprc         │ Convert to string; for BO trailing SL    │
  │ order.validity          │ jData.ret              │ DAY → "DAY", IOC → "IOC"                 │
  │ order.disclosedQty      │ jData.dscqty           │ Convert to string; disclosed quantity     │
  │ order.amo               │ jData.amo              │ "Yes" for after-market orders             │
  │ settings.clientId       │ jData.uid              │ User's Flattrade client ID                │
  │ settings.clientId       │ jData.actid            │ Same as uid (account ID)                  │
  │ (constant)              │ jData.ordersource      │ Always "API"                              │
  │ (for MKT/SL-MKT)       │ jData.mkt_protection   │ Default "5" (5% protection)               │
  └─────────────────────────┴────────────────────────┴──────────────────────────────────────────┘
  ```

### 8.2 Response Field Mapping

- **FR-OM-061**: The mapping from Flattrade response fields to internal model:

  ```
  ┌─────────────────────────────┬────────────────────────┬──────────────────────────────────┐
  │ Flattrade Response Field    │ Internal Field         │ Notes                            │
  ├─────────────────────────────┼────────────────────────┼──────────────────────────────────┤
  │ norenordno                  │ flattradeOrderId       │ Unique order ID from Flattrade   │
  │ stat                        │ (success/failure flag)  │ "Ok" = success, "Not_Ok" = fail  │
  │ emsg                        │ rejectionReason        │ Error message on failure          │
  │ (OrderBook) status          │ orderStatus            │ Map to internal state machine     │
  │ (OrderBook) flprc           │ fillPrice              │ Average fill price                │
  │ (OrderBook) fillshares      │ filledQuantity         │ Quantity filled                   │
  │ (OrderBook) fltm            │ fillTime               │ Fill timestamp                    │
  │ (OrderBook) rejreason       │ rejectionReason        │ Exchange rejection reason          │
  │ (OrderBook) qty             │ quantity               │ Original order quantity            │
  │ (OrderBook) prc             │ price                  │ Order price                        │
  │ (OrderBook) trgprc          │ triggerPrice           │ Trigger price                      │
  │ (Limits) cash               │ availableCash          │ Available cash balance             │
  │ (Limits) marginused         │ marginUsed             │ Currently used margin              │
  │ (Limits) payin              │ totalFunds             │ Total available funds              │
  └─────────────────────────────┴────────────────────────┴──────────────────────────────────┘
  ```

### 8.3 Flattrade Order Status Mapping

- **FR-OM-062**: Map Flattrade order statuses to internal states:

  | Flattrade Status     | Internal State     | Notes                                  |
  |---------------------|--------------------|----------------------------------------|
  | `"PENDING"`         | `PENDING`          | Order received, not yet at exchange     |
  | `"OPEN"`            | `OPEN`             | Order active at exchange                |
  | `"TRIGGER_PENDING"` | `TRIGGER_PENDING`  | SL order waiting for trigger            |
  | `"COMPLETE"`        | `COMPLETE`         | Fully filled                            |
  | `"CANCELLED"`       | `CANCELLED`        | Cancelled                               |
  | `"REJECTED"`        | `REJECTED`         | Rejected by exchange                    |
  | `"INVALID_STATUS_TYPE"` | (log error)    | Unexpected status; log and alert        |

---

## 9. Order Validation Rules

### 9.1 Pre-Submission Validation

- **FR-OM-070**: Before sending any order to Flattrade, the system shall validate:

  | # | Validation                          | Rule                                                       |
  |---|-------------------------------------|-------------------------------------------------------------|
  | 1 | Quantity > 0                        | Reject if quantity is 0 or negative                         |
  | 2 | Quantity is integer                 | Reject if quantity has decimal places                        |
  | 3 | Lot size (F&O)                      | For NFO: quantity must be multiple of lot size               |
  | 4 | Price > 0 (for LMT/SL-LMT)        | Reject if price is 0 or negative for limit orders            |
  | 5 | Trigger price > 0 (for SL orders)  | Reject if trigger price is missing or invalid for SL orders  |
  | 6 | Price tick size                     | Price must be a multiple of tick size (0.05 for equities)    |
  | 7 | Circuit limits                      | Price must be within day's upper/lower circuit limits         |
  | 8 | Valid instrument                    | Trading symbol must exist in master data                     |
  | 9 | Valid exchange                      | Exchange must be NSE, BSE, or NFO                           |
  | 10| Valid product                       | Product must be a valid type for the instrument              |
  | 11| Valid order type                    | Order type must be supported for the product                 |
  | 12| Market hours (non-AMO)             | Regular orders only during 9:15 AM - 3:30 PM                |
  | 13| BO/CO restrictions                 | BO/CO only for intraday; not allowed for CNC/NRML           |
  | 14| Side consistency                   | Cannot sell more than held quantity for CNC delivery sell     |

- **FR-OM-071**: Validation errors shall be returned immediately without calling Flattrade API:
  - Error format: `{ code: "VALIDATION_ERROR", field: "quantity", message: "Quantity must be a multiple of lot size (50)", currentValue: 30, expectedRule: "multiple of 50" }`
  - Multiple validation errors may be returned at once (all checks run, not fail-fast)

---

## 10. Database Schema

- **FR-OM-080**: Order-related database tables (in addition to those defined in the Live Trading Engine document):

  ```sql
  -- Order modifications history
  CREATE TABLE order_modifications (
    id                  BIGSERIAL PRIMARY KEY,
    order_id            VARCHAR(50) NOT NULL,
    flattrade_order_id  VARCHAR(50),
    modification_source VARCHAR(20) NOT NULL,  -- USER, STRATEGY, RISK_MGMT, SYSTEM
    field_changed       VARCHAR(50) NOT NULL,   -- price, trigger_price, quantity
    old_value           VARCHAR(50),
    new_value           VARCHAR(50),
    flattrade_response  JSONB,
    success             BOOLEAN NOT NULL,
    modified_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  -- GTT orders tracking
  CREATE TABLE gtt_orders (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    strategy_id         UUID REFERENCES strategies(id),
    flattrade_alert_id  VARCHAR(50),
    instrument_token    INTEGER NOT NULL,
    trading_symbol      VARCHAR(50) NOT NULL,
    exchange            VARCHAR(10) NOT NULL,
    trigger_type        VARCHAR(10) NOT NULL,  -- LTP_A_O, LTP_B_O
    trigger_price       DECIMAL(15,4) NOT NULL,
    order_side          VARCHAR(4) NOT NULL,
    order_type          VARCHAR(10) NOT NULL,
    order_price         DECIMAL(15,4),
    order_quantity      INTEGER NOT NULL,
    order_product       VARCHAR(10) NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',  -- ACTIVE, TRIGGERED, CANCELLED
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    triggered_at        TIMESTAMPTZ,
    cancelled_at        TIMESTAMPTZ
  );
  ```

---

## 11. API Endpoints

### 11.1 Order Operations

- **FR-OM-090**: `POST /api/orders/place`
  - Request body: `{ strategyId?, exchange, tradingSymbol, side, orderType, product, quantity, price?, triggerPrice?, stopLoss?, target?, trailingSL?, validity }`
  - Validates, checks margin, places via Flattrade
  - Response: `{ orderId, flattradeOrderId, status }`

- **FR-OM-091**: `PUT /api/orders/:orderId/modify`
  - Request body: `{ price?, triggerPrice?, quantity? }`
  - Modifies via Flattrade ModifyOrder
  - Response: `{ orderId, status, modifiedFields }`

- **FR-OM-092**: `DELETE /api/orders/:orderId`
  - Cancels via Flattrade CancelOrder (or ExitSNOOrder for BO/CO)
  - Response: `{ orderId, status: "CANCELLED" }`

- **FR-OM-093**: `POST /api/orders/cancel-all`
  - Request body: `{ strategyId? }` (optional; if omitted, cancels ALL)
  - Response: `{ cancelled: [...], failed: [...] }`

### 11.2 Order Queries

- **FR-OM-094**: `GET /api/orders`
  - Query params: `?strategyId=`, `?status=`, `?symbol=`, `?side=`, `?from=`, `?to=`, `?page=`, `?pageSize=`
  - Returns paginated order book
  - Response: `{ orders: [...], total, page, pageSize }`

- **FR-OM-095**: `GET /api/orders/:orderId`
  - Returns full order details including state history
  - Response: `{ order: {...}, stateHistory: [...], modifications: [...] }`

- **FR-OM-096**: `GET /api/orders/:orderId/history`
  - Returns SingleOrdHist from Flattrade for exchange-level order history
  - Response: `{ history: [...] }`

### 11.3 Margin Queries

- **FR-OM-097**: `POST /api/orders/margin-check`
  - Request body: order parameters (same as place order)
  - Returns margin requirement without placing the order
  - Response: `{ marginRequired, marginAvailable, sufficient: boolean }`

- **FR-OM-098**: `GET /api/margin/available`
  - Returns current available margin from Flattrade Limits
  - Response: `{ cash, marginUsed, marginAvailable, totalFunds }`

---

## 12. Non-Functional Requirements

- **FR-OM-100**: Order validation shall complete in < 5ms (local checks only, excluding margin API call).
- **FR-OM-101**: Field mapping (internal to Flattrade jData) shall be implemented as a pure function with 100% unit test coverage.
- **FR-OM-102**: The order book view shall support displaying up to 500 orders per day without performance degradation.
- **FR-OM-103**: Order status polling shall not exceed Flattrade API rate limits (tracked and throttled if needed).
- **FR-OM-104**: All monetary values shall be stored as DECIMAL(15,4) to avoid floating-point precision issues.
- **FR-OM-105**: The field mapping module shall have a comprehensive test suite verifying every order type combination (MKT/LMT/SL-LMT/SL-MKT * BUY/SELL * MIS/CNC/NRML/BO/CO).
