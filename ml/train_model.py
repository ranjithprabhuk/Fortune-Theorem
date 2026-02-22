"""
ML Model Training for NIFTY/BANKNIFTY Signal Prediction

Reads JSON from stdin:
{
  features: number[][],       // from feature_engineer
  featureNames: string[],
  timestamps: string[],
  closes: number[],           // close prices aligned with features
  config: {
    modelType: 'xgboost' | 'random_forest',
    targetBars: 5,            // predict N bars ahead
    targetThreshold: 0.001,   // 0.1% move threshold
    walkForwardWindows: 5,
    inSampleRatio: 0.7,
    outputPath: string,       // where to save model pickle
  }
}

Writes JSON to stdout:
{
  modelPath: string,
  modelType: string,
  metrics: { accuracy, precision, recall, f1, auc },
  featureImportance: [{ name, importance }],
  walkForwardResults: [{ window, isAccuracy, oosAccuracy, ... }],
  classDistribution: { buy, sell, neutral },
  trainingBars: number,
}
"""

import sys
import json
import os
import numpy as np
import joblib
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, roc_auc_score
from sklearn.preprocessing import label_binarize

try:
    import xgboost as xgb
    HAS_XGB = True
except Exception:
    HAS_XGB = False


def create_target(closes, target_bars, threshold):
    """Create classification target: +1 (up), -1 (down), 0 (neutral)."""
    n = len(closes)
    targets = np.zeros(n, dtype=int)
    for i in range(n - target_bars):
        future_return = (closes[i + target_bars] - closes[i]) / closes[i] if closes[i] != 0 else 0
        if future_return > threshold:
            targets[i] = 1   # BUY
        elif future_return < -threshold:
            targets[i] = -1  # SELL
        # else 0 = NEUTRAL
    # Last target_bars rows have no valid target
    return targets, n - target_bars


def train_walk_forward(X, y, timestamps, config):
    """Walk-forward time-series cross-validation (NOT random split)."""
    n_windows = config.get("walkForwardWindows", 5)
    is_ratio = config.get("inSampleRatio", 0.7)
    n = len(X)

    # Calculate window sizes
    total_window = n // n_windows
    is_size = int(total_window * is_ratio)
    oos_size = total_window - is_size

    if is_size < 100 or oos_size < 30:
        raise ValueError(f"Not enough data for {n_windows} windows. Need at least {n_windows * 130} bars, got {n}")

    model_type = config.get("modelType", "xgboost")
    wf_results = []
    all_oos_preds = []
    all_oos_true = []
    all_oos_proba = []
    best_model = None
    best_oos_f1 = -1

    for w in range(n_windows):
        # Rolling windows with overlap
        start = w * oos_size
        is_end = start + is_size
        oos_end = min(is_end + oos_size, n)

        if oos_end > n:
            break

        X_is, y_is = X[start:is_end], y[start:is_end]
        X_oos, y_oos = X[is_end:oos_end], y[is_end:oos_end]

        # Skip if not enough class diversity
        unique_classes = np.unique(y_is)
        if len(unique_classes) < 2:
            continue

        model = _create_model(model_type, unique_classes)
        model.fit(X_is, y_is)

        is_pred = model.predict(X_is)
        oos_pred = model.predict(X_oos)

        is_acc = accuracy_score(y_is, is_pred)
        oos_acc = accuracy_score(y_oos, oos_pred)
        oos_f1 = f1_score(y_oos, oos_pred, average="weighted", zero_division=0)

        all_oos_preds.extend(oos_pred)
        all_oos_true.extend(y_oos)

        # Get probabilities for AUC
        if hasattr(model, "predict_proba"):
            oos_proba = model.predict_proba(X_oos)
            all_oos_proba.append((y_oos, oos_proba, model.classes_))

        if oos_f1 > best_oos_f1:
            best_oos_f1 = oos_f1
            best_model = model

        wf_results.append({
            "window": w + 1,
            "isStart": timestamps[start] if start < len(timestamps) else None,
            "isEnd": timestamps[is_end - 1] if is_end - 1 < len(timestamps) else None,
            "oosStart": timestamps[is_end] if is_end < len(timestamps) else None,
            "oosEnd": timestamps[oos_end - 1] if oos_end - 1 < len(timestamps) else None,
            "isBars": int(is_end - start),
            "oosBars": int(oos_end - is_end),
            "isAccuracy": round(float(is_acc), 4),
            "oosAccuracy": round(float(oos_acc), 4),
            "oosF1": round(float(oos_f1), 4),
        })

    if best_model is None:
        raise ValueError("No valid walk-forward windows could be trained")

    # Aggregate OOS metrics
    all_oos_preds = np.array(all_oos_preds)
    all_oos_true = np.array(all_oos_true)

    agg_metrics = {
        "accuracy": round(float(accuracy_score(all_oos_true, all_oos_preds)), 4),
        "precision": round(float(precision_score(all_oos_true, all_oos_preds, average="weighted", zero_division=0)), 4),
        "recall": round(float(recall_score(all_oos_true, all_oos_preds, average="weighted", zero_division=0)), 4),
        "f1": round(float(f1_score(all_oos_true, all_oos_preds, average="weighted", zero_division=0)), 4),
    }

    # Compute AUC if we have probabilities
    try:
        if all_oos_proba:
            # Concatenate all OOS probabilities
            classes = best_model.classes_
            y_bin = label_binarize(all_oos_true, classes=classes)
            if y_bin.shape[1] == 1:
                y_bin = np.hstack([1 - y_bin, y_bin])
            # Concatenate probabilities
            combined_proba = np.vstack([p for _, p, _ in all_oos_proba])
            # Align columns
            agg_metrics["auc"] = round(float(roc_auc_score(y_bin[:combined_proba.shape[0]], combined_proba, multi_class="ovr", average="weighted")), 4)
    except Exception:
        agg_metrics["auc"] = None

    # Feature importance from best model
    importance = _get_feature_importance(best_model)

    return best_model, agg_metrics, wf_results, importance


def _create_model(model_type, classes):
    """Create ML model instance."""
    n_classes = len(classes)
    if model_type == "xgboost":
        if not HAS_XGB:
            print("Warning: xgboost not available, falling back to random_forest", file=sys.stderr)
        else:
            return xgb.XGBClassifier(
                n_estimators=200,
                max_depth=6,
                learning_rate=0.05,
                subsample=0.8,
                colsample_bytree=0.8,
                min_child_weight=5,
                reg_alpha=0.1,
                reg_lambda=1.0,
                objective="multi:softprob" if n_classes > 2 else "binary:logistic",
                eval_metric="mlogloss" if n_classes > 2 else "logloss",
                verbosity=0,
                n_jobs=-1,
            )
    return RandomForestClassifier(
        n_estimators=200,
        max_depth=10,
        min_samples_split=10,
        min_samples_leaf=5,
        max_features="sqrt",
        n_jobs=-1,
        random_state=42,
    )


def _get_feature_importance(model):
    """Extract feature importance from model."""
    if hasattr(model, "feature_importances_"):
        return model.feature_importances_
    return np.zeros(0)


def main():
    raw = sys.stdin.read()
    data = json.loads(raw)

    X = np.array(data["features"])
    feature_names = data["featureNames"]
    timestamps = data.get("timestamps", [])
    closes = np.array(data["closes"])
    config = data.get("config", {})

    target_bars = config.get("targetBars", 5)
    threshold = config.get("targetThreshold", 0.001)
    output_path = config.get("outputPath", "/tmp/ml_model.pkl")

    # Create target
    y, valid_end = create_target(closes, target_bars, threshold)

    # Trim to valid range (remove last target_bars rows with no target)
    X_valid = X[:valid_end]
    y_valid = y[:valid_end]
    ts_valid = timestamps[:valid_end] if timestamps else []

    # Remove rows where features are all zero (warmup)
    mask = ~np.all(X_valid == 0, axis=1)
    X_clean = X_valid[mask]
    y_clean = y_valid[mask]
    ts_clean = [ts_valid[i] for i in range(len(ts_valid)) if mask[i]] if ts_valid else []

    if len(X_clean) < 200:
        raise ValueError(f"Not enough valid data for training. Got {len(X_clean)} bars, need at least 200.")

    # Map labels: -1,0,1 → 0,1,2 for sklearn
    label_map = {-1: 0, 0: 1, 1: 2}
    reverse_map = {0: -1, 1: 0, 2: 1}
    y_mapped = np.array([label_map[v] for v in y_clean])

    # Train with walk-forward
    model, metrics, wf_results, importance = train_walk_forward(
        X_clean, y_mapped, ts_clean, config
    )

    # Save model
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    model_data = {
        "model": model,
        "featureNames": feature_names,
        "labelMap": label_map,
        "reverseMap": reverse_map,
        "targetBars": target_bars,
        "targetThreshold": threshold,
    }
    joblib.dump(model_data, output_path)

    # Feature importance ranking
    feat_importance = []
    if len(importance) == len(feature_names):
        pairs = sorted(zip(feature_names, importance.tolist()), key=lambda x: x[1], reverse=True)
        feat_importance = [{"name": n, "importance": round(v, 6)} for n, v in pairs]

    # Class distribution
    unique, counts = np.unique(y_clean, return_counts=True)
    class_dist = {"buy": 0, "neutral": 0, "sell": 0}
    for u, cnt in zip(unique, counts):
        if u == 1:
            class_dist["buy"] = int(cnt)
        elif u == 0:
            class_dist["neutral"] = int(cnt)
        elif u == -1:
            class_dist["sell"] = int(cnt)

    result = {
        "modelPath": output_path,
        "modelType": config.get("modelType", "xgboost" if HAS_XGB else "random_forest"),
        "metrics": metrics,
        "featureImportance": feat_importance,
        "walkForwardResults": wf_results,
        "classDistribution": class_dist,
        "trainingBars": len(X_clean),
        "targetBars": target_bars,
        "targetThreshold": threshold,
    }

    json.dump(result, sys.stdout)


if __name__ == "__main__":
    main()
