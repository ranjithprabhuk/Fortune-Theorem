# Internal Event System (Pub/Sub)

> Fortune Theorem - AI-Powered Algorithmic Trading Platform for Indian Markets (NSE Equity & F&O)

This document defines the in-process event bus that decouples communication between all backend modules: market data ingestion, trading engine, order management, risk management, candle aggregation, P&L calculation, frontend relay, and audit logging.

---

## Table of Contents

- [1. Purpose and Design Rationale](#1-purpose-and-design-rationale)
- [2. Event Categories and Types](#2-event-categories-and-types)
  - [2.1 Market Data Events](#21-market-data-events)
  - [2.2 Order Events](#22-order-events)
  - [2.3 Position Events](#23-position-events)
  - [2.4 Strategy Events](#24-strategy-events)
  - [2.5 Risk Events](#25-risk-events)
  - [2.6 Connection Events](#26-connection-events)
  - [2.7 Data Events](#27-data-events)
- [3. Implementation](#3-implementation)
  - [3.1 Typed EventEmitter](#31-typed-eventemitter)
  - [3.2 Event Type Map](#32-event-type-map)
  - [3.3 Singleton Instance](#33-singleton-instance)
  - [3.4 Error Handling in Handlers](#34-error-handling-in-handlers)
- [4. Performance Requirements](#4-performance-requirements)
- [5. Event Flow Diagrams](#5-event-flow-diagrams)
- [6. Audit Logging](#6-audit-logging)
- [7. Testing Strategy](#7-testing-strategy)

---

## 1. Purpose and Design Rationale

### Why an Event Bus?

Fortune Theorem's backend consists of multiple modules that need to communicate:

```
Zerodha WS Client ──> Trading Engine ──> Order Management ──> Flattrade API
                  ──> Candle Aggregator ──> Database
                  ──> OI Analysis Module
                  ──> Frontend WebSocket Relay
                  ──> Tick Counter / Monitoring
```

Without an event bus, each producer would need direct references to every consumer, creating tight coupling. The event bus enables:

1. **Decoupled modules**: The Zerodha WebSocket client does not need to know about the trading engine, candle aggregator, or frontend relay. It simply emits a `tick` event.
2. **Easy extensibility**: Adding a new consumer (e.g., a new analytics module) requires only registering a handler -- no modification to existing producers.
3. **Testability**: Modules can be tested independently by mocking the event bus.
4. **Clear data flow**: Event names and payloads document the system's communication contracts.

### Why Not Redis/RabbitMQ?

Fortune Theorem is a **single-user, single-process application** running on one machine. The overhead of an external message broker is unjustified:

| Approach | Latency | Complexity | Appropriate When |
|---|---|---|---|
| **In-process EventEmitter** | < 0.1 ms | Minimal | Single process, high-frequency events, no persistence needed |
| **Redis Pub/Sub** | ~1-5 ms | Moderate | Multiple processes, moderate frequency |
| **RabbitMQ/Kafka** | ~5-50 ms | High | Distributed systems, guaranteed delivery, replay |

The EventEmitter pattern is the right tool for this architecture. If Fortune Theorem ever evolves into a multi-process or distributed system, the event bus interface can be swapped for a Redis or NATS backend without changing consumer code.

---

## 2. Event Categories and Types

### 2.1 Market Data Events

High-frequency events carrying real-time market information from the Zerodha WebSocket connection.

#### `tick` -- New Market Tick Received

| Property | Type | Description |
|---|---|---|
| **Event name** | `tick` | |
| **Frequency** | High (potentially thousands per second during market hours) | |
| **Publishers** | Zerodha WebSocket client | |
| **Subscribers** | Trading engine, paper trade engine, frontend relay, OI analysis module, candle aggregator, tick counter | |

**Payload:**

```typescript
interface TickPayload {
  token: number;           // Zerodha instrument token (e.g., 256265 for NIFTY 50)
  ltp: number;             // Last traded price in rupees
  open?: number;           // Day open (available in Quote/Full mode)
  high?: number;           // Day high
  low?: number;            // Day low
  close?: number;          // Previous day close
  change?: number;         // Absolute price change (ltp - close)
  changePercent?: number;  // Percentage change
  volume?: number;         // Cumulative day volume (not available for index instruments)
  oi?: number;             // Open Interest (F&O instruments only)
  totalBuyQty?: number;    // Total buy quantity in order book
  totalSellQty?: number;   // Total sell quantity in order book
  lastTradedQty?: number;  // Quantity of last trade (Full mode only)
  lastTradedTime?: Date;   // Timestamp of last trade (Full mode only)
  exchangeTimestamp?: Date; // Exchange-provided timestamp (Full mode only)
  depth?: {
    buy: { quantity: number; price: number; orders: number }[];   // 5 bid levels
    sell: { quantity: number; price: number; orders: number }[];  // 5 ask levels
  };
  receivedAt: Date;        // When the backend received this tick
}
```

**Usage example:**

```typescript
// Candle aggregator subscribes to build 1-minute candles
eventBus.on('tick', (tick) => {
  candleAggregator.onTick(tick);
});

// Trading engine subscribes to evaluate strategy conditions
eventBus.on('tick', (tick) => {
  for (const strategy of activeStrategies) {
    if (strategy.instrumentToken === tick.token) {
      strategy.onTick(tick);
    }
  }
});
```

#### `candle.new` -- New 1-Minute Candle Completed

| Property | Type | Description |
|---|---|---|
| **Event name** | `candle.new` | |
| **Frequency** | Moderate (~500 per minute during market hours, one per instrument) | |
| **Publishers** | Candle aggregator | |
| **Subscribers** | Trading engine (strategies), frontend relay, database writer | |

**Payload:**

```typescript
interface CandleNewPayload {
  token: number;           // Instrument token
  interval: string;        // Always '1m' when emitted from candle aggregator
  candle: {
    timestamp: Date;       // Candle open time (start of the minute)
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    oi: number;
  };
}
```

**Usage example:**

```typescript
// Strategy evaluation on candle close (primary strategy trigger)
eventBus.on('candle.new', (payload) => {
  for (const strategy of activeStrategies) {
    if (strategy.instrumentToken === payload.token) {
      strategy.onCandle(payload.candle);
    }
  }
});
```

---

### 2.2 Order Events

Events tracking the lifecycle of an order from placement through execution or cancellation.

#### `order.placed` -- Order Submitted to Broker

| Property | Type | Description |
|---|---|---|
| **Event name** | `order.placed` | |
| **Frequency** | Low (depends on strategy activity, typically < 100/day) | |
| **Publishers** | Trading engine, order management service | |
| **Subscribers** | Position tracker, frontend relay, audit logger | |

**Payload:**

```typescript
interface OrderPlacedPayload {
  order: {
    id: string;               // Internal order ID (UUID)
    brokerOrderId?: string;   // Broker-assigned order ID (available after broker confirms)
    tradingSymbol: string;    // e.g., "NIFTY24DEC19500CE"
    instrumentToken: number;
    exchange: 'NSE' | 'NFO';
    side: 'BUY' | 'SELL';
    orderType: 'MARKET' | 'LIMIT' | 'SL' | 'SL-M';
    productType: 'MIS' | 'NRML' | 'CNC';
    quantity: number;
    price: number;            // 0 for MARKET orders
    triggerPrice: number;     // 0 for non-SL orders
    mode: 'live' | 'paper';
    timestamp: Date;
  };
  strategyId?: number;        // Undefined for manual orders
  strategyName?: string;
}
```

#### `order.filled` -- Order Fully Executed

| Property | Type | Description |
|---|---|---|
| **Event name** | `order.filled` | |
| **Publishers** | Order management service (after polling Flattrade order book) | |
| **Subscribers** | Position tracker, P&L calculator, frontend relay, audit logger, notification service | |

**Payload:**

```typescript
interface OrderFilledPayload {
  order: {
    id: string;
    brokerOrderId: string;
    tradingSymbol: string;
    instrumentToken: number;
    side: 'BUY' | 'SELL';
    quantity: number;
    averagePrice: number;     // Actual fill price (may differ from order price)
    mode: 'live' | 'paper';
    timestamp: Date;
  };
  trade: {
    tradeId: string;
    price: number;
    quantity: number;
    timestamp: Date;
  };
  strategyId?: number;
}
```

#### `order.partial` -- Order Partially Filled

| Property | Type | Description |
|---|---|---|
| **Event name** | `order.partial` | |
| **Publishers** | Order management service | |
| **Subscribers** | Position tracker, frontend relay, audit logger | |

**Payload:**

```typescript
interface OrderPartialPayload {
  order: {
    id: string;
    brokerOrderId: string;
    tradingSymbol: string;
    instrumentToken: number;
    side: 'BUY' | 'SELL';
    orderedQuantity: number;
    filledQuantity: number;
    pendingQuantity: number;
    averagePrice: number;
    mode: 'live' | 'paper';
    timestamp: Date;
  };
  strategyId?: number;
}
```

#### `order.rejected` -- Order Rejected by Broker/Exchange

| Property | Type | Description |
|---|---|---|
| **Event name** | `order.rejected` | |
| **Publishers** | Order management service | |
| **Subscribers** | Trading engine (may need to adjust strategy state), frontend relay, audit logger, notification service | |

**Payload:**

```typescript
interface OrderRejectedPayload {
  order: {
    id: string;
    brokerOrderId?: string;
    tradingSymbol: string;
    instrumentToken: number;
    side: 'BUY' | 'SELL';
    orderType: string;
    quantity: number;
    price: number;
    mode: 'live' | 'paper';
    timestamp: Date;
  };
  reason: string;             // Rejection reason from broker (e.g., "Insufficient margin")
  strategyId?: number;
}
```

#### `order.cancelled` -- Order Cancelled

| Property | Type | Description |
|---|---|---|
| **Event name** | `order.cancelled` | |
| **Publishers** | Order management service | |
| **Subscribers** | Position tracker, frontend relay, audit logger | |

**Payload:**

```typescript
interface OrderCancelledPayload {
  order: {
    id: string;
    brokerOrderId: string;
    tradingSymbol: string;
    instrumentToken: number;
    side: 'BUY' | 'SELL';
    quantity: number;
    cancelledBy: 'user' | 'strategy' | 'risk_manager' | 'system';
    mode: 'live' | 'paper';
    timestamp: Date;
  };
  strategyId?: number;
}
```

---

### 2.3 Position Events

Events tracking changes to open positions.

#### `position.opened` -- New Position Entered

| Property | Type | Description |
|---|---|---|
| **Event name** | `position.opened` | |
| **Publishers** | Position tracker | |
| **Subscribers** | P&L calculator, risk manager, frontend relay, audit logger | |

**Payload:**

```typescript
interface PositionOpenedPayload {
  position: {
    instrumentToken: number;
    tradingSymbol: string;
    exchange: 'NSE' | 'NFO';
    side: 'LONG' | 'SHORT';
    quantity: number;
    averageEntryPrice: number;
    productType: 'MIS' | 'NRML' | 'CNC';
    mode: 'live' | 'paper';
    openedAt: Date;
  };
  strategyId?: number;
  trigger: 'strategy_signal' | 'manual_order';
}
```

#### `position.updated` -- Position Quantity or Price Changed

| Property | Type | Description |
|---|---|---|
| **Event name** | `position.updated` | |
| **Publishers** | Position tracker | |
| **Subscribers** | P&L calculator, risk manager, frontend relay | |

**Payload:**

```typescript
interface PositionUpdatedPayload {
  position: {
    instrumentToken: number;
    tradingSymbol: string;
    side: 'LONG' | 'SHORT';
    previousQuantity: number;
    currentQuantity: number;
    averageEntryPrice: number;
    ltp: number;
    unrealizedPnl: number;
    mode: 'live' | 'paper';
    updatedAt: Date;
  };
  strategyId?: number;
}
```

#### `position.closed` -- Position Fully Closed

| Property | Type | Description |
|---|---|---|
| **Event name** | `position.closed` | |
| **Publishers** | Position tracker | |
| **Subscribers** | P&L calculator, risk manager, frontend relay, audit logger, notification service | |

**Payload:**

```typescript
interface PositionClosedPayload {
  position: {
    instrumentToken: number;
    tradingSymbol: string;
    side: 'LONG' | 'SHORT';
    entryPrice: number;
    exitPrice: number;
    quantity: number;
    mode: 'live' | 'paper';
    openedAt: Date;
    closedAt: Date;
  };
  pnl: number;                // Realized P&L for this position (positive = profit, negative = loss)
  pnlPercent: number;         // P&L as percentage of entry value
  holdingDurationMs: number;  // How long the position was held
  strategyId?: number;
  closedBy: 'strategy_signal' | 'stop_loss' | 'target' | 'manual' | 'risk_killswitch' | 'eod_square_off';
}
```

---

### 2.4 Strategy Events

Events tracking strategy lifecycle and signal generation.

#### `strategy.started` -- Strategy Execution Began

| Property | Type | Description |
|---|---|---|
| **Event name** | `strategy.started` | |
| **Publishers** | Strategy executor | |
| **Subscribers** | Frontend relay, audit logger | |

**Payload:**

```typescript
interface StrategyStartedPayload {
  strategyId: number;
  strategyName: string;
  mode: 'live' | 'paper';
  instrumentToken: number;
  tradingSymbol: string;
  parameters: Record<string, unknown>;  // Strategy-specific parameters
  startedAt: Date;
}
```

#### `strategy.stopped` -- Strategy Execution Stopped

| Property | Type | Description |
|---|---|---|
| **Event name** | `strategy.stopped` | |
| **Publishers** | Strategy executor | |
| **Subscribers** | Frontend relay, audit logger, subscription manager (may unsubscribe instruments) | |

**Payload:**

```typescript
interface StrategyStoppedPayload {
  strategyId: number;
  strategyName: string;
  mode: 'live' | 'paper';
  reason: 'user_stopped' | 'market_closed' | 'error' | 'risk_killswitch' | 'max_loss_reached';
  runDurationMs: number;
  tradesExecuted: number;
  pnl: number;
  stoppedAt: Date;
}
```

#### `strategy.signal` -- Strategy Generated a Trading Signal

| Property | Type | Description |
|---|---|---|
| **Event name** | `strategy.signal` | |
| **Frequency** | Low (depends on strategy, typically a few per day per strategy) | |
| **Publishers** | Strategy executor | |
| **Subscribers** | Trading engine (places order), frontend relay, audit logger, notification service | |

**Payload:**

```typescript
interface StrategySignalPayload {
  strategyId: number;
  strategyName: string;
  signal: 'BUY' | 'SELL' | 'EXIT';
  instrument: {
    token: number;
    tradingSymbol: string;
    exchange: 'NSE' | 'NFO';
  };
  quantity: number;
  orderType: 'MARKET' | 'LIMIT' | 'SL' | 'SL-M';
  price?: number;             // For LIMIT orders
  triggerPrice?: number;      // For SL orders
  reason: string;             // Human-readable explanation (e.g., "RSI crossed above 70")
  indicators?: Record<string, number>;  // Current indicator values at signal time
  mode: 'live' | 'paper';
  timestamp: Date;
}
```

#### `strategy.error` -- Strategy Encountered an Error

| Property | Type | Description |
|---|---|---|
| **Event name** | `strategy.error` | |
| **Publishers** | Strategy executor | |
| **Subscribers** | Frontend relay, notification service, audit logger | |

**Payload:**

```typescript
interface StrategyErrorPayload {
  strategyId: number;
  strategyName: string;
  error: string;              // Error message
  stackTrace?: string;        // Stack trace (if available, for debugging)
  severity: 'warning' | 'error' | 'fatal';
  context?: {
    lastCandle?: object;      // The candle that triggered the error
    strategyState?: object;   // Current strategy internal state
  };
  timestamp: Date;
}
```

---

### 2.5 Risk Events

Events from the risk management module when limits are approached or breached.

#### `risk.alert` -- Risk Limit Approaching or Breached

| Property | Type | Description |
|---|---|---|
| **Event name** | `risk.alert` | |
| **Publishers** | Risk manager | |
| **Subscribers** | Frontend relay, notification service, audit logger | |

**Payload:**

```typescript
interface RiskAlertPayload {
  type: 'daily_loss' | 'max_position' | 'drawdown' | 'order_frequency' | 'margin_usage';
  level: 'warning' | 'critical';  // Warning = approaching limit, Critical = at/past limit
  current: number;             // Current value
  limit: number;               // Configured limit
  percentage: number;          // How close to the limit (0-100%)
  breached: boolean;           // True if limit has been exceeded
  strategyId?: number;         // If risk is strategy-specific
  message: string;             // Human-readable description
  timestamp: Date;
}
```

**Example alerts:**

```typescript
// Warning: daily loss approaching limit
{ type: 'daily_loss', level: 'warning', current: -4500, limit: -5000, percentage: 90, breached: false, message: 'Daily loss is at 90% of limit (-4500 / -5000)' }

// Critical: max drawdown exceeded
{ type: 'drawdown', level: 'critical', current: 12.5, limit: 10, percentage: 125, breached: true, message: 'Max drawdown limit breached: 12.5% (limit: 10%)' }
```

#### `risk.killswitch` -- Emergency Kill Switch Activated

| Property | Type | Description |
|---|---|---|
| **Event name** | `risk.killswitch` | |
| **Publishers** | Risk manager (automatic) or user (manual button press) | |
| **Subscribers** | Trading engine (halt ALL strategies immediately), order manager (cancel ALL pending orders), frontend relay, notification service, audit logger | |

**Payload:**

```typescript
interface RiskKillswitchPayload {
  reason: string;              // Why the kill switch was activated
  triggeredBy: 'risk_manager' | 'user';
  riskViolation?: {
    type: string;
    current: number;
    limit: number;
  };
  actions: string[];           // List of actions taken (e.g., ['stopped 3 strategies', 'cancelled 2 orders', 'closed 1 position'])
  timestamp: Date;
}
```

**Kill switch sequence:**

```typescript
eventBus.on('risk.killswitch', async (payload) => {
  // 1. Stop all running strategies
  await strategyExecutor.stopAll('risk_killswitch');

  // 2. Cancel all pending orders
  await orderManager.cancelAll();

  // 3. Optionally close all open positions (configurable)
  if (riskSettings.killswitchClosesPositions) {
    await positionManager.closeAll('MARKET');
  }

  // 4. Prevent any new orders until manual reset
  tradingEngine.lockOrderPlacement();

  // 5. Notify the user
  eventBus.emit('notification', {
    title: 'KILL SWITCH ACTIVATED',
    message: payload.reason,
    severity: 'error',
  });
});
```

---

### 2.6 Connection Events

Events tracking broker and WebSocket connection health.

#### `connection.status` -- Broker Connection Status Changed

| Property | Type | Description |
|---|---|---|
| **Event name** | `connection.status` | |
| **Publishers** | Zerodha WebSocket client, Flattrade API adapter, broker health checker | |
| **Subscribers** | Frontend relay, trading engine (pause if disconnected), Market Status page | |

**Payload:**

```typescript
interface ConnectionStatusPayload {
  broker: 'zerodha' | 'flattrade';
  component: 'websocket' | 'rest_api' | 'auth';
  status: 'connected' | 'disconnected' | 'reconnecting' | 'auth_expired' | 'rate_limited';
  error?: string;
  reconnectAttempt?: number;
  timestamp: Date;
}
```

**Trading engine reaction to connection events:**

```typescript
eventBus.on('connection.status', (payload) => {
  if (payload.broker === 'zerodha' && payload.component === 'websocket') {
    if (payload.status === 'disconnected') {
      // Pause all strategies that depend on real-time data
      // They will resume when connection is restored
      tradingEngine.pauseAll('zerodha_ws_disconnected');
    } else if (payload.status === 'connected') {
      tradingEngine.resumeAll();
    }
  }

  if (payload.broker === 'flattrade' && payload.status === 'auth_expired') {
    // Cannot place orders -- stop live strategies, keep paper trading running
    tradingEngine.stopLiveStrategies('flattrade_auth_expired');
    eventBus.emit('notification', {
      title: 'Flattrade Login Expired',
      message: 'Please re-authenticate to continue live trading.',
      severity: 'error',
    });
  }
});
```

---

### 2.7 Data Events

Events related to historical data fetching and management.

#### `data.fetch.progress` -- Historical Data Fetch Progress

| Property | Type | Description |
|---|---|---|
| **Event name** | `data.fetch.progress` | |
| **Publishers** | Data fetcher service | |
| **Subscribers** | Frontend relay (progress bar in Historical Data page) | |

**Payload:**

```typescript
interface DataFetchProgressPayload {
  jobId: string;              // Unique ID for this fetch job
  instrument: {
    token: number;
    tradingSymbol: string;
  };
  dateRange: {
    from: string;             // ISO date
    to: string;
  };
  progress: number;           // 0-100 percentage
  status: 'queued' | 'fetching' | 'storing' | 'complete' | 'error';
  candlesFetched: number;     // Total candles downloaded so far
  estimatedTotalCandles: number;
  currentDate?: string;       // Date currently being fetched
  error?: string;
  startedAt: Date;
}
```

#### `data.fetch.complete` -- Historical Data Fetch Completed

| Property | Type | Description |
|---|---|---|
| **Event name** | `data.fetch.complete` | |
| **Publishers** | Data fetcher service | |
| **Subscribers** | Frontend relay, notification service | |

**Payload:**

```typescript
interface DataFetchCompletePayload {
  jobId: string;
  instrument: {
    token: number;
    tradingSymbol: string;
  };
  dateRange: {
    from: string;
    to: string;
  };
  totalCandles: number;
  durationMs: number;
  gapsDetected: number;       // Number of gaps found in the fetched data
}
```

#### `data.gap.detected` -- Gap in Historical Data Found

| Property | Type | Description |
|---|---|---|
| **Event name** | `data.gap.detected` | |
| **Publishers** | Data fetcher service, data integrity checker | |
| **Subscribers** | Frontend relay (show warning in Historical Data page) | |

**Payload:**

```typescript
interface DataGapDetectedPayload {
  instrument: {
    token: number;
    tradingSymbol: string;
  };
  gapStart: string;           // ISO timestamp where data ends
  gapEnd: string;             // ISO timestamp where data resumes
  missingMinutes: number;     // Estimated number of missing 1-minute candles
  isTradingHours: boolean;    // Whether the gap falls within market hours
}
```

---

## 3. Implementation

### 3.1 Typed EventEmitter

**FR-EVT-001**: Type-safe event emission and subscription using TypeScript discriminated unions and generics.

```typescript
import { EventEmitter } from 'events';

// Map of event names to their payload types
interface EventMap {
  // Market data
  'tick':                 TickPayload;
  'candle.new':           CandleNewPayload;

  // Orders
  'order.placed':         OrderPlacedPayload;
  'order.filled':         OrderFilledPayload;
  'order.partial':        OrderPartialPayload;
  'order.rejected':       OrderRejectedPayload;
  'order.cancelled':      OrderCancelledPayload;

  // Positions
  'position.opened':      PositionOpenedPayload;
  'position.updated':     PositionUpdatedPayload;
  'position.closed':      PositionClosedPayload;

  // Strategies
  'strategy.started':     StrategyStartedPayload;
  'strategy.stopped':     StrategyStoppedPayload;
  'strategy.signal':      StrategySignalPayload;
  'strategy.error':       StrategyErrorPayload;

  // Risk
  'risk.alert':           RiskAlertPayload;
  'risk.killswitch':      RiskKillswitchPayload;

  // Connection
  'connection.status':    ConnectionStatusPayload;

  // Data
  'data.fetch.progress':  DataFetchProgressPayload;
  'data.fetch.complete':  DataFetchCompletePayload;
  'data.gap.detected':    DataGapDetectedPayload;
}

type EventType = keyof EventMap;
type EventPayload<T extends EventType> = EventMap[T];

class TradingEventBus {
  private emitter: EventEmitter;
  private handlerCounts: Map<string, number> = new Map();

  constructor() {
    this.emitter = new EventEmitter();
    // Remove the default max listener limit (Node/Bun default is 10)
    // Fortune Theorem may have 20+ handlers across all modules
    this.emitter.setMaxListeners(50);
  }

  /**
   * Emit an event with a typed payload.
   * All registered handlers for this event type are invoked synchronously.
   */
  emit<T extends EventType>(type: T, payload: EventPayload<T>): void {
    this.emitter.emit(type, payload);
  }

  /**
   * Register a handler for an event type.
   * The handler receives the correctly typed payload.
   */
  on<T extends EventType>(type: T, handler: (payload: EventPayload<T>) => void): void {
    // Wrap handler with error catching (FR-EVT-003)
    const safeHandler = (payload: EventPayload<T>) => {
      try {
        handler(payload);
      } catch (error) {
        console.error(`Error in handler for event '${type}':`, error);
        // Do NOT re-throw -- other handlers must continue executing
      }
    };

    this.emitter.on(type, safeHandler);

    // Track handler count for monitoring
    const count = (this.handlerCounts.get(type) || 0) + 1;
    this.handlerCounts.set(type, count);
  }

  /**
   * Register a one-time handler that automatically unregisters after first invocation.
   */
  once<T extends EventType>(type: T, handler: (payload: EventPayload<T>) => void): void {
    const safeHandler = (payload: EventPayload<T>) => {
      try {
        handler(payload);
      } catch (error) {
        console.error(`Error in once-handler for event '${type}':`, error);
      }
    };

    this.emitter.once(type, safeHandler);
  }

  /**
   * Remove a specific handler for an event type.
   */
  off<T extends EventType>(type: T, handler: (payload: EventPayload<T>) => void): void {
    this.emitter.off(type, handler);

    const count = (this.handlerCounts.get(type) || 1) - 1;
    this.handlerCounts.set(type, Math.max(0, count));
  }

  /**
   * Remove all handlers for a specific event type (used during shutdown/testing).
   */
  removeAllListeners(type?: EventType): void {
    if (type) {
      this.emitter.removeAllListeners(type);
      this.handlerCounts.set(type, 0);
    } else {
      this.emitter.removeAllListeners();
      this.handlerCounts.clear();
    }
  }

  /**
   * Get diagnostic information about registered handlers.
   */
  getStats(): { event: string; handlerCount: number }[] {
    return Array.from(this.handlerCounts.entries()).map(([event, count]) => ({
      event,
      handlerCount: count,
    }));
  }
}
```

### 3.2 Event Type Map

**FR-EVT-001** (continued): The `EventMap` interface serves as the single source of truth for all event types and their payloads. Any new event must be added to this interface, ensuring compile-time type checking for both publishers and subscribers.

```typescript
// Compile-time safety examples:

// CORRECT: Payload matches event type
eventBus.emit('tick', { token: 256265, ltp: 22450.50, receivedAt: new Date() });

// COMPILE ERROR: Wrong payload type for 'tick' event
eventBus.emit('tick', { strategyId: 1, signal: 'BUY' }); // TypeScript error

// COMPILE ERROR: Unknown event type
eventBus.emit('unknown_event', {}); // TypeScript error

// Handler receives correctly typed payload
eventBus.on('order.filled', (payload) => {
  // TypeScript knows: payload is OrderFilledPayload
  console.log(payload.order.averagePrice); // Valid
  console.log(payload.order.signal);        // TypeScript error: 'signal' doesn't exist
});
```

### 3.3 Singleton Instance

**FR-EVT-002**: Singleton instance shared across all backend modules.

```typescript
// src/lib/event-bus.ts

// Single instance for the entire application
let instance: TradingEventBus | null = null;

export function getEventBus(): TradingEventBus {
  if (!instance) {
    instance = new TradingEventBus();
  }
  return instance;
}

// For testing: reset the singleton
export function resetEventBus(): void {
  if (instance) {
    instance.removeAllListeners();
  }
  instance = null;
}

// Convenience export for direct import
export const eventBus = getEventBus();
```

**Usage across modules:**

```typescript
// In zerodha-ws-client.ts
import { eventBus } from '@/lib/event-bus';
eventBus.emit('tick', parsedTick);

// In trading-engine.ts
import { eventBus } from '@/lib/event-bus';
eventBus.on('tick', (tick) => { /* evaluate strategies */ });

// In frontend-relay.ts
import { eventBus } from '@/lib/event-bus';
eventBus.on('order.filled', (payload) => { /* send to frontend WS */ });
```

### 3.4 Error Handling in Handlers

**FR-EVT-003**: Event handlers must not throw. Errors within handlers are caught and logged without affecting other handlers or the event emitter.

```typescript
// The TradingEventBus.on() method wraps every handler with try/catch (see Section 3.1).
// This ensures:
// 1. An error in one handler does NOT prevent other handlers from executing
// 2. An error in a handler does NOT crash the application
// 3. Errors are logged with the event type for debugging

// Example: If the candle aggregator throws while processing a tick,
// the trading engine, frontend relay, and OI analysis handlers
// all still execute normally.
```

**FR-EVT-004**: High-frequency events (ticks) use efficient in-memory processing. No JSON serialization, no copying, no queuing. The same tick object reference is passed to all handlers.

```typescript
// EFFICIENT: All handlers receive the same object reference
const tick = parseTick(buffer);
eventBus.emit('tick', tick);  // tick is passed by reference to all handlers

// WARNING: Handlers must NOT mutate the payload object.
// If a handler needs to modify data, it must create a copy first.
eventBus.on('tick', (tick) => {
  // BAD: mutating shared object
  // tick.ltp = tick.ltp * 1.01;

  // GOOD: create a local copy if modification is needed
  const adjusted = { ...tick, ltp: tick.ltp * 1.01 };
});
```

---

## 4. Performance Requirements

### 4.1 Latency

| Requirement | Metric | Target | Notes |
|---|---|---|---|
| **FR-EVT-010** | Event dispatch latency (emit to first handler start) | < 0.1 ms | In-process EventEmitter dispatch is effectively function-call overhead. Measured via `performance.now()`. |
| **FR-EVT-011** | Tick throughput capacity | > 10,000 events/second | During peak market hours with 500 instruments, each ticking multiple times per second. The event bus must not be the bottleneck. |
| **FR-EVT-012** | Handler execution model | Non-blocking | Handlers performing I/O (database writes, WebSocket sends) must use async/await. The `emit()` call itself is synchronous, but handlers can be async -- they will execute without blocking subsequent handlers. |
| **FR-EVT-013** | Memory model | Fire-and-forget | No event queue, no replay buffer, no persistence. Events are delivered immediately to registered handlers. If no handler is registered for an event, it is silently dropped. |

### 4.2 Throughput Estimates

| Event Type | Peak Frequency | Handlers | Total Handler Invocations/sec |
|---|---|---|---|
| `tick` | ~5,000/sec (500 instruments x ~10 ticks/sec each) | 5 handlers | ~25,000/sec |
| `candle.new` | ~8/sec (500 instruments / 60 sec) | 3 handlers | ~24/sec |
| `order.*` events | ~1/sec (peak) | 5 handlers | ~5/sec |
| `position.*` events | ~0.5/sec (peak) | 4 handlers | ~2/sec |
| `strategy.*` events | ~0.1/sec | 3 handlers | ~0.3/sec |
| `connection.status` | ~0.01/sec | 3 handlers | ~0.03/sec |

**Total peak handler invocations: ~25,031/second**, dominated by tick processing.

### 4.3 Backpressure Handling

**FR-EVT-013** (continued): The event bus does not implement backpressure. If a handler is slow (e.g., a database write takes 50ms), it does not block or slow down the `emit()` call because:

1. The `emit()` invokes handlers synchronously in sequence.
2. Handlers that perform async I/O return a Promise that is NOT awaited by the emitter.
3. This means slow async handlers "fire-and-forget" their work.

```typescript
// Example: Async handler for database writes
eventBus.on('candle.new', async (payload) => {
  // This async function returns immediately (the Promise is not awaited by emit)
  // The database write happens in the background
  await db.insert(candles).values({
    timestamp: payload.candle.timestamp,
    instrumentToken: payload.token,
    interval: payload.interval,
    ...payload.candle,
  });
});

// The event bus does NOT await this handler.
// If the database is slow, candle writes may fall behind,
// but tick processing continues unimpeded.
```

**Risk**: If async handlers fall behind consistently (e.g., database connection pool exhausted), work will pile up in the microtask queue. The application monitors async handler completion rates and logs warnings if handlers consistently take longer than expected.

---

## 5. Event Flow Diagrams

### 5.1 Tick to Trade: Complete Flow

```
Zerodha WS Binary Frame
       │
       ▼
  parseFrame()
       │
       ▼
  eventBus.emit('tick', tick)
       │
       ├──────────────> Candle Aggregator
       │                    │
       │                    ▼  (on minute boundary)
       │               eventBus.emit('candle.new', candle)
       │                    │
       │                    ├──> Database Writer (persist candle)
       │                    ├──> Frontend Relay (push to UI)
       │                    └──> Trading Engine
       │                              │
       │                              ▼  (strategy evaluates candle)
       │                         strategy.onCandle(candle)
       │                              │
       │                              ▼  (if entry/exit condition met)
       │                         eventBus.emit('strategy.signal', signal)
       │                              │
       │                              ├──> Frontend Relay (show signal in UI)
       │                              ├──> Audit Logger (persist to audit_log)
       │                              └──> Order Manager
       │                                        │
       │                                        ▼  (place order via Flattrade)
       │                                   flattradeAdapter.placeOrder()
       │                                        │
       │                                        ▼  (order acknowledged)
       │                                   eventBus.emit('order.placed', order)
       │                                        │
       │                                        ├──> Frontend Relay
       │                                        ├──> Audit Logger
       │                                        └──> Position Tracker
       │
       │  ... (later, Flattrade order book polled) ...
       │
       ▼
  eventBus.emit('order.filled', order + trade)
       │
       ├──> Position Tracker
       │         │
       │         ▼
       │    eventBus.emit('position.opened', position)
       │         │
       │         ├──> P&L Calculator (start tracking unrealized P&L)
       │         ├──> Risk Manager (check position limits)
       │         └──> Frontend Relay
       │
       ├──> Audit Logger
       └──> Notification Service (toast: "Order filled: BUY NIFTY24DEC19500CE @ 150.25")
```

### 5.2 Risk Kill Switch Flow

```
Risk Manager monitors P&L
       │
       ▼  (daily loss exceeds limit)
  eventBus.emit('risk.alert', { type: 'daily_loss', breached: true })
       │
       ├──> Notification Service (warning toast)
       ├──> Audit Logger
       └──> Risk Manager (escalate to kill switch)
              │
              ▼
         eventBus.emit('risk.killswitch', { reason: 'Daily loss limit exceeded' })
              │
              ├──> Trading Engine
              │         │
              │         ▼
              │    Stop all running strategies
              │    For each stopped strategy:
              │         eventBus.emit('strategy.stopped', { reason: 'risk_killswitch' })
              │
              ├──> Order Manager
              │         │
              │         ▼
              │    Cancel all pending orders
              │    For each cancelled order:
              │         eventBus.emit('order.cancelled', { cancelledBy: 'risk_manager' })
              │
              ├──> Position Manager (optional, if configured)
              │         │
              │         ▼
              │    Close all open positions at market
              │    For each closed position:
              │         eventBus.emit('position.closed', { closedBy: 'risk_killswitch' })
              │
              ├──> Frontend Relay (urgent notification)
              └──> Audit Logger (critical event)
```

### 5.3 Connection Recovery Flow

```
Zerodha WS disconnects (network issue)
       │
       ▼
  eventBus.emit('connection.status', { broker: 'zerodha', status: 'disconnected' })
       │
       ├──> Frontend Relay → UI shows "Zerodha disconnected" warning
       ├──> Trading Engine → Pause all strategies (data is stale)
       └──> Market Status Page → Update connection indicator to red
              │
              ▼  (exponential backoff reconnection)
         eventBus.emit('connection.status', { broker: 'zerodha', status: 'reconnecting' })
              │
              ├──> Frontend Relay → UI shows "Reconnecting..." with attempt count
              │
              ▼  (reconnection successful)
         eventBus.emit('connection.status', { broker: 'zerodha', status: 'connected' })
              │
              ├──> Frontend Relay → UI clears warning
              ├──> Trading Engine → Resume all paused strategies
              └──> Market Status Page → Update connection indicator to green
```

---

## 6. Audit Logging

**FR-EVT-005**: Critical events are persisted to the `audit_log` table for post-session analysis and debugging.

### 6.1 Audited Event Types

Not all events need audit logging. High-frequency events (ticks) are NOT logged to the audit table. Only events with business significance are persisted.

| Event | Audited | Rationale |
|---|---|---|
| `tick` | No | Too high frequency; ticks are captured via candle storage |
| `candle.new` | No | Candles are persisted to the `candles` hypertable |
| `order.placed` | **Yes** | Every order submission must be traceable |
| `order.filled` | **Yes** | Every execution must be traceable |
| `order.partial` | **Yes** | Partial fills affect position tracking |
| `order.rejected` | **Yes** | Rejections indicate issues that need investigation |
| `order.cancelled` | **Yes** | Cancellations must be tracked with reason |
| `position.opened` | **Yes** | Position entry is a key trading event |
| `position.closed` | **Yes** | Position exit with P&L is essential |
| `position.updated` | No | Too frequent during active trading; positions are tracked in real-time |
| `strategy.started` | **Yes** | Strategy lifecycle tracking |
| `strategy.stopped` | **Yes** | Strategy lifecycle tracking with exit reason |
| `strategy.signal` | **Yes** | Every signal must be traceable to verify strategy behavior |
| `strategy.error` | **Yes** | Errors need investigation |
| `risk.alert` | **Yes** | Risk events are critical for compliance |
| `risk.killswitch` | **Yes** | Emergency actions must always be logged |
| `connection.status` | **Yes** | Connection reliability tracking |
| `data.fetch.*` | No | Operational events; not business-critical |

### 6.2 Audit Log Table Schema

```sql
CREATE TABLE audit_log (
  id            BIGSERIAL PRIMARY KEY,
  event_type    VARCHAR(50)    NOT NULL,     -- e.g., 'order.placed', 'risk.killswitch'
  payload       JSONB          NOT NULL,     -- Full event payload as JSON
  strategy_id   INTEGER,                      -- For strategy-related events (denormalized for fast filtering)
  mode          VARCHAR(10),                  -- 'live' | 'paper' (denormalized)
  severity      VARCHAR(10)    DEFAULT 'info', -- 'info', 'warning', 'error', 'critical'
  timestamp     TIMESTAMPTZ    NOT NULL DEFAULT NOW(),

  -- Indexes for common query patterns
  CONSTRAINT audit_log_event_type_check CHECK (event_type IN (
    'order.placed', 'order.filled', 'order.partial', 'order.rejected', 'order.cancelled',
    'position.opened', 'position.closed',
    'strategy.started', 'strategy.stopped', 'strategy.signal', 'strategy.error',
    'risk.alert', 'risk.killswitch',
    'connection.status'
  ))
);

CREATE INDEX idx_audit_log_event_type ON audit_log (event_type, timestamp DESC);
CREATE INDEX idx_audit_log_strategy ON audit_log (strategy_id, timestamp DESC) WHERE strategy_id IS NOT NULL;
CREATE INDEX idx_audit_log_severity ON audit_log (severity, timestamp DESC) WHERE severity IN ('error', 'critical');
```

### 6.3 Audit Logger Handler

```typescript
// Register audit logging handlers for all audited events
const AUDITED_EVENTS: EventType[] = [
  'order.placed', 'order.filled', 'order.partial', 'order.rejected', 'order.cancelled',
  'position.opened', 'position.closed',
  'strategy.started', 'strategy.stopped', 'strategy.signal', 'strategy.error',
  'risk.alert', 'risk.killswitch',
  'connection.status',
];

function registerAuditLoggers(eventBus: TradingEventBus): void {
  for (const eventType of AUDITED_EVENTS) {
    eventBus.on(eventType, async (payload: any) => {
      try {
        await db.insert(auditLog).values({
          eventType,
          payload: JSON.stringify(payload),
          strategyId: payload.strategyId ?? null,
          mode: payload.mode ?? payload.order?.mode ?? null,
          severity: getSeverity(eventType, payload),
          timestamp: new Date(),
        });
      } catch (error) {
        // Audit logging failure must never crash the application
        console.error(`Failed to write audit log for ${eventType}:`, error);
      }
    });
  }
}

function getSeverity(eventType: string, payload: any): string {
  if (eventType === 'risk.killswitch') return 'critical';
  if (eventType === 'risk.alert' && payload.breached) return 'critical';
  if (eventType === 'risk.alert') return 'warning';
  if (eventType === 'strategy.error') return payload.severity || 'error';
  if (eventType === 'order.rejected') return 'warning';
  if (eventType.startsWith('connection.') && payload.status === 'disconnected') return 'warning';
  return 'info';
}
```

---

## 7. Testing Strategy

### 7.1 Unit Testing the Event Bus

```typescript
import { describe, test, expect, beforeEach } from 'bun:test';
import { TradingEventBus } from '@/lib/event-bus';

describe('TradingEventBus', () => {
  let bus: TradingEventBus;

  beforeEach(() => {
    bus = new TradingEventBus();
  });

  test('emits events to registered handlers', () => {
    const received: TickPayload[] = [];
    bus.on('tick', (tick) => received.push(tick));

    bus.emit('tick', { token: 256265, ltp: 22450.50, receivedAt: new Date() });

    expect(received).toHaveLength(1);
    expect(received[0].token).toBe(256265);
  });

  test('handler errors do not propagate', () => {
    const received: TickPayload[] = [];

    // First handler throws
    bus.on('tick', () => { throw new Error('Handler error'); });
    // Second handler should still execute
    bus.on('tick', (tick) => received.push(tick));

    bus.emit('tick', { token: 256265, ltp: 22450.50, receivedAt: new Date() });

    expect(received).toHaveLength(1); // Second handler still ran
  });

  test('once handler fires only once', () => {
    let callCount = 0;
    bus.once('order.filled', () => { callCount++; });

    bus.emit('order.filled', { /* payload */ } as any);
    bus.emit('order.filled', { /* payload */ } as any);

    expect(callCount).toBe(1);
  });

  test('off removes handler', () => {
    let callCount = 0;
    const handler = () => { callCount++; };

    bus.on('tick', handler);
    bus.emit('tick', { token: 256265, ltp: 100, receivedAt: new Date() });
    expect(callCount).toBe(1);

    bus.off('tick', handler);
    bus.emit('tick', { token: 256265, ltp: 101, receivedAt: new Date() });
    expect(callCount).toBe(1); // No additional calls
  });
});
```

### 7.2 Integration Testing with Mock Event Bus

```typescript
// For integration tests, modules can be tested with a real event bus
// but mock external dependencies

describe('CandleAggregator', () => {
  test('emits candle.new on minute boundary', () => {
    const bus = new TradingEventBus();
    const aggregator = new CandleAggregator(bus);
    const candles: CandleNewPayload[] = [];

    bus.on('candle.new', (c) => candles.push(c));

    // Simulate ticks spanning a minute boundary
    aggregator.onTick({ token: 256265, ltp: 100, receivedAt: new Date('2025-01-15T09:15:00') });
    aggregator.onTick({ token: 256265, ltp: 102, receivedAt: new Date('2025-01-15T09:15:30') });
    aggregator.onTick({ token: 256265, ltp: 101, receivedAt: new Date('2025-01-15T09:16:00') }); // New minute

    expect(candles).toHaveLength(1);
    expect(candles[0].candle.open).toBe(100);
    expect(candles[0].candle.high).toBe(102);
    expect(candles[0].candle.close).toBe(102);
  });
});
```

---

## Summary

| Aspect | Design Decision | Rationale |
|---|---|---|
| **Implementation** | Node.js EventEmitter with TypeScript generics | Zero-overhead in-process delivery, type-safe contracts |
| **Instance** | Singleton | All modules share one bus, consistent event routing |
| **Error handling** | Catch-and-log within handlers | One failing handler cannot crash the system or block others |
| **High-frequency events** | Pass by reference, no serialization | Tick events (5,000+/sec) must have < 0.1ms overhead |
| **Audit logging** | Selective persistence for critical events | Orders, positions, signals, and risk events are persisted; ticks are not |
| **Ordering** | FIFO within event type, no cross-type guarantee | Matches EventEmitter semantics; sufficient for single-process architecture |
| **Backpressure** | None (fire-and-forget) | Async handlers manage their own I/O timing; event bus never blocks |
| **Testing** | Real event bus with mock consumers/producers | No need to mock the bus itself; test event flows end-to-end |

---

> **Related documents:**
> - [01-websocket-infrastructure.md](./01-websocket-infrastructure.md) -- WebSocket layer that produces tick events and relays events to the frontend
> - [02-tech-stack-architecture.md](../00-OVERVIEW/02-tech-stack-architecture.md) -- Overall system architecture showing the event bus in context
> - [02-timescaledb-hypertables.md](../16-DATABASE/02-timescaledb-hypertables.md) -- Database layer where audited events and candles are persisted
