# WebSocket Infrastructure

> Fortune Theorem - AI-Powered Algorithmic Trading Platform for Indian Markets (NSE Equity & F&O)

This document defines the complete WebSocket infrastructure: upstream connection to Zerodha for market data, downstream connection to the frontend for real-time UI updates, binary frame parsing, subscription management, tick batching, message protocol, latency targets, and error handling.

---

## Table of Contents

- [1. Architecture Overview](#1-architecture-overview)
- [2. Upstream: Zerodha WebSocket Client](#2-upstream-zerodha-websocket-client)
  - [2.1 Connection Management](#21-connection-management)
  - [2.2 Subscription Management](#22-subscription-management)
  - [2.3 Binary Frame Parsing](#23-binary-frame-parsing)
  - [2.4 Tick Processing Pipeline](#24-tick-processing-pipeline)
- [3. Downstream: Backend to Frontend WebSocket](#3-downstream-backend-to-frontend-websocket)
  - [3.1 Server Setup](#31-server-setup)
  - [3.2 Message Protocol](#32-message-protocol)
  - [3.3 Tick Batching](#33-tick-batching)
  - [3.4 Subscription Relay](#34-subscription-relay)
- [4. Latency Targets](#4-latency-targets)
- [5. Error Handling](#5-error-handling)
- [6. Monitoring and Diagnostics](#6-monitoring-and-diagnostics)

---

## 1. Architecture Overview

Fortune Theorem's WebSocket infrastructure consists of three communication layers working in concert to deliver real-time market data from the exchange to the trader's screen with minimal latency.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           EXCHANGE (NSE)                                │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    ZERODHA WebSocket Server                              │
│                    wss://ws.zerodha.com                                  │
│                    Binary protocol (LTP/Quote/Full modes)                │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │  Layer 1: UPSTREAM
                                │  Binary frames (ArrayBuffer)
                                │  Persistent connection
                                │  Max 3000 instruments
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         BACKEND (Bun + Elysia)                          │
│                                                                         │
│  ┌──────────────────┐    ┌──────────────────┐    ┌──────────────────┐  │
│  │  Zerodha WS      │───>│  Internal Event  │───>│  Frontend WS     │  │
│  │  Client           │    │  Bus (EventEmitter│    │  Server          │  │
│  │                   │    │  Pub/Sub)         │    │  (Elysia /ws)    │  │
│  │  - Connect/Auth   │    │                   │    │                   │  │
│  │  - Parse binary   │    │  - tick           │    │  - JSON messages  │  │
│  │  - Manage subs    │    │  - candle.new     │    │  - Tick batching  │  │
│  │  - Reconnect      │    │  - order.*        │    │  - Sub filtering  │  │
│  │  - Heartbeat      │    │  - position.*     │    │  - Multi-tab      │  │
│  └──────────────────┘    │  - strategy.*     │    └──────────────────┘  │
│                           │  - risk.*         │              │           │
│  Layer 2: INTERNAL        │  - connection.*   │              │           │
│  In-process EventEmitter  └──────────────────┘              │           │
│  No serialization overhead                                  │           │
└─────────────────────────────────────────────────────────────┼───────────┘
                                                              │  Layer 3: DOWNSTREAM
                                                              │  JSON over WebSocket
                                                              │  ws://localhost:3000/ws
                                                              │  Batched tick updates
                                                              ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    FRONTEND (React + Zustand)                            │
│                                                                         │
│  ┌──────────────────┐    ┌──────────────────┐    ┌──────────────────┐  │
│  │  WebSocket Client │───>│  Zustand Stores  │───>│  React Components│  │
│  │  (auto-reconnect) │    │  (market, orders,│    │  (charts, tables,│  │
│  │                   │    │   positions, pnl) │    │   indicators)    │  │
│  └──────────────────┘    └──────────────────┘    └──────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

**Layer Responsibilities:**

| Layer | Direction | Protocol | Purpose |
|---|---|---|---|
| **Upstream** | Backend -> Zerodha | Binary WebSocket | Receive raw market data (ticks) from Zerodha's binary protocol |
| **Internal** | In-process | EventEmitter (memory) | Decouple WebSocket client from consumers (trading engine, UI relay, candle builder, OI tracker) |
| **Downstream** | Backend -> Frontend | JSON WebSocket | Deliver processed, filtered, batched real-time updates to the browser UI |

---

## 2. Upstream: Zerodha WebSocket Client

### 2.1 Connection Management

The Zerodha WebSocket client is a persistent connection that receives binary market data for all subscribed instruments. It must handle authentication, heartbeats, reconnection, and scheduled connect/disconnect around market hours.

**FR-WS-001**: Connect to `wss://ws.zerodha.com/` with enctoken authentication.

```typescript
// Connection URL format
const wsUrl = `wss://ws.zerodha.com/?api_key=kitefront&user_id=${userId}&enctoken=${enctoken}&uid=${Date.now()}`;
```

**FR-WS-002**: Maintain a single WebSocket connection. Zerodha supports up to 3000 instruments per connection, which is sufficient for Fortune Theorem's use case (typically 50-500 instruments for active strategies, watchlists, and OI analysis).

**FR-WS-003**: Implement ping/pong heartbeat mechanism.

```typescript
// Send ping every 5 seconds to keep the connection alive
const HEARTBEAT_INTERVAL = 5000; // 5 seconds

class ZerodhaWebSocket {
  private heartbeatTimer: Timer | null = null;
  private lastPongAt: number = 0;

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        // Zerodha expects a text "ping" message
        this.ws.send('ping');

        // If no pong received within 10 seconds, consider connection dead
        if (Date.now() - this.lastPongAt > 10000 && this.lastPongAt > 0) {
          console.warn('Zerodha WS: No pong received in 10s, reconnecting...');
          this.reconnect();
        }
      }
    }, HEARTBEAT_INTERVAL);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}
```

**FR-WS-004**: Auto-reconnect on disconnect with exponential backoff.

```typescript
interface ReconnectConfig {
  initialDelay: 1000;       // 1 second
  maxDelay: 30000;           // 30 seconds
  multiplier: 2;             // Double delay each attempt
  jitter: true;              // Add random jitter to prevent thundering herd
}

// Backoff sequence: 1s, 2s, 4s, 8s, 16s, 30s, 30s, 30s, ...
```

**FR-WS-005**: Track connection state with a finite state machine.

```typescript
type ConnectionState =
  | 'DISCONNECTED'     // Not connected, not attempting to connect
  | 'CONNECTING'       // WebSocket.CONNECTING, waiting for handshake
  | 'CONNECTED'        // WebSocket.OPEN, actively receiving data
  | 'RECONNECTING';    // Disconnected, actively attempting to reconnect

interface ConnectionStatus {
  state: ConnectionState;
  connectedAt: Date | null;
  disconnectedAt: Date | null;
  reconnectAttempt: number;
  lastError: string | null;
  subscribedInstruments: number;
  ticksPerSecond: number;
}
```

**FR-WS-006**: On successful reconnect, re-subscribe to all previously subscribed instruments.

```typescript
private async onReconnected(): Promise<void> {
  // Restore all subscriptions from the subscription manager
  const subscriptions = this.subscriptionManager.getAllSubscriptions();

  for (const [mode, tokens] of subscriptions) {
    // Batch into groups of 100 to avoid overwhelming the connection
    for (const batch of chunk(tokens, 100)) {
      this.subscribe(batch, mode);
      await sleep(50); // Small delay between batches
    }
  }

  this.eventBus.emit('connection.status', {
    broker: 'zerodha',
    status: 'connected',
  });
}
```

**FR-WS-007**: Schedule connection and disconnection around market hours.

```typescript
// Connect at 9:00 AM IST (15 minutes before market opens at 9:15)
// Disconnect at 3:45 PM IST (15 minutes after market closes at 3:30)

interface MarketHoursSchedule {
  connectTime: '09:00';      // IST, pre-market buffer
  disconnectTime: '15:45';   // IST, post-market buffer
  timezone: 'Asia/Kolkata';
}

// Handled by node-cron in the application startup:
// cron.schedule('0 9 * * 1-5', connectZerodhaWS, { timezone: 'Asia/Kolkata' });
// cron.schedule('45 15 * * 1-5', disconnectZerodhaWS, { timezone: 'Asia/Kolkata' });
```

### 2.2 Subscription Management

**FR-WS-010**: Track all subscribed instruments with their current mode.

```typescript
type TickMode = 'ltp' | 'quote' | 'full';

interface SubscriptionEntry {
  token: number;              // Zerodha instrument token
  mode: TickMode;             // Current subscription mode
  consumers: Map<string, TickMode>;  // consumerId -> requested mode
}

class SubscriptionManager {
  private subscriptions: Map<number, SubscriptionEntry> = new Map();

  // Get all subscriptions grouped by mode
  getAllSubscriptions(): Map<TickMode, number[]>;

  // Add a consumer's subscription request
  subscribe(consumerId: string, tokens: number[], mode: TickMode): void;

  // Remove a consumer's subscription
  unsubscribe(consumerId: string, tokens: number[]): void;

  // Get the effective mode for a token (highest requested mode)
  getEffectiveMode(token: number): TickMode | null;
}
```

**FR-WS-011**: Reference counting -- track which consumers (strategy engine, UI relay, OI analysis module, candle aggregator) need each instrument.

```typescript
// Example: Multiple consumers subscribing to the same instrument
subscriptionManager.subscribe('strategy-1', [256265], 'ltp');     // NIFTY 50 - strategy needs LTP
subscriptionManager.subscribe('oi-analysis', [256265], 'full');   // NIFTY 50 - OI module needs Full
subscriptionManager.subscribe('frontend-tab-1', [256265], 'quote'); // NIFTY 50 - UI needs Quote

// Effective mode for token 256265: 'full' (highest of ltp, quote, full)
// Reference count: 3 consumers
```

**FR-WS-012**: Only unsubscribe from Zerodha when no consumer needs the instrument.

```typescript
// When strategy-1 stops:
subscriptionManager.unsubscribe('strategy-1', [256265]);
// Reference count: 2 (oi-analysis + frontend-tab-1)
// Zerodha subscription MAINTAINED at 'full' mode

// When oi-analysis stops:
subscriptionManager.unsubscribe('oi-analysis', [256265]);
// Reference count: 1 (frontend-tab-1)
// Zerodha subscription DOWNGRADED to 'quote' mode

// When frontend-tab-1 closes:
subscriptionManager.unsubscribe('frontend-tab-1', [256265]);
// Reference count: 0
// Zerodha UNSUBSCRIBE sent for token 256265
```

**FR-WS-013**: Mode upgrade logic -- subscribe at the highest requested mode.

```typescript
// Mode hierarchy: full > quote > ltp
const MODE_PRIORITY: Record<TickMode, number> = {
  'ltp': 1,
  'quote': 2,
  'full': 3,
};

function getHighestMode(modes: TickMode[]): TickMode {
  return modes.reduce((highest, mode) =>
    MODE_PRIORITY[mode] > MODE_PRIORITY[highest] ? mode : highest
  );
}
```

**FR-WS-014**: Batch subscription changes within a 100ms window.

```typescript
class SubscriptionBatcher {
  private pendingSubscribe: Map<TickMode, Set<number>> = new Map();
  private pendingUnsubscribe: Set<number> = new Set();
  private pendingModeChange: Map<TickMode, Set<number>> = new Map();
  private flushTimer: Timer | null = null;

  private readonly BATCH_WINDOW = 100; // milliseconds

  queueSubscribe(tokens: number[], mode: TickMode): void {
    // Add to pending, reset flush timer
    this.scheduleFlush();
  }

  queueUnsubscribe(tokens: number[]): void {
    // Add to pending, reset flush timer
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => this.flush(), this.BATCH_WINDOW);
    }
  }

  private flush(): void {
    this.flushTimer = null;
    // Send batched subscribe/unsubscribe/mode-change messages to Zerodha WS
    // Each message type is a single binary frame
  }
}
```

### 2.3 Binary Frame Parsing

Zerodha's WebSocket sends data as binary ArrayBuffer frames. Each frame may contain multiple packets (one per subscribed instrument). The frame format varies by subscription mode.

**FR-WS-020**: Parse incoming binary ArrayBuffer frames into structured tick objects.

```typescript
interface Tick {
  token: number;                // Instrument token
  mode: 'ltp' | 'quote' | 'full';

  // LTP mode fields (always present)
  ltp: number;                  // Last traded price (in rupees)

  // Quote mode fields (present in quote and full modes)
  open?: number;
  high?: number;
  low?: number;
  close?: number;               // Previous day close
  change?: number;              // Absolute change from close
  changePercent?: number;       // Percentage change from close
  volume?: number;
  totalBuyQty?: number;
  totalSellQty?: number;
  averageTradePrice?: number;
  oi?: number;                  // Open Interest
  oiDayHigh?: number;
  oiDayLow?: number;

  // Full mode fields (present only in full mode)
  lastTradedQty?: number;
  lastTradedTime?: Date;
  exchangeTimestamp?: Date;
  depth?: MarketDepth;

  // Metadata
  receivedAt: Date;             // When the backend received this tick
}

interface MarketDepth {
  buy: DepthLevel[];            // 5 bid levels
  sell: DepthLevel[];           // 5 ask levels
}

interface DepthLevel {
  quantity: number;
  price: number;
  orders: number;               // Number of orders at this level
}
```

**FR-WS-021**: Handle multi-packet frames.

```typescript
function parseFrame(buffer: ArrayBuffer): Tick[] {
  const view = new DataView(buffer);

  // First 2 bytes: number of packets in this frame
  const packetCount = view.getInt16(0);

  const ticks: Tick[] = [];
  let offset = 2;

  for (let i = 0; i < packetCount; i++) {
    // Next 2 bytes: length of this packet
    const packetLength = view.getInt16(offset);
    offset += 2;

    // Parse the packet based on its length
    const tick = parsePacket(view, offset, packetLength);
    if (tick) ticks.push(tick);

    offset += packetLength;
  }

  return ticks;
}
```

**FR-WS-022**: Detect packet type by size.

| Packet Size (bytes) | Mode | Fields Included |
|---|---|---|
| **8** | LTP | instrument_token (4), ltp (4) |
| **44** | Quote | instrument_token (4), ltp (4), open (4), high (4), low (4), close (4), volume (4), total_buy_qty (4), total_sell_qty (4), oi (4) -- plus additional fields |
| **184** | Full | All Quote fields + last_traded_qty (4), last_traded_time (4), exchange_timestamp (4), oi_day_high (4), oi_day_low (4), market_depth (5 x 12 x 2 = 120 bytes) |

```typescript
function detectPacketMode(packetLength: number): 'ltp' | 'quote' | 'full' {
  switch (packetLength) {
    case 8:   return 'ltp';
    case 28:  return 'ltp';    // Index LTP variant
    case 32:  return 'quote';  // Index Quote variant
    case 44:  return 'quote';
    case 184: return 'full';
    default:
      console.warn(`Unknown packet size: ${packetLength}`);
      return 'ltp'; // Fallback
  }
}
```

**FR-WS-023**: Parse all numeric values as big-endian Int32; divide prices by 100.

```typescript
function parsePacket(view: DataView, offset: number, length: number): Tick | null {
  const token = view.getInt32(offset, false);     // big-endian
  const ltpRaw = view.getInt32(offset + 4, false);
  const ltp = ltpRaw / 100;                       // paise to rupees

  const tick: Tick = {
    token,
    mode: detectPacketMode(length),
    ltp,
    receivedAt: new Date(),
  };

  if (length >= 44) {
    // Quote mode fields
    tick.open    = view.getInt32(offset + 20, false) / 100;
    tick.high    = view.getInt32(offset + 24, false) / 100;
    tick.low     = view.getInt32(offset + 28, false) / 100;
    tick.close   = view.getInt32(offset + 32, false) / 100;
    tick.change  = tick.ltp - (tick.close || 0);
    tick.changePercent = tick.close ? ((tick.change / tick.close) * 100) : 0;
    tick.volume  = view.getInt32(offset + 8, false);
    tick.totalBuyQty  = view.getInt32(offset + 12, false);
    tick.totalSellQty = view.getInt32(offset + 16, false);
    tick.oi      = view.getInt32(offset + 36, false);
  }

  if (length >= 184) {
    // Full mode fields
    tick.lastTradedQty     = view.getInt32(offset + 40, false);
    tick.lastTradedTime    = new Date(view.getInt32(offset + 44, false) * 1000);
    tick.oiDayHigh         = view.getInt32(offset + 48, false);
    tick.oiDayLow          = view.getInt32(offset + 52, false);
    tick.exchangeTimestamp  = new Date(view.getInt32(offset + 56, false) * 1000);

    // Parse market depth (starts at offset + 64)
    tick.depth = parseMarketDepth(view, offset + 64);
  }

  return tick;
}
```

**FR-WS-024**: Handle index instruments (shorter packets, no volume/depth data).

```typescript
function isIndexToken(token: number): boolean {
  // Known index tokens
  const INDEX_TOKENS = new Set([
    256265,  // NIFTY 50
    260105,  // NIFTY BANK
    257801,  // NIFTY FIN SERVICE
    // Add others as needed
  ]);
  return INDEX_TOKENS.has(token);
}

// Index packets have different byte layouts:
// Index LTP: 28 bytes (token + ltp + high + low + open + close + change)
// Index Quote: 32 bytes (adds exchange_timestamp)
// Index instruments do NOT have volume, total_buy_qty, total_sell_qty, or depth data
```

**FR-WS-025**: Parse market depth from Full mode packets.

```typescript
function parseMarketDepth(view: DataView, offset: number): MarketDepth {
  const buy: DepthLevel[] = [];
  const sell: DepthLevel[] = [];

  // 5 buy levels, each 12 bytes: quantity (4), price (4), orders (4)
  for (let i = 0; i < 5; i++) {
    const levelOffset = offset + (i * 12);
    buy.push({
      quantity: view.getInt32(levelOffset, false),
      price:    view.getInt32(levelOffset + 4, false) / 100,
      orders:   view.getInt32(levelOffset + 8, false),
    });
  }

  // 5 sell levels, each 12 bytes (starting after buy levels)
  for (let i = 0; i < 5; i++) {
    const levelOffset = offset + 60 + (i * 12); // 60 = 5 buy levels * 12 bytes
    sell.push({
      quantity: view.getInt32(levelOffset, false),
      price:    view.getInt32(levelOffset + 4, false) / 100,
      orders:   view.getInt32(levelOffset + 8, false),
    });
  }

  return { buy, sell };
}
```

### 2.4 Tick Processing Pipeline

**FR-WS-030**: Define the complete tick processing pipeline from binary frame reception to consumer delivery.

```
Binary Frame (ArrayBuffer)
       │
       ▼
   ┌──────────┐
   │  Parse    │  FR-WS-020: Decode binary → Tick objects
   │  Binary   │  Latency target: < 1ms per frame
   └────┬─────┘
        │
        ▼
   ┌──────────┐
   │ Normalize │  Calculate derived fields (change, changePercent)
   │  Tick     │  Validate data integrity (non-negative prices, valid token)
   └────┬─────┘
        │
        ▼
   ┌──────────┐
   │  Emit to  │  FR-WS-031: eventBus.emit('tick', tick)
   │ Event Bus │  In-process delivery to all subscribers
   └────┬─────┘
        │
        ├───────────────┐───────────────┐───────────────┐───────────────┐
        ▼               ▼               ▼               ▼               ▼
   ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐
   │ Frontend  │  │ Trading  │  │  Candle  │  │    OI    │  │  Tick    │
   │  Relay    │  │  Engine  │  │ Aggregator│  │ Analysis │  │ Counter  │
   │           │  │          │  │           │  │          │  │          │
   │ Batch →WS │  │ Strategy │  │ Build 1m  │  │ Track OI │  │ Metrics  │
   │ to browser│  │ evaluate │  │ candles   │  │ changes  │  │ logging  │
   └──────────┘  └──────────┘  └──────────┘  └──────────┘  └──────────┘
```

**FR-WS-031**: Track ticks per second for monitoring.

```typescript
class TickCounter {
  private tickCount: number = 0;
  private lastResetAt: number = Date.now();
  private _ticksPerSecond: number = 0;

  increment(): void {
    this.tickCount++;
    const elapsed = Date.now() - this.lastResetAt;
    if (elapsed >= 1000) {
      this._ticksPerSecond = Math.round(this.tickCount / (elapsed / 1000));
      this.tickCount = 0;
      this.lastResetAt = Date.now();
    }
  }

  get ticksPerSecond(): number {
    return this._ticksPerSecond;
  }
}
```

**FR-WS-032**: Measure and log parsing latency.

```typescript
function processFrame(buffer: ArrayBuffer): void {
  const startTime = performance.now();

  const ticks = parseFrame(buffer);

  const parseLatency = performance.now() - startTime;

  // Log warning if parsing exceeds 1ms
  if (parseLatency > 1) {
    console.warn(`Tick parse latency: ${parseLatency.toFixed(2)}ms for ${ticks.length} ticks`);
  }

  // Emit each tick to the event bus
  for (const tick of ticks) {
    eventBus.emit('tick', tick);
  }

  tickCounter.increment();
}
```

**FR-WS-033**: Build 1-minute candles from ticks for intraday use.

```typescript
class CandleAggregator {
  // Map of instrument_token -> current building candle
  private building: Map<number, CandleBuilder> = new Map();

  onTick(tick: Tick): void {
    const minuteTimestamp = this.floorToMinute(tick.receivedAt);

    let builder = this.building.get(tick.token);

    if (!builder || builder.timestamp.getTime() !== minuteTimestamp.getTime()) {
      // New minute started: finalize the previous candle and emit it
      if (builder) {
        const candle = builder.finalize();
        eventBus.emit('candle.new', {
          token: tick.token,
          interval: '1m',
          candle,
        });
        // Persist the finalized candle to the database
        this.persistCandle(candle);
      }

      // Start building a new candle
      builder = new CandleBuilder(tick.token, minuteTimestamp, tick.ltp);
      this.building.set(tick.token, builder);
    }

    builder.update(tick);
  }

  private floorToMinute(date: Date): Date {
    return new Date(Math.floor(date.getTime() / 60000) * 60000);
  }
}

class CandleBuilder {
  token: number;
  timestamp: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  oi: number;

  constructor(token: number, timestamp: Date, firstPrice: number) {
    this.token = token;
    this.timestamp = timestamp;
    this.open = firstPrice;
    this.high = firstPrice;
    this.low = firstPrice;
    this.close = firstPrice;
    this.volume = 0;
    this.oi = 0;
  }

  update(tick: Tick): void {
    this.close = tick.ltp;
    if (tick.ltp > this.high) this.high = tick.ltp;
    if (tick.ltp < this.low) this.low = tick.ltp;
    if (tick.volume !== undefined) this.volume = tick.volume; // Cumulative volume from exchange
    if (tick.oi !== undefined) this.oi = tick.oi;
  }

  finalize(): Candle {
    return {
      timestamp: this.timestamp,
      instrumentToken: this.token,
      interval: '1m',
      open: this.open,
      high: this.high,
      low: this.low,
      close: this.close,
      volume: this.volume,
      oi: this.oi,
    };
  }
}
```

---

## 3. Downstream: Backend to Frontend WebSocket

### 3.1 Server Setup

**FR-WS-040**: Elysia WebSocket server on the same port as the HTTP server (port 3000).

```typescript
import { Elysia } from 'elysia';

const app = new Elysia()
  .ws('/ws', {
    open(ws) {
      console.log(`Frontend WS connected: ${ws.id}`);
      connectedClients.set(ws.id, {
        ws,
        subscribedTokens: new Set(),
        unbatchedTokens: new Set(),
        connectedAt: new Date(),
      });
    },

    message(ws, message) {
      handleClientMessage(ws, message as WSClientMessage);
    },

    close(ws) {
      console.log(`Frontend WS disconnected: ${ws.id}`);
      // Clean up subscriptions for this client
      cleanupClientSubscriptions(ws.id);
      connectedClients.delete(ws.id);
    },
  })
  .listen(3000);
```

**FR-WS-041**: WebSocket path: `/ws`

**FR-WS-042**: Support multiple frontend connections.

```typescript
interface ConnectedClient {
  ws: WebSocket;
  subscribedTokens: Set<number>;      // Tokens this client wants tick data for
  unbatchedTokens: Set<number>;       // Tokens that should bypass batching (e.g., active chart instrument)
  connectedAt: Date;
}

const connectedClients: Map<string, ConnectedClient> = new Map();
```

### 3.2 Message Protocol

**FR-WS-043**: All messages are JSON with a `type` discriminator field.

**FR-WS-044**: Complete message type definitions.

#### Server to Client Messages

```typescript
// All messages from the backend to the frontend
type WSServerMessage =
  // Market data
  | { type: 'tick'; data: TickData }
  | { type: 'tick_batch'; data: TickData[] }

  // Order lifecycle
  | { type: 'order_update'; data: OrderUpdate }

  // Position changes
  | { type: 'position_update'; data: PositionUpdate }

  // Trade execution
  | { type: 'trade_executed'; data: TradeExecution }

  // Strategy events
  | { type: 'strategy_signal'; data: StrategySignal }
  | { type: 'strategy_status'; data: StrategyStatus }

  // Connection health
  | { type: 'connection_status'; data: ConnectionStatus }

  // Notifications
  | { type: 'notification'; data: Notification }

  // Background jobs
  | { type: 'backtest_progress'; data: BacktestProgress }

  // Real-time P&L
  | { type: 'pnl_update'; data: PnLUpdate }

  // Heartbeat
  | { type: 'pong' };

// Payload type definitions

interface TickData {
  token: number;
  ltp: number;
  change?: number;
  changePercent?: number;
  volume?: number;
  oi?: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  depth?: {
    buy: { qty: number; price: number; orders: number }[];
    sell: { qty: number; price: number; orders: number }[];
  };
}

interface OrderUpdate {
  orderId: string;
  brokerOrderId: string;
  status: 'PENDING' | 'OPEN' | 'COMPLETE' | 'CANCELLED' | 'REJECTED';
  tradingSymbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT' | 'SL' | 'SL-M';
  quantity: number;
  price: number;
  filledQuantity: number;
  averagePrice: number;
  strategyId?: number;
  timestamp: string;           // ISO 8601
}

interface PositionUpdate {
  instrumentToken: number;
  tradingSymbol: string;
  quantity: number;
  averagePrice: number;
  ltp: number;
  pnl: number;
  mode: 'live' | 'paper';
  strategyId?: number;
}

interface TradeExecution {
  tradeId: string;
  orderId: string;
  tradingSymbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  strategyId?: number;
  mode: 'live' | 'paper';
  timestamp: string;
}

interface StrategySignal {
  strategyId: number;
  strategyName: string;
  signal: 'BUY' | 'SELL' | 'EXIT';
  instrument: string;
  reason: string;
  details: Record<string, unknown>;
  timestamp: string;
}

interface StrategyStatus {
  strategyId: number;
  strategyName: string;
  status: 'starting' | 'running' | 'paused' | 'stopped' | 'error';
  mode: 'live' | 'paper';
  error?: string;
}

interface ConnectionStatus {
  broker: 'zerodha' | 'flattrade';
  status: 'connected' | 'disconnected' | 'reconnecting';
  error?: string;
  ticksPerSecond?: number;     // Only for Zerodha WS
}

interface Notification {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'error' | 'success';
  timestamp: string;
  actionUrl?: string;          // Optional deep link within the app
}

interface BacktestProgress {
  backtestId: number;
  strategyName: string;
  progress: number;            // 0-100 percentage
  status: 'running' | 'complete' | 'error';
  currentDate?: string;        // Current simulation date
  tradesCount?: number;
  error?: string;
}

interface PnLUpdate {
  mode: 'live' | 'paper';
  strategyId?: number;          // Undefined for aggregate P&L
  strategyName?: string;
  realizedPnl: number;
  unrealizedPnl: number;
  totalPnl: number;
  dayPnl: number;
}
```

#### Client to Server Messages

```typescript
type WSClientMessage =
  | { type: 'subscribe'; instruments: number[]; mode: 'ltp' | 'quote' | 'full' }
  | { type: 'unsubscribe'; instruments: number[] }
  | { type: 'set_unbatched'; instruments: number[] }    // Request real-time (unbatched) ticks for specific instruments
  | { type: 'clear_unbatched'; instruments: number[] }   // Revert to batched delivery
  | { type: 'ping' };
```

### 3.3 Tick Batching

**FR-WS-050**: Batch tick updates to the frontend every 250ms (4 updates per second).

```typescript
class TickBatcher {
  private tickBuffer: Map<number, TickData> = new Map(); // token -> latest tick
  private flushTimer: Timer;

  private readonly BATCH_INTERVAL = 250; // milliseconds

  constructor() {
    this.flushTimer = setInterval(() => this.flush(), this.BATCH_INTERVAL);
  }

  addTick(tick: TickData): void {
    // Keep only the latest tick per instrument (deduplicate)
    this.tickBuffer.set(tick.token, tick);
  }

  private flush(): void {
    if (this.tickBuffer.size === 0) return;

    const batch = Array.from(this.tickBuffer.values());
    this.tickBuffer.clear();

    const message = JSON.stringify({ type: 'tick_batch', data: batch });

    // Send to each connected client, filtered by their subscriptions
    for (const [clientId, client] of connectedClients) {
      const clientBatch = batch.filter(tick =>
        client.subscribedTokens.has(tick.token) &&
        !client.unbatchedTokens.has(tick.token)  // Exclude unbatched tokens (sent immediately)
      );

      if (clientBatch.length > 0) {
        client.ws.send(JSON.stringify({ type: 'tick_batch', data: clientBatch }));
      }
    }
  }
}
```

**FR-WS-051**: Within each batch, keep only the latest tick per instrument.

```typescript
// The TickBatcher.addTick method uses Map.set() which naturally overwrites
// previous values for the same key (token), ensuring deduplication.
```

**FR-WS-052**: For critical events, send immediately without batching.

```typescript
// These event types bypass the tick batcher and are sent immediately:
const IMMEDIATE_EVENTS: Set<string> = new Set([
  'order_update',
  'trade_executed',
  'strategy_signal',
  'strategy_status',
  'risk_alert',
  'connection_status',
  'notification',
]);

function broadcastImmediate(message: WSServerMessage): void {
  const serialized = JSON.stringify(message);
  for (const [_, client] of connectedClients) {
    client.ws.send(serialized);
  }
}
```

**FR-WS-053**: Frontend can request unbatched mode for specific instruments.

```typescript
function handleClientMessage(ws: WebSocket, message: WSClientMessage): void {
  const client = connectedClients.get(ws.id);
  if (!client) return;

  switch (message.type) {
    case 'set_unbatched':
      // These instruments will receive immediate tick delivery (no 250ms batching)
      for (const token of message.instruments) {
        client.unbatchedTokens.add(token);
      }
      break;

    case 'clear_unbatched':
      for (const token of message.instruments) {
        client.unbatchedTokens.delete(token);
      }
      break;
  }
}

// In the tick event handler, check for unbatched delivery:
function onTick(tick: Tick): void {
  const tickData = tickToTickData(tick);

  // Send immediately to clients that requested unbatched mode for this token
  for (const [_, client] of connectedClients) {
    if (client.unbatchedTokens.has(tick.token) && client.subscribedTokens.has(tick.token)) {
      client.ws.send(JSON.stringify({ type: 'tick', data: tickData }));
    }
  }

  // Also add to the batch buffer for clients using batched mode
  tickBatcher.addTick(tickData);
}
```

### 3.4 Subscription Relay

**FR-WS-054**: Frontend sends subscribe/unsubscribe messages to the backend WebSocket.

**FR-WS-055**: Backend translates frontend subscription requests to Zerodha WebSocket subscriptions using reference counting.

```typescript
function handleClientMessage(ws: WebSocket, message: WSClientMessage): void {
  const client = connectedClients.get(ws.id);
  if (!client) return;

  switch (message.type) {
    case 'subscribe':
      for (const token of message.instruments) {
        client.subscribedTokens.add(token);
      }
      // Register with the subscription manager (which handles reference counting)
      subscriptionManager.subscribe(ws.id, message.instruments, message.mode);
      break;

    case 'unsubscribe':
      for (const token of message.instruments) {
        client.subscribedTokens.delete(token);
        client.unbatchedTokens.delete(token);
      }
      subscriptionManager.unsubscribe(ws.id, message.instruments);
      break;

    case 'ping':
      ws.send(JSON.stringify({ type: 'pong' }));
      break;
  }
}
```

**FR-WS-056**: Only send tick data for instruments the frontend has subscribed to.

```typescript
// Filtering happens in two places:
// 1. TickBatcher.flush() filters batch by client.subscribedTokens
// 2. onTick() immediate delivery filters by client.subscribedTokens AND client.unbatchedTokens
```

---

## 4. Latency Targets

### 4.1 Pipeline Latency Budget

```
Zerodha Exchange
       │
       │  (Network latency: ~10-50ms, not under our control)
       │
       ▼
Zerodha WS Server
       │
       │  (Network latency: ~1-5ms, localhost or LAN)
       │
       ▼
Backend receives binary frame
       │
       │  FR-WS-060: Binary parse → Tick object: < 1ms
       │
       ▼
Tick object created
       │
       │  FR-WS-061: Emit to event bus: < 1ms (in-process, no serialization)
       │
       ▼
Event bus delivers to subscribers
       │
       │  FR-WS-062: Relay to frontend WebSocket: < 5ms (JSON serialize + send)
       │             With batching: up to 250ms (batch interval)
       │
       ▼
Frontend receives JSON message
       │
       │  (Frontend processing: ~5-10ms, Zustand store update + React render)
       │
       ▼
UI updated
```

### 4.2 Specific Latency Requirements

| Requirement | Metric | Target | Measurement Method |
|---|---|---|---|
| **FR-WS-060** | Zerodha WS tick → parsed Tick object | < 1 ms | `performance.now()` before/after `parseFrame()` |
| **FR-WS-061** | Tick parsed → emitted to event bus | < 1 ms | `performance.now()` before/after `eventBus.emit()` |
| **FR-WS-062** | Event bus → frontend WS message sent | < 5 ms (unbatched) / up to 250 ms (batched) | Timestamp comparison: tick.receivedAt vs message send time |
| **FR-WS-063** | Total end-to-end: Zerodha → UI render | < 300 ms | Including all network latency, processing, and React render cycle |
| **FR-WS-064** | Trade signal → order placed at broker | < 500 ms | Timestamp comparison: strategy signal emission vs broker API response |

### 4.3 Latency Monitoring

**FR-WS-065**: The system must track and expose latency metrics for the Market Status page.

```typescript
interface LatencyMetrics {
  parseLatencyMs: number;          // Rolling average of binary parse time
  eventBusLatencyMs: number;       // Rolling average of event dispatch time
  frontendRelayLatencyMs: number;  // Rolling average of WS send time
  endToEndLatencyMs: number;       // Rolling average of total pipeline
  ticksPerSecond: number;          // Current tick throughput
  peakTicksPerSecond: number;      // Peak throughput observed in current session

  // Updated every second
  updatedAt: Date;
}
```

---

## 5. Error Handling

### 5.1 Zerodha WebSocket Errors

**FR-WS-070**: Zerodha WS disconnect -- emit connection status event, start reconnect, show UI warning.

```typescript
class ZerodhaWebSocket {
  private onDisconnect(event: CloseEvent): void {
    this.state = 'RECONNECTING';

    // Notify all consumers via event bus
    this.eventBus.emit('connection.status', {
      broker: 'zerodha',
      status: 'disconnected',
      error: `WebSocket closed: code=${event.code}, reason=${event.reason}`,
    });

    // Start reconnection with exponential backoff
    this.reconnectWithBackoff();
  }

  private async reconnectWithBackoff(): Promise<void> {
    let delay = this.config.initialDelay; // 1000ms
    let attempt = 0;

    while (this.state === 'RECONNECTING') {
      attempt++;
      console.log(`Zerodha WS reconnect attempt ${attempt}, delay: ${delay}ms`);

      await sleep(delay + Math.random() * 500); // Add jitter

      try {
        await this.connect();
        // Success: re-subscribe and notify
        await this.onReconnected();
        return;
      } catch (error) {
        delay = Math.min(delay * this.config.multiplier, this.config.maxDelay);
      }
    }
  }
}
```

**FR-WS-071**: Frontend WS disconnect -- frontend auto-reconnects, re-subscribes instruments.

```typescript
// Frontend-side WebSocket reconnection logic
class WebSocketClient {
  private reconnectDelay = 500;
  private maxReconnectDelay = 10000;
  private subscribedInstruments: Map<number, TickMode> = new Map();

  private onClose(): void {
    this.showReconnectingBanner();
    this.reconnect();
  }

  private async reconnect(): Promise<void> {
    let delay = this.reconnectDelay;

    while (!this.isConnected) {
      await sleep(delay);

      try {
        await this.connect();

        // Re-subscribe to all previously subscribed instruments
        for (const [token, mode] of this.subscribedInstruments) {
          this.send({ type: 'subscribe', instruments: [token], mode });
        }

        this.hideReconnectingBanner();
        return;
      } catch {
        delay = Math.min(delay * 2, this.maxReconnectDelay);
      }
    }
  }
}
```

**FR-WS-072**: Parse error in binary frame -- log error, skip frame, continue processing.

```typescript
function processFrame(buffer: ArrayBuffer): void {
  try {
    const ticks = parseFrame(buffer);
    for (const tick of ticks) {
      eventBus.emit('tick', tick);
    }
  } catch (error) {
    console.error('Failed to parse binary frame:', error);
    console.error('Frame size:', buffer.byteLength, 'bytes');
    // Log the first 100 bytes for debugging
    console.error('Frame header:', Buffer.from(buffer.slice(0, 100)).toString('hex'));

    // Skip this frame entirely and continue processing subsequent frames
    // Do NOT disconnect or throw -- the next frame may be perfectly valid
  }
}
```

**FR-WS-073**: Backend crash recovery -- on restart, reconnect all WebSockets, resume subscriptions from database state.

```typescript
async function recoverFromCrash(): Promise<void> {
  // 1. Check which strategies were running before crash
  const activeStrategies = await db.query.strategies.findMany({
    where: eq(strategies.status, 'running'),
  });

  // 2. Collect all instrument tokens needed by active strategies
  const requiredTokens = new Set<number>();
  for (const strategy of activeStrategies) {
    requiredTokens.add(strategy.instrumentToken);
  }

  // 3. Reconnect Zerodha WebSocket
  await zerodhaWS.connect();

  // 4. Re-subscribe to required instruments
  if (requiredTokens.size > 0) {
    subscriptionManager.subscribe(
      'crash-recovery',
      Array.from(requiredTokens),
      'full'
    );
  }

  // 5. Restart strategies that were running
  for (const strategy of activeStrategies) {
    await strategyExecutor.start(strategy.id);
  }

  console.log(`Crash recovery complete: ${activeStrategies.length} strategies restarted, ${requiredTokens.size} instruments re-subscribed`);
}
```

---

## 6. Monitoring and Diagnostics

### 6.1 Market Status Page Data

The WebSocket infrastructure provides the following data to the Market Status page:

```typescript
interface WebSocketDiagnostics {
  // Zerodha upstream connection
  zerodha: {
    state: ConnectionState;
    connectedAt: Date | null;
    uptime: number;                // seconds
    reconnectCount: number;        // total reconnects in this session
    subscribedInstruments: number;
    ticksReceived: number;         // total ticks received in session
    ticksPerSecond: number;        // current throughput
    peakTicksPerSecond: number;
    lastTickAt: Date | null;
    parseLatencyAvgMs: number;
    bytesReceived: number;         // total bytes from Zerodha WS
  };

  // Frontend downstream connections
  frontend: {
    connectedClients: number;
    totalSubscriptions: number;    // sum of all client subscriptions
    messagesSent: number;          // total WS messages sent to all clients
    batchesSent: number;           // total batches sent
    averageBatchSize: number;      // average ticks per batch
  };

  // Event bus statistics
  eventBus: {
    totalEventsEmitted: number;
    eventsPerSecond: number;
    registeredHandlers: number;
  };
}
```

### 6.2 Logging

**FR-WS-080**: Structured logging for all WebSocket events.

```typescript
// Connection events (always logged)
logger.info('zerodha.ws.connected', { subscribedCount: 150 });
logger.warn('zerodha.ws.disconnected', { code: 1006, reason: 'abnormal closure' });
logger.info('zerodha.ws.reconnected', { attempt: 3, downtime: '4.2s' });

// Subscription events (logged at debug level)
logger.debug('zerodha.ws.subscribed', { tokens: [256265, 260105], mode: 'full' });
logger.debug('zerodha.ws.unsubscribed', { tokens: [260105] });

// Performance warnings (logged when thresholds exceeded)
logger.warn('zerodha.ws.parse_slow', { latencyMs: 2.5, packetCount: 50 });
logger.warn('frontend.ws.batch_large', { batchSize: 500, expectedMax: 200 });

// Errors (always logged)
logger.error('zerodha.ws.parse_error', { frameSize: 1024, error: 'Invalid packet length' });
logger.error('frontend.ws.send_error', { clientId: 'abc', error: 'Connection closed' });
```

---

> **Related documents:**
> - [02-event-system-pubsub.md](./02-event-system-pubsub.md) -- Internal event bus that connects the WebSocket layer to all backend consumers
> - [02-tech-stack-architecture.md](../00-OVERVIEW/02-tech-stack-architecture.md) -- Overall system architecture and communication patterns
> - [02-timescaledb-hypertables.md](../16-DATABASE/02-timescaledb-hypertables.md) -- Database layer where candles built from ticks are stored
