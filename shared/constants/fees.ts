/** Indian market fee structure */
export const FEES = {
  /** Brokerage per executed order (INR) */
  brokeragePerOrder: 20,

  /** Securities Transaction Tax rates (as percentage of turnover) */
  stt: {
    deliveryBuy: 0.1,
    deliverySell: 0.1,
    intradaySell: 0.025,
    futuresSell: 0.02,
    optionsSell: 0.125,
  },

  /** Exchange transaction charges (as percentage of turnover) */
  exchangeTxn: {
    nseEquity: 0.00325,
    nseFutures: 0.002,
    nseOptions: 0.053,
  },

  /** SEBI turnover fee (as percentage) */
  sebiCharges: 0.0001,

  /** Stamp duty (as percentage of buy-side turnover) */
  stampDuty: {
    delivery: 0.015,
    intraday: 0.003,
    futures: 0.002,
    options: 0.003,
  },

  /** GST on brokerage + exchange charges (percentage) */
  gst: 18,
} as const
