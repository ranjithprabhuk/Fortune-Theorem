-- Widen instrument_token and exchange_token columns from INTEGER to BIGINT
-- Zerodha NFO instrument tokens can exceed 2^31 (e.g. ZYDUSLIFE FUT = 3.6B)
-- Idempotent: checks column type before altering
--
-- For the candles hypertable we must:
--   1. Drop continuous aggregates (views reference the column)
--   2. Remove compression policy & decompress chunks
--   3. Disable compression, alter column, re-enable compression
--   4. Recreate continuous aggregates & refresh policies

-- ============================================================
-- Regular tables (idempotent)
-- ============================================================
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

-- ============================================================
-- Candles hypertable — skip everything if already BIGINT
-- ============================================================

-- Guard: exit early if already done
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'candles' AND column_name = 'instrument_token' AND data_type = 'integer'
  ) THEN
    RAISE NOTICE 'candles.instrument_token already BIGINT, skipping';
    RETURN;
  END IF;

  -- Step 1: Drop continuous aggregates (policies are dropped automatically)
  DROP MATERIALIZED VIEW IF EXISTS candles_1d CASCADE;
  DROP MATERIALIZED VIEW IF EXISTS candles_1h CASCADE;
  DROP MATERIALIZED VIEW IF EXISTS candles_15m CASCADE;
  DROP MATERIALIZED VIEW IF EXISTS candles_5m CASCADE;

  -- Step 2: Remove compression policy
  PERFORM remove_compression_policy('candles', if_exists => true);
END $$;

-- Step 3: Decompress all compressed chunks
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

-- Step 4: Disable compression, alter column, re-enable compression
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

-- ============================================================
-- Step 5: Recreate continuous aggregates
-- ============================================================

-- Only recreate if they were dropped (i.e. they don't exist)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM timescaledb_information.continuous_aggregates WHERE view_name = 'candles_5m') THEN
    RAISE NOTICE 'Continuous aggregates already exist, skipping recreation';
    RETURN;
  END IF;

  -- 5-minute candles
  CREATE MATERIALIZED VIEW candles_5m
  WITH (timescaledb.continuous) AS
  SELECT
    instrument_token,
    time_bucket('5 minutes', timestamp) AS timestamp,
    first(open, timestamp) AS open,
    max(high) AS high,
    min(low) AS low,
    last(close, timestamp) AS close,
    sum(volume) AS volume,
    last(oi, timestamp) AS oi
  FROM candles
  WHERE interval = '1m'
  GROUP BY instrument_token, time_bucket('5 minutes', timestamp)
  WITH NO DATA;

  -- 15-minute candles
  CREATE MATERIALIZED VIEW candles_15m
  WITH (timescaledb.continuous) AS
  SELECT
    instrument_token,
    time_bucket('15 minutes', timestamp) AS timestamp,
    first(open, timestamp) AS open,
    max(high) AS high,
    min(low) AS low,
    last(close, timestamp) AS close,
    sum(volume) AS volume,
    last(oi, timestamp) AS oi
  FROM candles
  WHERE interval = '1m'
  GROUP BY instrument_token, time_bucket('15 minutes', timestamp)
  WITH NO DATA;

  -- 1-hour candles
  CREATE MATERIALIZED VIEW candles_1h
  WITH (timescaledb.continuous) AS
  SELECT
    instrument_token,
    time_bucket('1 hour', timestamp) AS timestamp,
    first(open, timestamp) AS open,
    max(high) AS high,
    min(low) AS low,
    last(close, timestamp) AS close,
    sum(volume) AS volume,
    last(oi, timestamp) AS oi
  FROM candles
  WHERE interval = '1m'
  GROUP BY instrument_token, time_bucket('1 hour', timestamp)
  WITH NO DATA;

  -- Daily candles
  CREATE MATERIALIZED VIEW candles_1d
  WITH (timescaledb.continuous) AS
  SELECT
    instrument_token,
    time_bucket('1 day', timestamp) AS timestamp,
    first(open, timestamp) AS open,
    max(high) AS high,
    min(low) AS low,
    last(close, timestamp) AS close,
    sum(volume) AS volume,
    last(oi, timestamp) AS oi
  FROM candles
  WHERE interval = '1m'
  GROUP BY instrument_token, time_bucket('1 day', timestamp)
  WITH NO DATA;

  -- Refresh policies
  PERFORM add_continuous_aggregate_policy('candles_5m',
    start_offset => INTERVAL '1 day',
    end_offset => INTERVAL '5 minutes',
    schedule_interval => INTERVAL '5 minutes'
  );

  PERFORM add_continuous_aggregate_policy('candles_15m',
    start_offset => INTERVAL '2 days',
    end_offset => INTERVAL '15 minutes',
    schedule_interval => INTERVAL '15 minutes'
  );

  PERFORM add_continuous_aggregate_policy('candles_1h',
    start_offset => INTERVAL '3 days',
    end_offset => INTERVAL '1 hour',
    schedule_interval => INTERVAL '1 hour'
  );

  PERFORM add_continuous_aggregate_policy('candles_1d',
    start_offset => INTERVAL '7 days',
    end_offset => INTERVAL '1 day',
    schedule_interval => INTERVAL '1 day'
  );
END $$;
