-- ML Models table
CREATE TABLE IF NOT EXISTS ml_models (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER REFERENCES strategies(id) ON DELETE SET NULL,
  name VARCHAR(200) NOT NULL,
  model_type VARCHAR(30) NOT NULL,
  status fetch_status_enum DEFAULT 'pending',
  instrument_token BIGINT NOT NULL,
  tradingsymbol VARCHAR(100),
  start_date VARCHAR(20) NOT NULL,
  end_date VARCHAR(20) NOT NULL,
  candle_interval candle_interval_enum DEFAULT '5m',
  target_bars INTEGER DEFAULT 5,
  target_threshold NUMERIC(8,6) DEFAULT 0.001,
  model_path TEXT,
  training_bars INTEGER,
  metrics JSONB,
  feature_importance JSONB,
  walk_forward_results JSONB,
  class_distribution JSONB,
  config JSONB,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ml_models_strategy ON ml_models(strategy_id, created_at);

-- ML Signals table (pre-computed predictions)
CREATE TABLE IF NOT EXISTS ml_signals (
  id SERIAL PRIMARY KEY,
  model_id INTEGER NOT NULL REFERENCES ml_models(id) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ NOT NULL,
  signal VARCHAR(10) NOT NULL,
  probability NUMERIC(6,4) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ml_signals_model ON ml_signals(model_id, timestamp);
