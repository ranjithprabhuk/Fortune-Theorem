-- Add Fyers-specific candle intervals to the enum
-- Seconds: 5s, 10s, 15s, 30s, 45s
-- Minutes: 2m, 20m
-- Hours: 2h, 4h

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = '5s' AND enumtypid = 'candle_interval_enum'::regtype) THEN
    ALTER TYPE candle_interval_enum ADD VALUE '5s';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = '10s' AND enumtypid = 'candle_interval_enum'::regtype) THEN
    ALTER TYPE candle_interval_enum ADD VALUE '10s';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = '15s' AND enumtypid = 'candle_interval_enum'::regtype) THEN
    ALTER TYPE candle_interval_enum ADD VALUE '15s';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = '30s' AND enumtypid = 'candle_interval_enum'::regtype) THEN
    ALTER TYPE candle_interval_enum ADD VALUE '30s';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = '45s' AND enumtypid = 'candle_interval_enum'::regtype) THEN
    ALTER TYPE candle_interval_enum ADD VALUE '45s';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = '2m' AND enumtypid = 'candle_interval_enum'::regtype) THEN
    ALTER TYPE candle_interval_enum ADD VALUE '2m';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = '20m' AND enumtypid = 'candle_interval_enum'::regtype) THEN
    ALTER TYPE candle_interval_enum ADD VALUE '20m';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = '2h' AND enumtypid = 'candle_interval_enum'::regtype) THEN
    ALTER TYPE candle_interval_enum ADD VALUE '2h';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = '4h' AND enumtypid = 'candle_interval_enum'::regtype) THEN
    ALTER TYPE candle_interval_enum ADD VALUE '4h';
  END IF;
END $$;
