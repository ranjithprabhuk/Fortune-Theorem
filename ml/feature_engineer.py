"""
Feature Engineering for NIFTY/BANKNIFTY OHLCV Data

Reads JSON from stdin: { candles: [{timestamp, open, high, low, close, volume}], config: {...} }
Writes JSON to stdout: { features: [...], featureNames: [...], timestamps: [...] }

Generates ~30 features across categories:
  Technical, Price Action, Volume, Volatility Regime, Time
"""

import sys
import json
import math
import numpy as np
import pandas as pd


def compute_features(df: pd.DataFrame) -> pd.DataFrame:
    """Generate feature columns from OHLCV DataFrame."""
    c = df["close"].values
    h = df["high"].values
    l = df["low"].values  # noqa: E741
    o = df["open"].values
    v = df["volume"].values.astype(float)

    feats = pd.DataFrame(index=df.index)

    # ── Technical Indicators ──────────────────────────────────────
    feats["rsi_14"] = _rsi(c, 14)
    macd_line, macd_signal, macd_hist = _macd(c, 12, 26, 9)
    feats["macd_histogram"] = macd_hist
    feats["macd_signal_dist"] = macd_line - macd_signal

    bb_upper, bb_mid, bb_lower = _bollinger(c, 20, 2)
    feats["bb_width"] = (bb_upper - bb_lower) / np.where(bb_mid == 0, 1, bb_mid)
    feats["bb_position"] = (c - bb_lower) / np.where(bb_upper == bb_lower, 1, bb_upper - bb_lower)

    atr = _atr(h, l, c, 14)
    feats["atr_ratio"] = atr / np.where(c == 0, 1, c)

    ema20 = _ema(c, 20)
    ema50 = _ema(c, 50)
    feats["ema_20_50_ratio"] = ema20 / np.where(ema50 == 0, 1, ema50)

    stoch_k, stoch_d = _stochastic(h, l, c, 14, 3)
    feats["stoch_k"] = stoch_k
    feats["stoch_d"] = stoch_d

    # ── Price Action ──────────────────────────────────────────────
    feats["return_1"] = _pct_change(c, 1)
    feats["return_5"] = _pct_change(c, 5)
    feats["return_10"] = _pct_change(c, 10)

    body = np.abs(c - o)
    candle_range = h - l
    feats["body_ratio"] = body / np.where(candle_range == 0, 1, candle_range)

    feats["gap_pct"] = np.zeros(len(c))
    feats["gap_pct"][1:] = (o[1:] - c[:-1]) / np.where(c[:-1] == 0, 1, c[:-1])

    feats["range_pct"] = candle_range / np.where(c == 0, 1, c)

    feats["hh_count_10"] = _rolling_hh_count(h, 10)
    feats["ll_count_10"] = _rolling_ll_count(l, 10)

    # ── Volume ────────────────────────────────────────────────────
    vol_sma20 = _sma(v, 20)
    feats["volume_ratio"] = v / np.where(vol_sma20 == 0, 1, vol_sma20)

    obv = _obv(c, v)
    feats["obv_slope_5"] = _slope(obv, 5)

    feats["volume_momentum_3"] = _pct_change(v, 3)

    # ── Volatility Regime ─────────────────────────────────────────
    feats["atr_percentile_50"] = _rolling_percentile(atr, 50)
    feats["realized_vol_20"] = _realized_volatility(c, 20)

    # ── Time Features (cyclical encoding) ─────────────────────────
    if "timestamp" in df.columns:
        ts = pd.to_datetime(df["timestamp"])
        hour = ts.dt.hour + ts.dt.minute / 60.0
        feats["hour_sin"] = np.sin(2 * math.pi * hour / 24)
        feats["hour_cos"] = np.cos(2 * math.pi * hour / 24)
        feats["day_of_week"] = ts.dt.dayofweek
        # Minutes to market close (15:30 IST)
        minutes_in_day = ts.dt.hour * 60 + ts.dt.minute
        feats["minutes_to_close"] = np.clip(930 - minutes_in_day, 0, 930)  # 15:30 = 930 min
    else:
        feats["hour_sin"] = 0
        feats["hour_cos"] = 0
        feats["day_of_week"] = 0
        feats["minutes_to_close"] = 0

    return feats


# ── Helper Functions ──────────────────────────────────────────────


def _sma(arr, period):
    out = np.full(len(arr), np.nan)
    if len(arr) < period:
        return out
    cumsum = np.cumsum(arr)
    cumsum[period:] = cumsum[period:] - cumsum[:-period]
    out[period - 1 :] = cumsum[period - 1 :] / period
    return out


def _ema(arr, period):
    out = np.full(len(arr), np.nan)
    if len(arr) < period:
        return out
    k = 2.0 / (period + 1)
    out[period - 1] = np.mean(arr[:period])
    for i in range(period, len(arr)):
        out[i] = arr[i] * k + out[i - 1] * (1 - k)
    return out


def _rsi(closes, period=14):
    out = np.full(len(closes), np.nan)
    if len(closes) < period + 1:
        return out
    delta = np.diff(closes)
    gains = np.where(delta > 0, delta, 0.0)
    losses = np.where(delta < 0, -delta, 0.0)
    avg_gain = np.mean(gains[:period])
    avg_loss = np.mean(losses[:period])
    if avg_loss == 0:
        out[period] = 100.0
    else:
        out[period] = 100 - 100 / (1 + avg_gain / avg_loss)
    for i in range(period, len(delta)):
        avg_gain = (avg_gain * (period - 1) + gains[i]) / period
        avg_loss = (avg_loss * (period - 1) + losses[i]) / period
        if avg_loss == 0:
            out[i + 1] = 100.0
        else:
            out[i + 1] = 100 - 100 / (1 + avg_gain / avg_loss)
    return out


def _macd(closes, fast=12, slow=26, signal=9):
    ema_fast = _ema(closes, fast)
    ema_slow = _ema(closes, slow)
    macd_line = ema_fast - ema_slow
    macd_signal = _ema(macd_line[~np.isnan(macd_line)], signal)
    # Pad signal to match length
    padded_signal = np.full(len(closes), np.nan)
    offset = len(closes) - len(macd_signal)
    padded_signal[offset:] = macd_signal
    histogram = macd_line - padded_signal
    return macd_line, padded_signal, histogram


def _bollinger(closes, period=20, mult=2):
    mid = _sma(closes, period)
    std = np.full(len(closes), np.nan)
    for i in range(period - 1, len(closes)):
        std[i] = np.std(closes[i - period + 1 : i + 1], ddof=0)
    upper = mid + mult * std
    lower = mid - mult * std
    return upper, mid, lower


def _atr(highs, lows, closes, period=14):
    tr = np.zeros(len(closes))
    tr[0] = highs[0] - lows[0]
    for i in range(1, len(closes)):
        tr[i] = max(highs[i] - lows[i], abs(highs[i] - closes[i - 1]), abs(lows[i] - closes[i - 1]))
    out = np.full(len(closes), np.nan)
    if len(closes) < period:
        return out
    out[period - 1] = np.mean(tr[:period])
    for i in range(period, len(closes)):
        out[i] = (out[i - 1] * (period - 1) + tr[i]) / period
    return out


def _stochastic(highs, lows, closes, k_period=14, d_period=3):
    k = np.full(len(closes), np.nan)
    for i in range(k_period - 1, len(closes)):
        hh = np.max(highs[i - k_period + 1 : i + 1])
        ll = np.min(lows[i - k_period + 1 : i + 1])
        if hh == ll:
            k[i] = 50.0
        else:
            k[i] = 100 * (closes[i] - ll) / (hh - ll)
    d = _sma(k[~np.isnan(k)], d_period)
    padded_d = np.full(len(closes), np.nan)
    offset = len(closes) - len(d)
    padded_d[offset:] = d
    return k, padded_d


def _pct_change(arr, period):
    out = np.full(len(arr), np.nan)
    if len(arr) <= period:
        return out
    prev = arr[:-period] if period > 0 else arr
    out[period:] = (arr[period:] - prev) / np.where(prev == 0, 1, prev)
    return out


def _obv(closes, volumes):
    out = np.zeros(len(closes))
    for i in range(1, len(closes)):
        if closes[i] > closes[i - 1]:
            out[i] = out[i - 1] + volumes[i]
        elif closes[i] < closes[i - 1]:
            out[i] = out[i - 1] - volumes[i]
        else:
            out[i] = out[i - 1]
    return out


def _slope(arr, period):
    out = np.full(len(arr), np.nan)
    for i in range(period, len(arr)):
        segment = arr[i - period : i + 1]
        if np.all(np.isnan(segment)):
            continue
        valid = segment[~np.isnan(segment)]
        if len(valid) < 2:
            continue
        x = np.arange(len(valid))
        out[i] = np.polyfit(x, valid, 1)[0]
    return out


def _rolling_hh_count(highs, period):
    out = np.zeros(len(highs))
    for i in range(1, len(highs)):
        window = min(i, period)
        count = 0
        for j in range(1, window + 1):
            if i - j >= 0 and highs[i - j + 1] > highs[i - j]:
                count += 1
        out[i] = count
    return out


def _rolling_ll_count(lows, period):
    out = np.zeros(len(lows))
    for i in range(1, len(lows)):
        window = min(i, period)
        count = 0
        for j in range(1, window + 1):
            if i - j >= 0 and lows[i - j + 1] < lows[i - j]:
                count += 1
        out[i] = count
    return out


def _rolling_percentile(arr, window):
    out = np.full(len(arr), np.nan)
    for i in range(window, len(arr)):
        segment = arr[i - window : i + 1]
        valid = segment[~np.isnan(segment)]
        if len(valid) < 2:
            continue
        rank = np.sum(valid <= arr[i]) / len(valid)
        out[i] = rank
    return out


def _realized_volatility(closes, period):
    returns = np.full(len(closes), np.nan)
    returns[1:] = np.log(closes[1:] / np.where(closes[:-1] == 0, 1, closes[:-1]))
    out = np.full(len(closes), np.nan)
    for i in range(period, len(closes)):
        segment = returns[i - period + 1 : i + 1]
        valid = segment[~np.isnan(segment)]
        if len(valid) > 1:
            out[i] = np.std(valid, ddof=1) * np.sqrt(252)  # Annualized
    return out


def main():
    raw = sys.stdin.read()
    data = json.loads(raw)

    candles = data["candles"]
    df = pd.DataFrame(candles)

    for col in ["open", "high", "low", "close", "volume"]:
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0)

    feats = compute_features(df)

    # Drop rows with all NaN features (warmup period)
    valid_mask = ~feats.isna().all(axis=1)
    feats_clean = feats[valid_mask].fillna(0)

    result = {
        "features": feats_clean.values.tolist(),
        "featureNames": feats_clean.columns.tolist(),
        "timestamps": df.loc[valid_mask, "timestamp"].tolist() if "timestamp" in df.columns else [],
        "totalBars": len(df),
        "validBars": int(valid_mask.sum()),
        "droppedBars": int((~valid_mask).sum()),
    }

    json.dump(result, sys.stdout)


if __name__ == "__main__":
    main()
