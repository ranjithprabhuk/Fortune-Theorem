"""
Generate Predictions from Trained ML Model

Reads JSON from stdin:
{
  modelPath: string,          // path to saved .pkl model
  features: number[][],       // feature matrix (from feature_engineer)
  timestamps: string[],       // aligned timestamps
}

Writes JSON to stdout:
{
  signals: [{ timestamp, signal: 'BUY'|'SELL'|'NEUTRAL', probability: 0.72 }]
}
"""

import sys
import json
import numpy as np
import joblib

try:
    import xgboost  # noqa: F401 — needed for joblib to deserialize XGBoost models
except Exception:
    pass


def main():
    raw = sys.stdin.read()
    data = json.loads(raw)

    model_path = data["modelPath"]
    X = np.array(data["features"])
    timestamps = data.get("timestamps", [])

    # Load model
    model_data = joblib.load(model_path)
    model = model_data["model"]
    reverse_map = model_data["reverseMap"]

    # Predict
    predictions = model.predict(X)
    probabilities = model.predict_proba(X) if hasattr(model, "predict_proba") else None

    signal_map = {-1: "SELL", 0: "NEUTRAL", 1: "BUY"}

    signals = []
    for i in range(len(predictions)):
        pred_class = int(predictions[i])
        original_label = reverse_map.get(pred_class, 0)
        signal = signal_map.get(original_label, "NEUTRAL")

        prob = 0.5
        if probabilities is not None:
            prob = float(np.max(probabilities[i]))

        entry = {
            "signal": signal,
            "probability": round(prob, 4),
        }
        if i < len(timestamps):
            entry["timestamp"] = timestamps[i]

        signals.append(entry)

    result = {"signals": signals}
    json.dump(result, sys.stdout)


if __name__ == "__main__":
    main()
