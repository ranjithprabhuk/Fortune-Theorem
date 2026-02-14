import postgres from 'postgres'

const connectionString = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/fortune_theorem'

async function seed() {
  const sql = postgres(connectionString, { max: 1 })

  try {
    console.log('Seeding default settings...')

    await sql`
      INSERT INTO settings (key, value) VALUES
        ('trading.default_exchange', '"NSE"'),
        ('trading.default_product', '"MIS"'),
        ('trading.commission_model', '{"brokerage_per_order":20,"stt_delivery_pct":0.1,"stt_intraday_pct":0.025,"stt_futures_pct":0.02,"stt_options_sell_pct":0.125,"exchange_txn_pct":0.00325,"sebi_charges_pct":0.0001,"stamp_duty_buy_pct":0.003,"gst_pct":18}'),
        ('trading.slippage_bps', '5'),
        ('risk.max_daily_loss', '5000'),
        ('risk.max_capital_per_trade', '50000'),
        ('risk.max_open_positions', '5'),
        ('notifications.sound_enabled', 'true'),
        ('notifications.desktop_enabled', 'true'),
        ('theme.mode', '"dark"'),
        ('zerodha.user_id', '""'),
        ('flattrade.client_id', '""'),
        ('flattrade.api_key', '""')
      ON CONFLICT (key) DO NOTHING
    `

    console.log('Seeding default watchlist...')

    await sql`
      INSERT INTO watchlists (name, sort_order)
      SELECT 'Default', 0
      WHERE NOT EXISTS (SELECT 1 FROM watchlists WHERE name = 'Default')
    `

    console.log('Seed complete.')
  } catch (error) {
    console.error('Seed failed:', error)
    process.exit(1)
  } finally {
    await sql.end()
  }
}

seed()
