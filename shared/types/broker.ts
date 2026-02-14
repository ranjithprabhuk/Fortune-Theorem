export type BrokerName = 'zerodha' | 'flattrade'

/** Broker connection status */
export interface BrokerStatus {
  broker: BrokerName
  connected: boolean
  tokenValid: boolean
  lastCheckedAt: string | null
  error: string | null
}

/** Auth token metadata (never expose the actual token) */
export interface AuthTokenInfo {
  id: number
  broker: BrokerName
  isValid: boolean
  createdAt: string
  expiresAt: string | null
  lastUsedAt: string | null
}
