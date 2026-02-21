-- Widen instrument_token and exchange_token columns from INTEGER to BIGINT
-- Zerodha NFO instrument tokens can exceed 2^31 (e.g. ZYDUSLIFE FUT = 3.6B)
-- Idempotent: checks column type before altering

-- Regular tables
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'instruments' AND column_name = 'instrument_token' AND data_type = 'integer'
  ) THEN
    ALTER TABLE instruments ALTER COLUMN instrument_token TYPE BIGINT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'instruments' AND column_name = 'exchange_token' AND data_type = 'integer'
  ) THEN
    ALTER TABLE instruments ALTER COLUMN exchange_token TYPE BIGINT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'data_fetch_jobs' AND column_name = 'instrument_token' AND data_type = 'integer'
  ) THEN
    ALTER TABLE data_fetch_jobs ALTER COLUMN instrument_token TYPE BIGINT;
  END IF;
END $$;

-- Hypertable (candles): decompress → disable compression → alter → re-enable
-- Step 1: Remove compression policy
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'candles' AND column_name = 'instrument_token' AND data_type = 'integer'
  ) THEN
    RAISE NOTICE 'candles.instrument_token already BIGINT, skipping';
    RETURN;
  END IF;

  PERFORM remove_compression_policy('candles', if_exists => true);
END $$;

-- Step 2: Decompress all compressed chunks
DO $$
DECLARE
  chunk REGCLASS;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'candles' AND column_name = 'instrument_token' AND data_type = 'integer'
  ) THEN
    RETURN;
  END IF;

  FOR chunk IN
    SELECT format('%I.%I', chunk_schema, chunk_name)::regclass
    FROM timescaledb_information.chunks
    WHERE hypertable_name = 'candles'
      AND is_compressed = true
  LOOP
    PERFORM decompress_chunk(chunk);
  END LOOP;
END $$;

-- Step 3: Disable compression, alter column, re-enable compression
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'candles' AND column_name = 'instrument_token' AND data_type = 'integer'
  ) THEN
    RETURN;
  END IF;

  ALTER TABLE candles SET (timescaledb.compress = false);
  ALTER TABLE candles ALTER COLUMN instrument_token TYPE BIGINT;

  ALTER TABLE candles SET (
    timescaledb.compress,
    timescaledb.compress_segmentby = 'instrument_token,interval',
    timescaledb.compress_orderby = 'timestamp DESC'
  );

  PERFORM add_compression_policy('candles', INTERVAL '30 days');
END $$;
