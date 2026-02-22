-- Add target/stoploss price columns to positions for auto-exit monitoring
ALTER TABLE positions ADD COLUMN IF NOT EXISTS target_price NUMERIC(12,2);
ALTER TABLE positions ADD COLUMN IF NOT EXISTS stoploss_price NUMERIC(12,2);
