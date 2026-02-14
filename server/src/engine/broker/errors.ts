export enum BrokerErrorCode {
  AUTH_EXPIRED = 'AUTH_EXPIRED',
  AUTH_FAILED = 'AUTH_FAILED',
  RATE_LIMITED = 'RATE_LIMITED',
  INSUFFICIENT_FUNDS = 'INSUFFICIENT_FUNDS',
  INVALID_SYMBOL = 'INVALID_SYMBOL',
  ORDER_REJECTED = 'ORDER_REJECTED',
  NETWORK_ERROR = 'NETWORK_ERROR',
  SERVER_ERROR = 'SERVER_ERROR',
  MARKET_CLOSED = 'MARKET_CLOSED',
  INVALID_ORDER = 'INVALID_ORDER',
}

export interface BrokerError {
  code: BrokerErrorCode
  message: string
  broker: 'zerodha' | 'flattrade'
  originalError?: unknown
  retryable: boolean
}

export class BrokerApiError extends Error {
  code: BrokerErrorCode
  broker: 'zerodha' | 'flattrade'
  retryable: boolean
  originalError?: unknown

  constructor(err: BrokerError) {
    super(err.message)
    this.name = 'BrokerApiError'
    this.code = err.code
    this.broker = err.broker
    this.retryable = err.retryable
    this.originalError = err.originalError
  }
}

/** Map Zerodha HTTP status to BrokerError */
export function mapZerodhaError(status: number, body: string | undefined, originalError?: unknown): BrokerError {
  switch (status) {
    case 403:
      return { code: BrokerErrorCode.AUTH_EXPIRED, message: 'Zerodha session expired. Please re-authenticate.', broker: 'zerodha', retryable: false, originalError }
    case 429:
      return { code: BrokerErrorCode.RATE_LIMITED, message: 'Zerodha API rate limit exceeded. Retrying...', broker: 'zerodha', retryable: true, originalError }
    case 400:
      if (body?.includes('Invalid') || body?.includes('instrument')) {
        return { code: BrokerErrorCode.INVALID_SYMBOL, message: `Invalid instrument: ${body}`, broker: 'zerodha', retryable: false, originalError }
      }
      return { code: BrokerErrorCode.ORDER_REJECTED, message: `Order rejected: ${body}`, broker: 'zerodha', retryable: false, originalError }
    case 500: case 502: case 503:
      return { code: BrokerErrorCode.SERVER_ERROR, message: 'Zerodha server error. Retrying...', broker: 'zerodha', retryable: true, originalError }
    default:
      return { code: BrokerErrorCode.SERVER_ERROR, message: `Zerodha error (${status}): ${body}`, broker: 'zerodha', retryable: false, originalError }
  }
}

/** Map Flattrade emsg to BrokerError */
export function mapFlattradeError(emsg: string, originalError?: unknown): BrokerError {
  const msg = emsg.toLowerCase()

  if (msg.includes('session') || msg.includes('invalid token') || msg.includes('not logged')) {
    return { code: BrokerErrorCode.AUTH_EXPIRED, message: 'Flattrade session expired. Please re-authenticate.', broker: 'flattrade', retryable: false, originalError }
  }
  if (msg.includes('insufficient') || msg.includes('margin')) {
    return { code: BrokerErrorCode.INSUFFICIENT_FUNDS, message: `Insufficient margin: ${emsg}`, broker: 'flattrade', retryable: false, originalError }
  }
  if (msg.includes('invalid') && (msg.includes('scrip') || msg.includes('symbol'))) {
    return { code: BrokerErrorCode.INVALID_SYMBOL, message: `Symbol not found on Flattrade: ${emsg}`, broker: 'flattrade', retryable: false, originalError }
  }
  if (msg.includes('rejected')) {
    return { code: BrokerErrorCode.ORDER_REJECTED, message: `Order rejected by Flattrade: ${emsg}`, broker: 'flattrade', retryable: false, originalError }
  }
  if (msg.includes('market') && msg.includes('closed')) {
    return { code: BrokerErrorCode.MARKET_CLOSED, message: 'Cannot place order: market is closed.', broker: 'flattrade', retryable: false, originalError }
  }
  if (msg.includes('limit') || msg.includes('freeze')) {
    return { code: BrokerErrorCode.ORDER_REJECTED, message: `Order exceeds exchange limits: ${emsg}`, broker: 'flattrade', retryable: false, originalError }
  }

  return { code: BrokerErrorCode.SERVER_ERROR, message: `Flattrade error: ${emsg}`, broker: 'flattrade', retryable: true, originalError }
}
