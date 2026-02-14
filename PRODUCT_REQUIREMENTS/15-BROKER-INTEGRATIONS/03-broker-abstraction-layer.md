# Broker Abstraction Layer

> Fortune Theorem - AI-Powered Algorithmic Trading Platform for Indian Markets (NSE Equity & F&O)

This document defines the Broker Abstraction Layer (BAL) that provides unified interfaces over Zerodha (market data) and Flattrade (order execution). The BAL ensures that all feature code interacts with normalized interfaces, never with broker-specific implementation details.

---

## Table of Contents

- [1. Purpose](#1-purpose)
- [2. Market Data Interface (Implemented by Zerodha Adapter)](#2-market-data-interface-implemented-by-zerodha-adapter)
  - [2.1 IMarketDataProvider](#21-imarketdataprovider)
  - [2.2 Normalized Types](#22-normalized-types)
- [3. Trading Interface (Implemented by Flattrade Adapter)](#3-trading-interface-implemented-by-flattrade-adapter)
  - [3.1 ITradingProvider](#31-itradingprovider)
  - [3.2 Normalized Order Types](#32-normalized-order-types)
- [4. Instrument Mapping Service](#4-instrument-mapping-service)
- [5. Connection Manager](#5-connection-manager)
- [6. Error Normalization](#6-error-normalization)
- [7. Event Normalization](#7-event-normalization)
- [8. Acceptance Criteria](#8-acceptance-criteria)

---

## 1. Purpose

The Broker Abstraction Layer is the boundary between the Fortune Theorem platform and the external broker APIs. Every module in the system -- the Trading Engine, Backtest Engine, Dashboard, Trade Monitor, P&L Analytics, OI Analysis, and all others -- communicates exclusively through the BAL. No feature code ever imports or calls broker-specific code directly.

### Goals

1. **Decouple all feature code from broker-specific implementation details.** The Trading Engine calls `tradingProvider.placeOrder(...)` without knowing whether orders route to Flattrade, Zerodha, or any future broker. The Market Data page calls `marketDataProvider.fetchHistoricalCandles(...)` without knowing the underlying HTTP endpoint format, authentication scheme, or response shape.

2. **Enable future broker additions without touching feature code.** Adding a new broker (e.g., Angel One for market data, Dhan for execution) requires only implementing the relevant interface (`IMarketDataProvider` or `ITradingProvider`) and registering the adapter with the connection manager. Zero changes to strategies, the trading engine, the UI, or any analytics module.

3. **Normalize data formats across brokers.** Zerodha returns instruments as CSV rows with `instrument_token` (numeric) and `tradingsymbol` (string). Flattrade uses `tsym` (a different string format) and `token` (a different numeric space). The BAL normalizes these into a single `Instrument` type, a single `Quote` type, a single `Order` type, and so on. All feature code works with these normalized types exclusively.

4. **Centralize error handling and connection management.** Broker API errors are diverse: Zerodha returns HTTP status codes with JSON error bodies; Flattrade returns `stat: "Not_Ok"` with `emsg` fields in POST responses. The BAL translates all of these into a unified `BrokerError` type with standardized error codes, retryability flags, and actionable messages. Connection lifecycle (authentication, health checks, reconnection, graceful degradation) is managed in one place.

---

## 2. Market Data Interface (Implemented by Zerodha Adapter)

The `IMarketDataProvider` interface defines all operations related to retrieving market data: authentication, instrument discovery, historical OHLCV candles, live quotes, and real-time WebSocket tick streaming. In the current architecture, this interface is implemented by the Zerodha Adapter.

### 2.1 IMarketDataProvider

```typescript
interface IMarketDataProvider {
  // ─── Authentication ───────────────────────────────────────────
  /**
   * Authenticate with the market data broker.
   * For Zerodha: performs login + TOTP 2FA, extracts enctoken.
   * Stores the resulting token internally for subsequent API calls.
   */
  login(credentials: BrokerCredentials): Promise<AuthResult>;

  /**
   * Returns true if a valid, non-expired authentication token exists.
   * Does NOT make a network call -- checks local token state only.
   */
  isAuthenticated(): boolean;

  /**
   * Returns the current connection status including auth state,
   * WebSocket state, and last successful API call timestamp.
   */
  getConnectionStatus(): ConnectionStatus;

  // ─── Instruments ──────────────────────────────────────────────
  /**
   * Download the full instrument master for a given exchange.
   * For Zerodha: fetches /api/instruments CSV (~100K rows for all exchanges).
   * Results are parsed into normalized Instrument objects.
   * Should be called once daily (after market open) and cached.
   */
  fetchInstruments(exchange: Exchange): Promise<Instrument[]>;

  /**
   * Search instruments by name, tradingsymbol, or partial match.
   * Operates on the locally cached instrument master.
   * Optionally filtered by exchange.
   */
  searchInstruments(query: string, exchange?: Exchange): Promise<Instrument[]>;

  // ─── Historical Data ──────────────────────────────────────────
  /**
   * Fetch historical OHLCV candle data for a specific instrument.
   * Respects broker rate limits (3 req/sec for Zerodha).
   * Large date ranges are automatically split into multiple requests.
   */
  fetchHistoricalCandles(params: HistoricalParams): Promise<Candle[]>;

  // ─── Live Quotes ──────────────────────────────────────────────
  /**
   * Fetch a full quote snapshot for one or more instruments.
   * Returns OHLCV, bid/ask depth, OI, and timestamp.
   * Uses REST API (not WebSocket). Suitable for on-demand lookups.
   */
  getQuote(instruments: InstrumentKey[]): Promise<Quote[]>;

  /**
   * Fetch only the Last Traded Price for one or more instruments.
   * Lighter-weight alternative to getQuote when only LTP is needed.
   */
  getLTP(instruments: InstrumentKey[]): Promise<LTPData[]>;

  // ─── WebSocket Streaming ──────────────────────────────────────
  /**
   * Establish a persistent WebSocket connection to the broker's
   * streaming server. For Zerodha: connects to wss://ws.zerodha.com
   * with enctoken authentication.
   * Resolves when the connection is established and authenticated.
   */
  connect(): Promise<void>;

  /**
   * Gracefully close the WebSocket connection.
   * Unsubscribes from all instruments before disconnecting.
   */
  disconnect(): void;

  /**
   * Subscribe to real-time tick data for the given instrument tokens.
   * Mode determines the data depth:
   *   - "ltp": Last Traded Price only (smallest payload)
   *   - "quote": LTP + OHLC + volume
   *   - "full": LTP + OHLC + volume + bid/ask depth (5 levels)
   * Can be called multiple times to add instruments or change modes.
   */
  subscribe(tokens: number[], mode: TickMode): void;

  /**
   * Unsubscribe from tick data for the given instrument tokens.
   * Tokens no longer receive any updates after this call.
   */
  unsubscribe(tokens: number[]): void;

  /**
   * Register a callback invoked on every tick batch received from
   * the WebSocket. Ticks are already parsed from binary format into
   * normalized Tick objects.
   */
  onTick(callback: (ticks: Tick[]) => void): void;

  /**
   * Register a callback invoked when a broker-level error occurs
   * on the WebSocket connection (e.g., auth failure, protocol error).
   */
  onError(callback: (error: BrokerError) => void): void;

  /**
   * Register a callback invoked when the WebSocket connection drops.
   * The adapter handles reconnection internally; this callback is
   * for UI notification purposes.
   */
  onDisconnect(callback: () => void): void;
}
```

### 2.2 Normalized Types

All types below are defined in a shared `types/broker.ts` module and used by every feature in the platform. No feature code ever works with raw broker response shapes.

#### Instrument

Represents a single tradable instrument from the exchange master file.

```typescript
interface Instrument {
  /** Numeric token used for API calls and WebSocket subscriptions.
   *  Originates from Zerodha's instrument_token. */
  token: number;

  /** The exchange trading symbol (e.g., "RELIANCE", "NIFTY23JUN24000CE"). */
  tradingsymbol: string;

  /** Human-readable instrument name (e.g., "Reliance Industries Limited"). */
  name: string;

  /** Exchange where the instrument is listed. */
  exchange: Exchange;

  /** Trading segment within the exchange. */
  segment: Segment;

  /** Type of instrument. */
  instrumentType: InstrumentType;

  /** Lot size for F&O instruments. 1 for equity cash. */
  lotSize: number;

  /** Minimum price movement (e.g., 0.05 for most equities). */
  tickSize: number;

  /** Expiry date for derivatives. Undefined for equity cash. */
  expiry?: Date;

  /** Strike price for options. Undefined for futures and equity. */
  strike?: number;
}
```

**Supporting Enums:**

```typescript
type Exchange = "NSE" | "NFO" | "BSE" | "BFO" | "MCX" | "CDS";

type Segment =
  | "NSE"       // NSE cash
  | "NFO-FUT"   // NSE F&O futures
  | "NFO-OPT"   // NSE F&O options
  | "BSE"       // BSE cash
  | "BFO-FUT"   // BSE F&O futures
  | "BFO-OPT"   // BSE F&O options
  | "MCX-FUT"   // MCX futures
  | "MCX-OPT"   // MCX options
  | "CDS-FUT"   // Currency futures
  | "CDS-OPT";  // Currency options

type InstrumentType =
  | "EQ"    // Equity
  | "FUT"   // Futures
  | "CE"    // Call option
  | "PE";   // Put option
```

#### InstrumentKey

A lightweight identifier used to reference an instrument in API calls. Supports two forms: symbol-based (human-readable) and token-based (numeric, for WebSocket).

```typescript
type InstrumentKey =
  | { exchange: Exchange; tradingsymbol: string }
  | { token: number };
```

#### Candle

A single OHLCV candle (bar) for a given time interval.

```typescript
interface Candle {
  /** Candle open timestamp (start of the interval). IST timezone. */
  timestamp: Date;

  /** Opening price of the interval. */
  open: number;

  /** Highest price during the interval. */
  high: number;

  /** Lowest price during the interval. */
  low: number;

  /** Closing price of the interval. */
  close: number;

  /** Total volume traded during the interval. */
  volume: number;

  /** Open interest at the end of the interval (F&O only). */
  oi?: number;
}
```

#### Quote

A full market snapshot for a single instrument at a point in time.

```typescript
interface Quote {
  /** Instrument token for cross-referencing. */
  token: number;

  /** Last Traded Price. */
  ltp: number;

  /** Day open price. */
  open: number;

  /** Day high price. */
  high: number;

  /** Day low price. */
  low: number;

  /** Previous day close price. */
  close: number;

  /** Total volume traded for the day. */
  volume: number;

  /** Open interest (F&O instruments only). */
  oi?: number;

  /** Top 5 bid levels (buy side of the order book). */
  bid: PriceLevel[];

  /** Top 5 ask levels (sell side of the order book). */
  ask: PriceLevel[];

  /** Timestamp when this quote was generated by the exchange. */
  timestamp: Date;
}

interface PriceLevel {
  /** Price at this level. */
  price: number;

  /** Number of shares/lots available at this price. */
  quantity: number;

  /** Number of orders at this price level. */
  orders: number;
}
```

#### Tick

A real-time update received via WebSocket. Fields present depend on the subscription mode.

```typescript
interface Tick {
  /** Instrument token identifying which instrument this tick belongs to. */
  token: number;

  /** Last Traded Price. Always present in all modes. */
  ltp: number;

  /** Day high price. Present in "quote" and "full" modes. */
  high?: number;

  /** Day low price. Present in "quote" and "full" modes. */
  low?: number;

  /** Day open price. Present in "quote" and "full" modes. */
  open?: number;

  /** Previous day close price. Present in "quote" and "full" modes. */
  close?: number;

  /** Total volume traded for the day. Present in "quote" and "full" modes. */
  volume?: number;

  /** Open interest. Present in "quote" and "full" modes for F&O instruments. */
  oi?: number;

  /** Exchange timestamp of this tick. Present in "quote" and "full" modes. */
  timestamp?: Date;
}
```

#### LTPData

Minimal price data returned by the getLTP method.

```typescript
interface LTPData {
  /** Instrument token. */
  token: number;

  /** Last Traded Price. */
  ltp: number;
}
```

#### TickMode

Determines the depth of data received via WebSocket subscriptions.

```typescript
type TickMode = "ltp" | "quote" | "full";
```

- **`"ltp"`**: Only the Last Traded Price. Smallest packet size (~8 bytes per tick). Use when only price is needed (e.g., watchlist LTP display).
- **`"quote"`**: LTP + OHLC + volume + OI. Medium packet size. Use for most strategy evaluation and dashboard displays.
- **`"full"`**: Everything in "quote" plus 5-level bid/ask market depth. Largest packet size. Use for the Trading Terminal and OI Analysis depth views.

#### HistoricalParams

Parameters for fetching historical candle data.

```typescript
interface HistoricalParams {
  /** Instrument token to fetch data for. */
  token: number;

  /** Candle interval / timeframe. */
  interval: CandleInterval;

  /** Start date (inclusive). */
  from: Date;

  /** End date (inclusive). */
  to: Date;

  /** Whether to include Open Interest data in the response.
   *  Only applicable for F&O instruments. Defaults to false. */
  includeOI?: boolean;
}
```

#### CandleInterval

Supported candle timeframes for historical data requests.

```typescript
type CandleInterval =
  | "1minute"
  | "3minute"
  | "5minute"
  | "10minute"
  | "15minute"
  | "30minute"
  | "60minute"
  | "day";
```

#### Authentication & Connection Types

```typescript
interface BrokerCredentials {
  /** Broker user ID. */
  userId: string;

  /** Broker password (encrypted in storage, decrypted at runtime). */
  password: string;

  /** TOTP secret for 2FA (Zerodha only). */
  totpSecret?: string;

  /** API key (Flattrade only). */
  apiKey?: string;

  /** API secret (Flattrade only). */
  apiSecret?: string;
}

interface AuthResult {
  /** Whether authentication succeeded. */
  success: boolean;

  /** Session token (enctoken for Zerodha, jKey for Flattrade).
   *  Undefined on failure. */
  token?: string;

  /** Token expiry time. */
  expiresAt?: Date;

  /** Error message on failure. */
  error?: string;
}

interface ConnectionStatus {
  /** Whether a valid auth token exists. */
  authenticated: boolean;

  /** WebSocket connection state (for market data provider). */
  websocketConnected: boolean;

  /** Timestamp of the last successful API call. */
  lastApiCallAt?: Date;

  /** Timestamp of the last WebSocket tick received. */
  lastTickAt?: Date;

  /** Human-readable status summary. */
  status: "connected" | "authenticated" | "disconnected" | "error";

  /** Error details if status is "error". */
  error?: string;
}
```

---

## 3. Trading Interface (Implemented by Flattrade Adapter)

The `ITradingProvider` interface defines all operations related to order execution, position management, account queries, and conditional order management. In the current architecture, this interface is implemented by the Flattrade Adapter.

### 3.1 ITradingProvider

```typescript
interface ITradingProvider {
  // ─── Authentication ───────────────────────────────────────────
  /**
   * Generate the OAuth authorization URL for the user to log in.
   * For Flattrade: constructs the PiConnect URL with API key and redirect URI.
   * The user must open this URL in their browser to complete authentication.
   */
  getAuthorizationURL(): string;

  /**
   * Exchange the OAuth request code (received via redirect callback)
   * for a session token (jKey).
   * For Flattrade: POST to the token exchange endpoint with
   * requestCode + apiKey + SHA-256(apiKey + requestCode + apiSecret).
   */
  exchangeToken(requestCode: string): Promise<AuthResult>;

  /**
   * Returns true if a valid, non-expired session token (jKey) exists.
   * Does NOT make a network call -- checks local token state only.
   */
  isAuthenticated(): boolean;

  /**
   * Returns the current connection status for the trading provider.
   */
  getConnectionStatus(): ConnectionStatus;

  // ─── Orders ───────────────────────────────────────────────────
  /**
   * Place a new order on the exchange.
   * Validates the order parameters before submission.
   * Returns the broker-assigned order ID on success.
   */
  placeOrder(order: OrderRequest): Promise<OrderResponse>;

  /**
   * Modify an existing pending order.
   * Only price, trigger price, quantity, and order type can be changed.
   * Cannot modify filled or cancelled orders.
   */
  modifyOrder(orderId: string, changes: OrderModification): Promise<OrderResponse>;

  /**
   * Cancel a pending order by its broker-assigned order ID.
   * Returns confirmation of cancellation.
   */
  cancelOrder(orderId: string): Promise<OrderResponse>;

  // ─── Order Queries ────────────────────────────────────────────
  /**
   * Retrieve all orders placed during the current trading day.
   * Includes orders in all states: pending, open, completed,
   * cancelled, and rejected.
   */
  getOrderBook(): Promise<Order[]>;

  /**
   * Retrieve the full status history for a specific order.
   * Shows each state transition with timestamps.
   */
  getOrderHistory(orderId: string): Promise<OrderUpdate[]>;

  /**
   * Retrieve all executed trades for the current trading day.
   * Each trade represents a fill (partial or complete) of an order.
   */
  getTradeBook(): Promise<Trade[]>;

  // ─── Positions & Holdings ─────────────────────────────────────
  /**
   * Retrieve all open positions (intraday and carry-forward).
   * Includes real-time P&L calculations based on current market prices.
   */
  getPositions(): Promise<Position[]>;

  /**
   * Retrieve all delivery (CNC) holdings in the demat account.
   * Includes current market value and unrealized P&L.
   */
  getHoldings(): Promise<Holding[]>;

  // ─── Margins ──────────────────────────────────────────────────
  /**
   * Retrieve account margin/fund limits.
   * Shows available cash, used margin, collateral, and exposure limits.
   */
  getLimits(): Promise<AccountLimits>;

  /**
   * Calculate the margin required to place a specific order
   * without actually placing it. Used for pre-trade validation.
   */
  getOrderMargin(order: OrderRequest): Promise<MarginResult>;

  /**
   * Calculate the combined margin required for a basket of orders,
   * accounting for hedging benefits (e.g., spread margin reduction).
   */
  getBasketMargin(orders: OrderRequest[]): Promise<MarginResult>;

  // ─── Cover & Bracket Orders ───────────────────────────────────
  /**
   * Exit an active Cover Order by its order ID.
   * Closes the position and cancels the pending stop-loss leg.
   */
  exitCoverOrder(orderId: string): Promise<OrderResponse>;

  /**
   * Exit an active Bracket Order by its order ID.
   * Closes the position and cancels both the stop-loss and
   * take-profit legs.
   */
  exitBracketOrder(orderId: string): Promise<OrderResponse>;

  // ─── GTT (Good Till Triggered) ────────────────────────────────
  /**
   * Place a GTT order that triggers when a specified price condition
   * is met. GTT orders persist across trading sessions until triggered,
   * cancelled, or expired.
   */
  placeGTTOrder(order: GTTOrderRequest): Promise<GTTOrderResponse>;

  /**
   * Modify the parameters of an existing GTT order.
   */
  modifyGTTOrder(alertId: string, order: GTTOrderRequest): Promise<GTTOrderResponse>;

  /**
   * Cancel a pending GTT order by its alert ID.
   */
  cancelGTTOrder(alertId: string): Promise<void>;

  // ─── OCO (One Cancels Other) ──────────────────────────────────
  /**
   * Place an OCO order consisting of two legs (typically a stop-loss
   * and a take-profit). When one leg triggers, the other is
   * automatically cancelled.
   */
  placeOCOOrder(order: OCOOrderRequest): Promise<OCOOrderResponse>;

  /**
   * Modify an existing OCO order.
   */
  modifyOCOOrder(alertId: string, order: OCOOrderRequest): Promise<OCOOrderResponse>;

  /**
   * Cancel both legs of an OCO order.
   */
  cancelOCOOrder(alertId: string): Promise<void>;

  /**
   * Retrieve all pending GTT orders (both standalone GTT and
   * GTT legs within OCO orders).
   */
  getPendingGTTOrders(): Promise<GTTOrder[]>;

  // ─── User & Funds ─────────────────────────────────────────────
  /**
   * Retrieve the authenticated user's profile and account details.
   */
  getUserDetails(): Promise<UserDetails>;

  /**
   * Retrieve the maximum amount available for payout/withdrawal.
   */
  getMaxPayoutAmount(): Promise<number>;

  // ─── Search ───────────────────────────────────────────────────
  /**
   * Search for scrips (instruments) on the trading broker's side.
   * Used for verifying symbol availability before order placement.
   */
  searchScrip(query: string, exchange: Exchange): Promise<ScripSearchResult[]>;
}
```

### 3.2 Normalized Order Types

#### OrderRequest

The input type for placing a new order through the abstraction layer.

```typescript
interface OrderRequest {
  /** Exchange where the order should be placed. */
  exchange: Exchange;

  /** Trading symbol of the instrument. */
  tradingsymbol: string;

  /** Order side: buy or sell. */
  side: "BUY" | "SELL";

  /** Number of shares/lots to trade. */
  quantity: number;

  /** Order type determining price execution behavior. */
  orderType: "MARKET" | "LIMIT" | "SL-LIMIT" | "SL-MARKET";

  /** Product type determining position handling. */
  product: "CNC" | "MIS" | "BO" | "CO";

  /** Limit price. Required for LIMIT and SL-LIMIT orders. */
  price?: number;

  /** Trigger price. Required for SL-LIMIT and SL-MARKET orders.
   *  Also used for CO orders. */
  triggerPrice?: number;

  /** Stop-loss points/price for Bracket Orders (BO). */
  stopLoss?: number;

  /** Target profit points/price for Bracket Orders (BO). */
  target?: number;

  /** Trailing stop-loss points for Bracket Orders (BO). */
  trailingStopLoss?: number;

  /** Order validity period. */
  validity: "DAY" | "IOC";

  /** Disclosed quantity for iceberg-style orders.
   *  Must be less than total quantity. */
  disclosedQty?: number;
}
```

**Product Type Reference:**

| Product | Name | Behavior |
|---------|------|----------|
| `CNC` | Cash and Carry | Delivery-based. Position carries forward indefinitely. No auto-square-off. |
| `MIS` | Margin Intraday Square-off | Intraday only. Auto-squared-off before market close (~3:15 PM). Higher leverage. |
| `BO` | Bracket Order | Intraday with automatic stop-loss and take-profit legs. Three-order set. |
| `CO` | Cover Order | Intraday with a mandatory stop-loss leg. Two-order set. |

#### OrderModification

Fields that can be changed on an existing pending order.

```typescript
interface OrderModification {
  /** New quantity (must be >= filled quantity). */
  quantity?: number;

  /** New limit price. */
  price?: number;

  /** New trigger price. */
  triggerPrice?: number;

  /** Change order type (e.g., from LIMIT to MARKET). */
  orderType?: "MARKET" | "LIMIT" | "SL-LIMIT" | "SL-MARKET";

  /** Change validity. */
  validity?: "DAY" | "IOC";
}
```

#### Order

A normalized order as returned by the order book.

```typescript
interface Order {
  /** Broker-assigned unique order identifier. */
  orderId: string;

  /** Exchange where the order was placed. */
  exchange: Exchange;

  /** Trading symbol of the instrument. */
  tradingsymbol: string;

  /** Order side. */
  side: "BUY" | "SELL";

  /** Total order quantity. */
  quantity: number;

  /** Quantity that has been filled so far. */
  filledQty: number;

  /** Limit price (for LIMIT and SL-LIMIT orders). */
  price: number;

  /** Trigger price (for SL-LIMIT and SL-MARKET orders). */
  triggerPrice: number;

  /** Order type. */
  orderType: "MARKET" | "LIMIT" | "SL-LIMIT" | "SL-MARKET";

  /** Product type. */
  product: "CNC" | "MIS" | "BO" | "CO";

  /** Current status of the order. */
  status: OrderStatus;

  /** Timestamp when the order was placed. */
  placedAt: Date;

  /** Timestamp of the most recent status update. */
  updatedAt: Date;

  /** Weighted average price of all fills for this order.
   *  Undefined if no fills yet. */
  averagePrice?: number;

  /** Reason for rejection (if status is REJECTED). */
  rejectionReason?: string;
}
```

#### OrderStatus

All possible states an order can be in.

```typescript
type OrderStatus =
  | "PENDING"           // Order received by broker, not yet sent to exchange
  | "OPEN"              // Order is live on the exchange, awaiting fill
  | "COMPLETE"          // Order fully filled
  | "CANCELLED"         // Order cancelled by user or system
  | "REJECTED"          // Order rejected by broker or exchange
  | "TRIGGER_PENDING";  // SL/SL-M order waiting for trigger price to be hit
```

#### OrderResponse

Response from order placement, modification, or cancellation.

```typescript
interface OrderResponse {
  /** Whether the operation succeeded. */
  success: boolean;

  /** Broker-assigned order ID. Present on successful placement. */
  orderId?: string;

  /** Error details on failure. */
  error?: string;
}
```

#### OrderUpdate

A single state transition in an order's lifecycle.

```typescript
interface OrderUpdate {
  /** Order ID this update belongs to. */
  orderId: string;

  /** New status after this transition. */
  status: OrderStatus;

  /** Timestamp of this state change. */
  timestamp: Date;

  /** Quantity filled in this specific update (for partial fills). */
  filledQty?: number;

  /** Fill price for this specific update. */
  fillPrice?: number;

  /** Rejection reason (if transitioning to REJECTED). */
  rejectionReason?: string;
}
```

#### Trade

A single executed fill. One order can produce multiple trades (partial fills).

```typescript
interface Trade {
  /** Unique trade identifier assigned by the exchange. */
  tradeId: string;

  /** Order ID that this trade belongs to. */
  orderId: string;

  /** Exchange where the trade executed. */
  exchange: Exchange;

  /** Trading symbol of the instrument. */
  tradingsymbol: string;

  /** Side of the trade. */
  side: "BUY" | "SELL";

  /** Number of shares/lots filled in this trade. */
  quantity: number;

  /** Execution price of this trade. */
  price: number;

  /** Timestamp of trade execution. */
  timestamp: Date;
}
```

#### Position

An open position in the trading account.

```typescript
interface Position {
  /** Exchange of the instrument. */
  exchange: Exchange;

  /** Trading symbol. */
  tradingsymbol: string;

  /** Product type (CNC, MIS, BO, CO). */
  product: "CNC" | "MIS" | "BO" | "CO";

  /** Net position side: "BUY" for long, "SELL" for short. */
  side: "BUY" | "SELL";

  /** Net open quantity. Positive for long, negative for short. */
  quantity: number;

  /** Average entry price of the open position. */
  averagePrice: number;

  /** Last Traded Price of the instrument. */
  ltp: number;

  /** Unrealized P&L based on LTP vs average price. */
  pnl: number;

  /** Quantity bought during the current day. */
  dayBuyQty: number;

  /** Average buy price for the current day. */
  dayBuyAvg: number;

  /** Quantity sold during the current day. */
  daySellQty: number;

  /** Average sell price for the current day. */
  daySellAvg: number;
}
```

#### Holding

A delivery (CNC) holding in the demat account.

```typescript
interface Holding {
  /** Exchange of the instrument. */
  exchange: Exchange;

  /** Trading symbol. */
  tradingsymbol: string;

  /** Number of shares held. */
  quantity: number;

  /** Average acquisition price. */
  averagePrice: number;

  /** Last Traded Price. */
  ltp: number;

  /** Unrealized P&L. */
  pnl: number;

  /** ISIN (International Securities Identification Number). */
  isin: string;
}
```

#### Account & Margin Types

```typescript
interface AccountLimits {
  /** Total available cash for trading. */
  availableCash: number;

  /** Cash currently blocked as margin for open positions. */
  usedMargin: number;

  /** Collateral margin (pledged holdings). */
  collateral: number;

  /** Intraday margin available (including leverage). */
  intradayMargin: number;

  /** Total exposure limit. */
  exposureLimit: number;
}

interface MarginResult {
  /** Total margin required for the order(s). */
  required: number;

  /** Margin currently available. */
  available: number;

  /** Whether sufficient margin exists to place the order(s). */
  sufficient: boolean;
}
```

#### GTT & OCO Types

```typescript
interface GTTOrderRequest {
  /** Exchange of the instrument. */
  exchange: Exchange;

  /** Trading symbol. */
  tradingsymbol: string;

  /** Condition: trigger when price crosses this value. */
  triggerPrice: number;

  /** Condition direction: trigger on price moving above or below. */
  triggerCondition: "above" | "below";

  /** Order to place when the condition is met. */
  order: {
    side: "BUY" | "SELL";
    quantity: number;
    orderType: "LIMIT" | "MARKET";
    price?: number;
    product: "CNC" | "MIS";
  };
}

interface GTTOrderResponse {
  /** Whether the GTT order was accepted. */
  success: boolean;

  /** Alert ID assigned by the broker. Used for modification/cancellation. */
  alertId?: string;

  /** Error details on failure. */
  error?: string;
}

interface GTTOrder {
  /** Alert ID for this GTT order. */
  alertId: string;

  /** Exchange of the instrument. */
  exchange: Exchange;

  /** Trading symbol. */
  tradingsymbol: string;

  /** Trigger price condition. */
  triggerPrice: number;

  /** Trigger direction. */
  triggerCondition: "above" | "below";

  /** Order details that will be placed when triggered. */
  order: {
    side: "BUY" | "SELL";
    quantity: number;
    orderType: "LIMIT" | "MARKET";
    price?: number;
    product: "CNC" | "MIS";
  };

  /** Current status of the GTT order. */
  status: "active" | "triggered" | "cancelled" | "expired";

  /** Timestamp when the GTT was created. */
  createdAt: Date;
}

interface OCOOrderRequest {
  /** Exchange of the instrument. */
  exchange: Exchange;

  /** Trading symbol. */
  tradingsymbol: string;

  /** First leg (typically stop-loss). */
  leg1: {
    triggerPrice: number;
    triggerCondition: "above" | "below";
    side: "BUY" | "SELL";
    quantity: number;
    orderType: "LIMIT" | "MARKET";
    price?: number;
    product: "CNC" | "MIS";
  };

  /** Second leg (typically take-profit). */
  leg2: {
    triggerPrice: number;
    triggerCondition: "above" | "below";
    side: "BUY" | "SELL";
    quantity: number;
    orderType: "LIMIT" | "MARKET";
    price?: number;
    product: "CNC" | "MIS";
  };
}

interface OCOOrderResponse {
  /** Whether the OCO order was accepted. */
  success: boolean;

  /** Alert ID for the OCO order. */
  alertId?: string;

  /** Error details on failure. */
  error?: string;
}
```

#### User & Search Types

```typescript
interface UserDetails {
  /** Broker user ID. */
  userId: string;

  /** User's full name. */
  name: string;

  /** Registered email address. */
  email: string;

  /** List of exchanges the user is registered to trade on. */
  exchanges: Exchange[];

  /** Broker name. */
  broker: "zerodha" | "flattrade";
}

interface ScripSearchResult {
  /** Exchange where the scrip is listed. */
  exchange: Exchange;

  /** Trading symbol as recognized by the broker. */
  tradingsymbol: string;

  /** Instrument token (numeric). */
  token: number;

  /** Lot size. */
  lotSize: number;

  /** Tick size (minimum price increment). */
  tickSize: number;
}
```

---

## 4. Instrument Mapping Service

Zerodha and Flattrade use fundamentally different instrument identification schemes. The Instrument Mapping Service bridges this gap, enabling the platform to look up market data from Zerodha for the same instrument that it will execute orders on via Flattrade.

### Cross-Broker Symbol Resolution

**FR-ABS-001**: Maintain a bidirectional mapping between Zerodha `instrument_token` (numeric) and Flattrade `tsym` (string) for every active tradable instrument on NSE and NFO.

- The mapping table is stored in the database (`instrument_mapping` table) and loaded into an in-memory lookup at startup.
- The mapping must cover: NSE equity (e.g., Zerodha token `738561` maps to Flattrade `RELIANCE-EQ`), NFO futures (e.g., Zerodha token `12345678` maps to Flattrade `NIFTY23JUN24FUT`), and NFO options (e.g., Zerodha token `87654321` maps to Flattrade `NIFTY23JUN24000CE`).

**FR-ABS-002**: Zerodha uses `instrument_token` (a unique numeric identifier, e.g., `256265` for NIFTY 50 index) for all API calls -- historical data, quotes, and WebSocket subscriptions. Flattrade uses `tsym` (a string like `"INFY-EQ"` for Infosys equity or `"NIFTY23JUN24000CE"` for a NIFTY call option) in all order and query APIs. The mapping service must translate between these two identifier schemes transparently.

**FR-ABS-003**: Build the mapping during the daily instrument master download process.

- **Step 1**: Fetch the Zerodha instrument master (`/api/instruments`) -- a CSV file containing all instruments with `instrument_token`, `exchange_token`, `tradingsymbol`, `name`, `expiry`, `strike`, `lot_size`, and `instrument_type`.
- **Step 2**: Fetch the Flattrade instrument list via `searchScrip()` for each exchange, or download the Flattrade master file if available.
- **Step 3**: Match instruments across both sources using a composite key: `exchange` + `name/underlying` + `expiry` (if applicable) + `strike` (if applicable) + `instrument_type` (CE/PE/FUT/EQ).
- **Step 4**: Store the resulting mappings in the `instrument_mapping` table with columns: `zerodha_token`, `zerodha_tradingsymbol`, `flattrade_tsym`, `exchange`, `instrument_type`, `expiry`, `strike`, `mapped_at`.
- **Step 5**: Log any instruments that could not be matched for manual review.

**FR-ABS-004**: Provide fast lookup methods accessible throughout the platform.

```typescript
interface InstrumentMappingService {
  /**
   * Given a Zerodha instrument token, return the corresponding
   * Flattrade trading symbol (tsym).
   * Returns undefined if no mapping exists.
   */
  getFlattradeTsym(zerodhaToken: number): string | undefined;

  /**
   * Given a Flattrade trading symbol and exchange, return the
   * corresponding Zerodha instrument token.
   * Returns undefined if no mapping exists.
   */
  getZerodhaToken(flattradeTsym: string, exchange: string): number | undefined;

  /**
   * Rebuild the entire mapping from fresh instrument masters.
   * Called daily before market open (typically at 09:00 IST).
   */
  rebuildMapping(): Promise<MappingResult>;

  /**
   * Get the full normalized Instrument record by either identifier.
   */
  getInstrument(key: InstrumentKey): Instrument | undefined;

  /**
   * Return all instruments that failed to map during the last rebuild.
   * Used for diagnostics and alerting.
   */
  getUnmappedInstruments(): UnmappedInstrument[];
}

interface MappingResult {
  /** Total instruments processed from Zerodha master. */
  zerodhaTotal: number;

  /** Total instruments processed from Flattrade master. */
  flattradeTotal: number;

  /** Number of instruments successfully mapped. */
  mapped: number;

  /** Number of instruments that could not be mapped. */
  unmapped: number;

  /** Duration of the mapping process in milliseconds. */
  durationMs: number;
}

interface UnmappedInstrument {
  /** Source broker where this instrument exists. */
  source: "zerodha" | "flattrade";

  /** Exchange of the unmapped instrument. */
  exchange: Exchange;

  /** Trading symbol (in the source broker's format). */
  tradingsymbol: string;

  /** Reason the mapping failed. */
  reason: string;
}
```

**FR-ABS-005**: Handle cases where symbols do not match exactly between brokers.

- **Naming differences**: Zerodha may use `"NIFTY 50"` while Flattrade uses `"NIFTY"`. The mapping service must maintain an alias table for known naming discrepancies.
- **Format differences**: Zerodha option symbols like `"NIFTY2462024000CE"` encode the expiry date differently than Flattrade's `"NIFTY23JUN24000CE"`. The mapper must parse and normalize expiry representations before matching.
- **Missing instruments**: Some instruments may exist on one broker but not the other (e.g., illiquid stock options). These are logged and excluded from the active mapping.
- **Token reuse**: Zerodha instrument tokens change when contracts expire and new ones are listed. The mapping must be fully rebuilt daily to account for this.

---

## 5. Connection Manager

The `BrokerConnectionManager` is the single point of truth for the health and readiness of all broker connections. Every feature that depends on broker connectivity checks the connection manager rather than testing connections independently.

### BrokerConnectionManager

**FR-ABS-010**: Define a unified "system ready" status that requires all of the following conditions to be true simultaneously:

| Condition | How Verified |
|-----------|-------------|
| Zerodha authenticated | Valid enctoken exists and has not expired |
| Flattrade authenticated | Valid jKey exists and has not expired |
| Zerodha WebSocket connected | WebSocket state is OPEN and ticks are flowing |
| Database connected | PostgreSQL connection pool has at least one active connection |

The connection manager exposes a single `isSystemReady(): boolean` method and a `getSystemStatus(): SystemStatus` method that returns the state of each component. The UI renders a status indicator (green/yellow/red) based on this.

```typescript
interface SystemStatus {
  /** Overall system readiness. */
  ready: boolean;

  /** Individual component statuses. */
  components: {
    zerodhaAuth: ComponentStatus;
    zerodhaWebSocket: ComponentStatus;
    flattradeAuth: ComponentStatus;
    database: ComponentStatus;
  };

  /** Timestamp of this status check. */
  checkedAt: Date;
}

interface ComponentStatus {
  /** Whether this component is healthy. */
  healthy: boolean;

  /** Human-readable status description. */
  message: string;

  /** Last time this component was confirmed healthy. */
  lastHealthyAt?: Date;
}
```

**FR-ABS-011**: Perform periodic health checks to verify both broker tokens remain valid.

- **Interval**: Every 5 minutes during market hours (9:00 AM to 3:30 PM IST). Every 30 minutes outside market hours.
- **Zerodha health check**: Make a lightweight API call (e.g., `getLTP` for NIFTY 50 index). If it returns successfully, the enctoken is valid. If it returns 403 or a connection error, mark Zerodha as unhealthy.
- **Flattrade health check**: Call `getLimits()`. If it returns successfully, the jKey is valid. If `stat: "Not_Ok"` with a session-related error, mark Flattrade as unhealthy.
- **On failure**: Attempt one automatic retry after 10 seconds. If the retry also fails, mark the component as unhealthy and emit a `ConnectionEvent` to the event bus.

**FR-ABS-012**: Emit connection status changes to the frontend via WebSocket in real time.

- Any transition in component health (healthy to unhealthy, or unhealthy to healthy) triggers a `ConnectionEvent` sent to all connected frontend clients.
- The frontend displays persistent banners for unhealthy components (e.g., "Zerodha session expired. Please re-authenticate." with a red banner at the top of the page).
- Status events include the affected component, the old state, the new state, and an actionable message.

**FR-ABS-013**: Perform a pre-market connection check at 9:00 AM IST every trading day.

- **Purpose**: Verify all connections are live and tokens are valid before automated strategies begin execution at market open (9:15 AM).
- **Sequence**:
  1. Check Zerodha enctoken validity (API call).
  2. If invalid, attempt automated re-login (using stored credentials + TOTP).
  3. Check Flattrade jKey validity (API call).
  4. If invalid, alert the user -- Flattrade requires manual OAuth login.
  5. Verify Zerodha WebSocket is connected and receiving ticks.
  6. If not connected, attempt reconnection.
  7. Verify database connectivity.
  8. Report final status to frontend.
- **Blocking behavior**: If Zerodha or Flattrade authentication fails, the Trading Engine must NOT auto-start strategies. The user must resolve the authentication issue first.

**FR-ABS-014**: Support graceful degradation when partial connectivity is lost.

| Scenario | Impact | Allowed Operations | Blocked Operations |
|----------|--------|-------------------|-------------------|
| Zerodha WS disconnects, Flattrade up | No new live data | Manage existing positions, place/modify/cancel orders, view order book, view holdings | Start new strategies, new WebSocket subscriptions |
| Flattrade down, Zerodha up | No order execution | View live market data, historical data, backtesting, paper trading | Place/modify/cancel live orders, start live trading |
| Both brokers down | No broker operations | View cached data, backtesting on stored historical data, strategy editing | All live operations |
| Database down | No persistence | None (system should not operate without database) | All operations |

---

## 6. Error Normalization

All broker API errors, regardless of their original format, are normalized into the `BrokerError` type before being surfaced to feature code or the UI.

### BrokerError

```typescript
interface BrokerError {
  /** Standardized error code for programmatic handling. */
  code: BrokerErrorCode;

  /** Human-readable error message suitable for UI display. */
  message: string;

  /** Which broker produced this error. */
  broker: "zerodha" | "flattrade";

  /** The original error object from the broker SDK or HTTP response.
   *  Preserved for debugging; never shown to the user. */
  originalError?: any;

  /** Whether this error can be resolved by retrying the same request.
   *  Used by the retry logic in the connection manager. */
  retryable: boolean;
}

enum BrokerErrorCode {
  /** Auth token has expired. User must re-authenticate. */
  AUTH_EXPIRED = "AUTH_EXPIRED",

  /** Authentication attempt failed (wrong credentials, TOTP, etc.). */
  AUTH_FAILED = "AUTH_FAILED",

  /** Broker API rate limit exceeded. Wait and retry. */
  RATE_LIMITED = "RATE_LIMITED",

  /** Insufficient margin/funds to place the order. */
  INSUFFICIENT_FUNDS = "INSUFFICIENT_FUNDS",

  /** The specified trading symbol or token does not exist. */
  INVALID_SYMBOL = "INVALID_SYMBOL",

  /** Order was rejected by the broker or exchange
   *  (e.g., circuit limit, freeze quantity, market closed). */
  ORDER_REJECTED = "ORDER_REJECTED",

  /** Network-level error (timeout, DNS failure, connection refused). */
  NETWORK_ERROR = "NETWORK_ERROR",

  /** Broker server returned a 5xx error or unexpected response. */
  SERVER_ERROR = "SERVER_ERROR",

  /** Attempted an operation while the market is closed. */
  MARKET_CLOSED = "MARKET_CLOSED",

  /** Order parameters are invalid (e.g., negative quantity,
   *  missing required field). */
  INVALID_ORDER = "INVALID_ORDER",
}
```

### Error Mapping Rules

**FR-ABS-020**: Map Zerodha HTTP errors to `BrokerError` using the following rules.

| Zerodha HTTP Status | Zerodha Error | BrokerErrorCode | Retryable | Message Template |
|---------------------|---------------|-----------------|-----------|-----------------|
| 403 | Token invalid/expired | `AUTH_EXPIRED` | No | "Zerodha session expired. Please re-authenticate." |
| 429 | Too many requests | `RATE_LIMITED` | Yes | "Zerodha API rate limit exceeded. Retrying in {delay}s." |
| 400 | Invalid instrument | `INVALID_SYMBOL` | No | "Invalid instrument: {symbol}." |
| 400 | Order rejected | `ORDER_REJECTED` | No | "Order rejected: {reason}." |
| 500, 502, 503 | Server error | `SERVER_ERROR` | Yes | "Zerodha server error. Retrying..." |
| Network timeout | -- | `NETWORK_ERROR` | Yes | "Unable to reach Zerodha servers. Check your internet connection." |
| Connection refused | -- | `NETWORK_ERROR` | Yes | "Connection to Zerodha refused. Retrying..." |

**FR-ABS-021**: Map Flattrade `stat: "Not_Ok"` responses to `BrokerError` based on `emsg` content.

| Flattrade `emsg` Pattern | BrokerErrorCode | Retryable | Message Template |
|--------------------------|-----------------|-----------|-----------------|
| Contains "session" or "invalid token" | `AUTH_EXPIRED` | No | "Flattrade session expired. Please re-authenticate." |
| Contains "insufficient" or "margin" | `INSUFFICIENT_FUNDS` | No | "Insufficient margin. Required: {amount}. Available: {available}." |
| Contains "invalid" + "scrip" or "symbol" | `INVALID_SYMBOL` | No | "Symbol not found on Flattrade: {symbol}." |
| Contains "rejected" | `ORDER_REJECTED` | No | "Order rejected by Flattrade: {reason}." |
| Contains "market" + "closed" | `MARKET_CLOSED` | No | "Cannot place order: market is closed." |
| Contains "limit" or "freeze" | `ORDER_REJECTED` | No | "Order exceeds exchange limits: {reason}." |
| Any other `Not_Ok` | `SERVER_ERROR` | Yes | "Flattrade error: {emsg}." |
| Network timeout | `NETWORK_ERROR` | Yes | "Unable to reach Flattrade servers." |

**FR-ABS-022**: All broker errors surfaced to the UI as typed, actionable notifications.

- **Error severity levels**: Errors are categorized by severity to determine UI treatment.

| Severity | Error Codes | UI Treatment |
|----------|-------------|-------------|
| Critical | `AUTH_EXPIRED`, `AUTH_FAILED` | Persistent red banner at top of page. Blocks new trading operations. Includes "Re-authenticate" button. |
| High | `INSUFFICIENT_FUNDS`, `ORDER_REJECTED` | Red toast notification (auto-dismiss after 10s). Logged in trade monitor. |
| Medium | `RATE_LIMITED`, `NETWORK_ERROR`, `SERVER_ERROR` | Yellow toast notification. Retried automatically. Shows retry countdown. |
| Low | `INVALID_SYMBOL`, `INVALID_ORDER`, `MARKET_CLOSED` | Orange toast notification (auto-dismiss after 5s). |

- Every error notification includes: the broker name, a human-readable message, and a suggested action (e.g., "Re-authenticate", "Check order parameters", "Wait and retry").

---

## 7. Event Normalization

All broker-originating events are normalized into standardized event types and published to a single internal event bus. No feature code subscribes directly to broker adapter callbacks -- all subscriptions go through the event bus.

**FR-ABS-030**: All tick data from the Zerodha WebSocket is emitted as standardized `TickEvent` objects.

```typescript
interface TickEvent {
  type: "tick";

  /** Array of normalized Tick objects from the latest WebSocket frame. */
  ticks: Tick[];

  /** Timestamp when the ticks were parsed and emitted to the bus. */
  emittedAt: Date;
}
```

- The Zerodha adapter parses binary WebSocket frames into `Tick[]` objects and immediately publishes a `TickEvent` to the event bus.
- Parsing and emission must complete within 10ms of receiving the binary frame.
- The event bus fans out the `TickEvent` to all registered subscribers: the frontend WebSocket relay, the trading engine, the paper trading engine, the tick database writer (if enabled), and any other listener.

**FR-ABS-031**: Order status changes from Flattrade are emitted as standardized `OrderEvent` objects.

```typescript
interface OrderEvent {
  type: "order:update";

  /** The normalized Order object with the latest state. */
  order: Order;

  /** The previous status (for transition detection). */
  previousStatus?: OrderStatus;

  /** Timestamp when the event was detected. */
  detectedAt: Date;
}
```

- Since Flattrade does not provide WebSocket order updates, the Flattrade adapter polls the order book at a configurable interval (default: every 2 seconds during market hours).
- On each poll, the adapter compares the current order book with the previous snapshot. Any orders with changed statuses generate `OrderEvent` objects.
- The event bus delivers `OrderEvent` to: the frontend WebSocket relay, the trading engine (for strategy state management), the P&L calculator, and the trade logger.

**FR-ABS-032**: Connection status changes are emitted as standardized `ConnectionEvent` objects.

```typescript
interface ConnectionEvent {
  type: "connection:status";

  /** Which component changed state. */
  component: "zerodha_auth" | "zerodha_ws" | "flattrade_auth" | "database";

  /** New status of the component. */
  status: "connected" | "disconnected" | "error" | "reconnecting";

  /** Human-readable description of the change. */
  message: string;

  /** Timestamp of the status change. */
  changedAt: Date;
}
```

- Every connection state transition (connect, disconnect, error, reconnect attempt) produces a `ConnectionEvent`.
- The frontend displays appropriate UI elements: green indicator for connected, yellow for reconnecting, red for disconnected/error.

**FR-ABS-033**: All platform features subscribe to broker events exclusively through the event bus.

```typescript
interface BrokerEventBus {
  /**
   * Subscribe to events of a specific type.
   * Returns an unsubscribe function.
   */
  on<T extends BrokerEvent>(
    eventType: T["type"],
    callback: (event: T) => void
  ): () => void;

  /**
   * Publish an event to all subscribers of that event type.
   */
  emit(event: BrokerEvent): void;

  /**
   * Remove all subscribers. Used during shutdown.
   */
  removeAllListeners(): void;
}

type BrokerEvent = TickEvent | OrderEvent | ConnectionEvent;
```

**Architecture enforcement rules:**

- Feature modules (Trading Engine, Dashboard, Trade Monitor, P&L Analytics, etc.) must NEVER import from `adapters/zerodha` or `adapters/flattrade` directly.
- Feature modules import only from `interfaces/IMarketDataProvider`, `interfaces/ITradingProvider`, and `services/BrokerEventBus`.
- Dependency injection is used to provide concrete adapter instances to the interfaces at application startup. This is configured in the application's composition root (e.g., `src/bootstrap.ts`).
- The event bus is a singleton, instantiated once at startup and passed to all modules that need it.

---

## 8. Acceptance Criteria

Each criterion must pass for the Broker Abstraction Layer to be considered complete.

### AC-1: Historical Candle Retrieval

**Can fetch historical candles for any NSE/NFO instrument through the abstraction layer.**

- Given an `IMarketDataProvider` instance and a valid `HistoricalParams` with any NSE equity token (e.g., RELIANCE) or NFO derivative token (e.g., NIFTY FUT), calling `fetchHistoricalCandles(params)` returns an array of `Candle` objects.
- Each `Candle` has all required fields populated: `timestamp`, `open`, `high`, `low`, `close`, `volume`.
- For F&O instruments with `includeOI: true`, the `oi` field is populated.
- The caller does not need to know or specify that Zerodha is the underlying data source.

### AC-2: All Order Types

**Can place all order types (MKT, LMT, SL-LMT, SL-MKT, BO, CO) through the abstraction layer.**

- Given an `ITradingProvider` instance and a valid `OrderRequest`, calling `placeOrder(request)` for each of the following order configurations returns a successful `OrderResponse` with a valid `orderId`:
  - `orderType: "MARKET"`, `product: "MIS"`
  - `orderType: "LIMIT"`, `product: "CNC"`, with `price` specified
  - `orderType: "SL-LIMIT"`, `product: "MIS"`, with `price` and `triggerPrice` specified
  - `orderType: "SL-MARKET"`, `product: "MIS"`, with `triggerPrice` specified
  - `orderType: "LIMIT"`, `product: "BO"`, with `price`, `stopLoss`, and `target` specified
  - `orderType: "LIMIT"`, `product: "CO"`, with `price` and `triggerPrice` specified
- The caller does not need to know that Flattrade is the underlying execution broker.

### AC-3: Tick Normalization Latency

**WebSocket ticks arrive in normalized format within 10ms of parsing.**

- From the moment a binary WebSocket frame is received from Zerodha to the moment a `TickEvent` is emitted on the event bus, no more than 10ms elapses.
- This is measured by comparing `Date.now()` at frame receipt with the `emittedAt` timestamp in the `TickEvent`.
- The test must pass under load: 100+ instruments subscribed simultaneously in "quote" mode.

### AC-4: Instrument Mapping Completeness

**Instrument mapping resolves Zerodha token to Flattrade tsym for all active instruments.**

- After `rebuildMapping()` completes, calling `getFlattradeTsym(token)` for every active NSE equity and NFO instrument token returns a valid non-undefined string.
- Calling `getZerodhaToken(tsym, exchange)` for every active Flattrade scrip on NSE and NFO returns a valid non-undefined number.
- The mapping result reports `unmapped < 1%` of total instruments (some very illiquid instruments may exist on only one broker).

### AC-5: Auth Expiry Notification

**Auth expiry on either broker triggers appropriate UI notification.**

- When the Zerodha enctoken expires (simulated by invalidating the stored token), a `ConnectionEvent` with `component: "zerodha_auth"` and `status: "error"` is emitted within 5 minutes (the health check interval).
- The frontend displays a persistent red banner: "Zerodha session expired. Please re-authenticate."
- When the Flattrade jKey expires (simulated by the next API call returning a session error), a `ConnectionEvent` with `component: "flattrade_auth"` and `status: "error"` is emitted immediately.
- The frontend displays a persistent red banner: "Flattrade session expired. Please re-authenticate."
- Both banners include an actionable button or link to initiate re-authentication.

### AC-6: Broker Adapter Isolation

**Adding a new broker adapter requires zero changes to feature code.**

- To verify: create a mock adapter (`MockMarketDataProvider` implementing `IMarketDataProvider`) that returns hardcoded data. Register it as the market data provider instead of the Zerodha adapter. All features (Dashboard, Trading Terminal, Market Data page, Backtest Engine) continue to function without any code changes outside the adapter registration.
- The same test applies to `ITradingProvider`: a `MockTradingProvider` can replace the Flattrade adapter with zero feature code changes.
- This confirms that the abstraction layer is complete and no feature code depends on broker-specific implementation details.

---

> **Related documents:**
> - [02-tech-stack-architecture.md](../00-OVERVIEW/02-tech-stack-architecture.md) -- System architecture and broker integration overview
> - [01-product-vision.md](../00-OVERVIEW/01-product-vision.md) -- Product vision and broker selection rationale
