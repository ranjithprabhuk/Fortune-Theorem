import { log } from '../../utils/logger'
import { mapFlattradeError, BrokerApiError } from '../../engine/broker/errors'

const BASE_URL = 'https://piconnect.flattrade.in/PiConnectAPI'

interface FlattradeResponse {
  stat: 'Ok' | 'Not_Ok'
  emsg?: string
  [key: string]: any
}

/**
 * Make a POST request to the Flattrade PiConnect API.
 * All Flattrade endpoints use POST with jData/jKey body encoding.
 */
export async function flattradeRequest<T extends FlattradeResponse>(
  endpoint: string,
  payload: Record<string, any>,
  jKey: string
): Promise<T> {
  const url = `${BASE_URL}/${endpoint}`
  const jData = encodeURIComponent(JSON.stringify(payload))
  const body = `jData=${jData}&jKey=${jKey}`

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body,
  })

  if (!res.ok) {
    throw new BrokerApiError({
      code: res.status >= 500 ? 'SERVER_ERROR' as any : 'NETWORK_ERROR' as any,
      message: `Flattrade HTTP error: ${res.status}`,
      broker: 'flattrade',
      retryable: res.status >= 500,
    })
  }

  const data = await res.json() as T

  if (data.stat === 'Not_Ok') {
    const emsg = data.emsg ?? 'Unknown error'
    throw new BrokerApiError(mapFlattradeError(emsg, data))
  }

  return data
}

/**
 * Make a POST request that returns an array (OrderBook, TradeBook, etc.)
 * Flattrade sometimes returns array directly when stat is Ok
 */
export async function flattradeArrayRequest<T>(
  endpoint: string,
  payload: Record<string, any>,
  jKey: string
): Promise<T[]> {
  const url = `${BASE_URL}/${endpoint}`
  const jData = encodeURIComponent(JSON.stringify(payload))
  const body = `jData=${jData}&jKey=${jKey}`

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body,
  })

  if (!res.ok) {
    throw new BrokerApiError({
      code: res.status >= 500 ? 'SERVER_ERROR' as any : 'NETWORK_ERROR' as any,
      message: `Flattrade HTTP error: ${res.status}`,
      broker: 'flattrade',
      retryable: res.status >= 500,
    })
  }

  const data = await res.json()

  // Array responses come as arrays directly, or wrapped in stat
  if (Array.isArray(data)) return data as T[]

  if (data.stat === 'Not_Ok') {
    const emsg = data.emsg ?? 'Unknown error'
    throw new BrokerApiError(mapFlattradeError(emsg, data))
  }

  // Some endpoints return { stat: "Ok", ... } with data fields
  return [data as T]
}
