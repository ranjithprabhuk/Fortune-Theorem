import { pgEnum } from 'drizzle-orm/pg-core'

export const exchangeEnum = pgEnum('exchange_enum', ['NSE', 'NFO', 'BSE', 'MCX', 'CDS'])

export const segmentEnum = pgEnum('segment_enum', ['equity', 'futures', 'options'])

export const instrumentTypeEnum = pgEnum('instrument_type_enum', ['EQ', 'FUT', 'CE', 'PE', 'IDX'])

export const orderSideEnum = pgEnum('order_side_enum', ['BUY', 'SELL'])

export const orderTypeEnum = pgEnum('order_type_enum', ['MARKET', 'LIMIT', 'SL-LIMIT', 'SL-MARKET'])

export const productTypeEnum = pgEnum('product_type_enum', ['CNC', 'MIS', 'NRML', 'BO', 'CO'])

export const orderStatusEnum = pgEnum('order_status_enum', [
  'PENDING',
  'OPEN',
  'COMPLETE',
  'CANCELLED',
  'REJECTED',
  'TRIGGER_PENDING',
  'PARTIAL',
])

export const tradeModeEnum = pgEnum('trade_mode_enum', ['backtest', 'paper', 'live'])

export const strategyTypeEnum = pgEnum('strategy_type_enum', ['visual', 'code', 'ai'])

export const strategyStatusEnum = pgEnum('strategy_status_enum', ['draft', 'ready', 'running', 'stopped', 'error'])

export const brokerEnum = pgEnum('broker_enum', ['zerodha', 'flattrade'])

export const fetchStatusEnum = pgEnum('fetch_status_enum', ['pending', 'running', 'completed', 'failed'])

export const candleIntervalEnum = pgEnum('candle_interval_enum', [
  '5s', '10s', '15s', '30s', '45s',
  '1m', '2m', '3m', '5m', '10m', '15m', '20m', '30m',
  '1h', '2h', '4h',
  '1d',
])
