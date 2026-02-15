-- Widen instrument_token and exchange_token columns from INTEGER to BIGINT
-- Zerodha NFO instrument tokens can exceed 2^31 (e.g. ZYDUSLIFE FUT = 3.6B)

ALTER TABLE instruments ALTER COLUMN instrument_token TYPE BIGINT;
ALTER TABLE instruments ALTER COLUMN exchange_token TYPE BIGINT;
ALTER TABLE candles ALTER COLUMN instrument_token TYPE BIGINT;
ALTER TABLE data_fetch_jobs ALTER COLUMN instrument_token TYPE BIGINT;
