"""Independent period with market-neutral targets and delivery features."""

import argparse
import json

# Establish thread limits before loading the numerical libraries.
from train import CACHE, FOLD, HERE, PRICE, build, split, validate

# isort: split
import numpy as np
import pandas as pd
from score import publish
from sklearn.ensemble import ExtraTreesRegressor, HistGradientBoostingRegressor
from sklearn.linear_model import Ridge

PRICE_RANKS = PRICE[1:]
FLOW = PRICE_RANKS + [
    "volumeSpike",
    "volumeTrend",
    "signedFlow",
    "volReturn",
    "delivery",
    "deliveryChange",
]
RANKS = {
    "price": PRICE_RANKS,
    "context": FLOW,
    "ownership": FLOW + ["fii", "dii", "dfii", "ddii", "age"],
}
FLAGS = {
    "price": ["mid"],
    "context": ["mid", "deliveryAvailable"],
    "ownership": ["mid", "deliveryAvailable", "hasFiling", "hasPair"],
}
MODELS = ("ridge", "boost", "trees")
SCALES = (0.25, 0.5, 1.0)


def rank_inputs(panel):
    """Empirical ranks as of this close. The probe is never in the reference set."""
    frames = []
    cols = RANKS["ownership"]
    for _, g in panel.groupby("origin"):
        ref = g[g["size"] != "Outside"]
        frame = g.copy()
        for name in cols:
            ordered = np.sort(ref[name].to_numpy())
            left = np.searchsorted(ordered, g[name], side="left")
            right = np.searchsorted(ordered, g[name], side="right")
            frame["pct_" + name] = (left + right) / (2 * len(ordered)) - 0.5
        frame.loc[frame["size"] == "Outside", "mid"] = 1
        frames.append(frame)
    return pd.concat(frames).sort_index()


def regressor(key):
    if key == "ridge":
        return Ridge(alpha=100.0)
    if key == "boost":
        return HistGradientBoostingRegressor(
            learning_rate=0.05,
            max_iter=60,
            max_leaf_nodes=5,
            min_samples_leaf=100,
            l2_regularization=15,
            early_stopping=False,
            random_state=42,
        )
    if key == "trees":
        return ExtraTreesRegressor(
            n_estimators=64,
            min_samples_leaf=100,
            max_features=0.65,
            n_jobs=1,
            random_state=42,
        )
    raise ValueError(key)


def predict_fold(fit, query, config=None):
    labels = (fit.actual > fit.close).astype(float)
    grouped = labels.groupby(fit.origin)
    residual = labels - grouped.transform("mean")
    rates = grouped.mean()
    weights = len(fit) / (len(rates) * grouped.transform("size"))
    raw = float(rates.mean())
    predictions = {
        "rate": np.full(len(query), raw),
        "trainThrough": np.repeat(fit.end.max(), len(query)),
    }
    for features, cols in RANKS.items():
        names = ["pct_" + col for col in cols] + FLAGS[features]
        for model in MODELS if config is None else [config["model"]]:
            est = regressor(model)
            est.fit(
                fit[names].to_numpy(),
                residual.to_numpy(),
                sample_weight=weights.to_numpy(),
            )
            delta = est.predict(query[names].to_numpy())
            for scale in SCALES if config is None else [config["scale"]]:
                predictions[features + "_" + model + "_" + str(scale)] = np.clip(
                    0.25 + 0.5 * raw + scale * delta, 0.01, 0.99
                )
    return pd.DataFrame(predictions, index=query.index)


def run(panel, config=None):
    scoring = config is not None
    first = 50 if scoring else 101
    if not scoring:
        panel = panel[panel.block >= 52]
    panel = rank_inputs(panel)
    eligible = panel[panel["size"] != "Outside"]
    results = []
    for b in range(first, first - 50, -FOLD):
        fit, test = split(eligible, b)
        if scoring:
            probe = panel[
                (panel["size"] == "Outside") & panel.block.between(b - FOLD + 1, b)
            ]
            test = pd.concat([test, probe])
        query = test.filter(regex="^pct_|^(mid|deliveryAvailable|hasFiling|hasPair)$")
        estimates = predict_fold(fit, query, config)
        results.append(test.join(estimates))
        print("Scored", test.origin.min(), "-", test.origin.max(), flush=True)
    frame = pd.concat(results)
    primary = frame[frame.selected].copy()
    validate(primary)
    if not scoring:
        actual = primary.actual > primary.close
        trials = []
        for features in RANKS:
            for model in MODELS:
                for scale in SCALES:
                    p = primary[features + "_" + model + "_" + str(scale)]
                    if not p.between(0, 1).all():
                        raise ValueError("Invalid prediction")
                    trials.append(
                        {
                            "features": features,
                            "model": model,
                            "scale": scale,
                            "hits": int(((p > 0.5) == actual).sum()),
                            "brier": round(
                                float(((p - actual.astype(float)) ** 2).mean()), 10
                            ),
                        }
                    )
        trials.sort(
            key=lambda r: (
                -r["hits"],
                r["brier"],
                r["features"],
                r["model"],
                r["scale"],
            )
        )
        tuning = {
            "start": primary.origin.min(),
            "finish": primary.end.max(),
            "n": len(primary),
            "always": int(actual.sum()),
            "trials": trials,
        }
        (HERE / "followup-tuning.json").write_text(json.dumps(tuning, indent=2) + "\n")
        print(pd.DataFrame(trials).to_string(index=False))
    else:
        probe = frame[~frame.selected].copy()
        if (
            len(probe) != 50
            or not (probe.symbol == "AURIONPRO").all()
            or probe.actual.isna().any()
        ):
            raise ValueError("Incomplete separate probe")
        for d in (primary, probe):
            for key in RANKS:
                col = key + "_" + config["model"]
                d[col] = d[col + "_" + str(config["scale"])]
        publish(primary, config, probe=probe)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["tune", "score"])
    parser.add_argument("--rebuild", action="store_true")
    args = parser.parse_args()
    file = CACHE / "recent.csv"
    if args.rebuild or not file.exists():
        build(True)
    data = pd.read_csv(file, float_precision="round_trip")
    winner = (
        None
        if args.mode == "tune"
        else json.loads((HERE / "followup-tuning.json").read_text())["trials"][0]
    )
    run(data, winner)
