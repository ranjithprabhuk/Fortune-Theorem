import type { IMarketDataProvider, ITradingProvider } from './types'
import { brokerEventBus, type ConnectionEvent } from './event-bus'
import { log } from '../../utils/logger'

export interface ComponentStatus {
  healthy: boolean
  message: string
  lastHealthyAt?: Date
}

export interface SystemStatus {
  ready: boolean
  components: {
    zerodhaAuth: ComponentStatus
    zerodhaWebSocket: ComponentStatus
    flattradeAuth: ComponentStatus
    database: ComponentStatus
  }
  checkedAt: Date
}

export class BrokerConnectionManager {
  private marketData: IMarketDataProvider | null = null
  private trading: ITradingProvider | null = null
  private dbHealthCheck: (() => Promise<boolean>) | null = null
  private healthCheckInterval: ReturnType<typeof setInterval> | null = null

  private lastStatus: SystemStatus | null = null

  registerMarketDataProvider(provider: IMarketDataProvider): void {
    this.marketData = provider
  }

  registerTradingProvider(provider: ITradingProvider): void {
    this.trading = provider
  }

  registerDatabaseHealthCheck(check: () => Promise<boolean>): void {
    this.dbHealthCheck = check
  }

  getMarketDataProvider(): IMarketDataProvider | null {
    return this.marketData
  }

  getTradingProvider(): ITradingProvider | null {
    return this.trading
  }

  async getSystemStatus(): Promise<SystemStatus> {
    const zerodhaStatus = this.marketData?.getConnectionStatus()
    const flattradeStatus = this.trading?.getConnectionStatus()

    let dbHealthy = false
    try {
      dbHealthy = this.dbHealthCheck ? await this.dbHealthCheck() : false
    } catch {
      dbHealthy = false
    }

    const status: SystemStatus = {
      ready: false,
      components: {
        zerodhaAuth: {
          healthy: zerodhaStatus?.authenticated ?? false,
          message: zerodhaStatus?.authenticated ? 'Authenticated' : 'Not authenticated',
          lastHealthyAt: zerodhaStatus?.lastApiCallAt,
        },
        zerodhaWebSocket: {
          healthy: zerodhaStatus?.websocketConnected ?? false,
          message: zerodhaStatus?.websocketConnected ? 'Connected' : 'Disconnected',
          lastHealthyAt: zerodhaStatus?.lastTickAt,
        },
        flattradeAuth: {
          healthy: flattradeStatus?.authenticated ?? false,
          message: flattradeStatus?.authenticated ? 'Authenticated' : 'Not authenticated',
          lastHealthyAt: flattradeStatus?.lastApiCallAt,
        },
        database: {
          healthy: dbHealthy,
          message: dbHealthy ? 'Connected' : 'Disconnected',
        },
      },
      checkedAt: new Date(),
    }

    status.ready =
      status.components.zerodhaAuth.healthy &&
      status.components.zerodhaWebSocket.healthy &&
      status.components.flattradeAuth.healthy &&
      status.components.database.healthy

    // Emit connection events for any status changes
    this.emitStatusChanges(status)
    this.lastStatus = status

    return status
  }

  isSystemReady(): boolean {
    return this.lastStatus?.ready ?? false
  }

  /** Start periodic health checks */
  startHealthChecks(intervalMs: number = 5 * 60 * 1000): void {
    this.stopHealthChecks()
    this.healthCheckInterval = setInterval(async () => {
      try {
        await this.getSystemStatus()
      } catch (err: any) {
        log.error(`Health check failed: ${err?.message ?? err}`)
      }
    }, intervalMs)
    // Run an initial check
    this.getSystemStatus().catch(() => {})
  }

  stopHealthChecks(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval)
      this.healthCheckInterval = null
    }
  }

  private emitStatusChanges(newStatus: SystemStatus): void {
    if (!this.lastStatus) return

    const components = [
      { key: 'zerodhaAuth', component: 'zerodha_auth' },
      { key: 'zerodhaWebSocket', component: 'zerodha_ws' },
      { key: 'flattradeAuth', component: 'flattrade_auth' },
      { key: 'database', component: 'database' },
    ] as const

    for (const { key, component } of components) {
      const oldHealthy = this.lastStatus.components[key].healthy
      const newHealthy = newStatus.components[key].healthy

      if (oldHealthy !== newHealthy) {
        const event: ConnectionEvent = {
          type: 'connection:status',
          component,
          status: newHealthy ? 'connected' : 'disconnected',
          message: newStatus.components[key].message,
          changedAt: new Date(),
        }
        brokerEventBus.emit(event)
        log.info(`[ConnectionManager] ${component}: ${event.status} - ${event.message}`)
      }
    }
  }
}

/** Singleton connection manager */
export const connectionManager = new BrokerConnectionManager()
