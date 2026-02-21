-- Add fyers_symbol column to instruments for Fyers API integration
ALTER TABLE instruments ADD COLUMN IF NOT EXISTS fyers_symbol VARCHAR(100);
