-- Strategy Optimizer: parameter optimization jobs and results
CREATE TABLE IF NOT EXISTS optimizations (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
  status fetch_status_enum DEFAULT 'pending',
  search_method VARCHAR(20) NOT NULL,
  fitness_function VARCHAR(20) NOT NULL,
  parameter_ranges JSONB NOT NULL,
  instrument_token BIGINT NOT NULL,
  tradingsymbol VARCHAR(100),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  candle_interval candle_interval_enum DEFAULT '1m',
  initial_capital NUMERIC(14,2) DEFAULT '100000',
  slippage_bps NUMERIC(6,2) DEFAULT '5',
  total_combinations INTEGER DEFAULT 0,
  completed_combinations INTEGER DEFAULT 0,
  progress INTEGER DEFAULT 0,
  results JSONB,
  best_params JSONB,
  best_metrics JSONB,
  walk_forward_config JSONB,
  walk_forward_results JSONB,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_optimizations_strategy ON optimizations(strategy_id, created_at);
