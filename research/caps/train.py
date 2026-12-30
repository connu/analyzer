"""Run tuning or apply the frozen winner to later, disjoint forecast dates."""

import argparse
import json
import os
from concurrent.futures import ProcessPoolExecutor

# Bound numerical threads before importing scikit-learn. Parallelize by fold.
for key in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[key] = "1"

import numpy as np
import pandas as pd
from prepare import CACHE, HERE, OLD, N, build
from sklearn.ensemble import ExtraTreesClassifier, HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

PRICE = [
    "mid",
    "r1",
    "r3",
    "r5",
    "r10",
    "r20",
    "r29",
    "rsi",
    "boll",
    "width",
    "vol",
    "shortVol",
    "drawdown",
    "efficiency",
]
CONTEXT = PRICE + [
    "volumeSpike",
    "volumeTrend",
    "signedFlow",
    "volReturn",
    "market_r5",
    "relative_r5",
    "market_r20",
    "relative_r20",
    "market_vol",
    "relative_vol",
    "breadth",
]
FEATURES = {
    "price": PRICE,
    "context": CONTEXT,
    "ownership": CONTEXT
    + ["hasFiling", "hasPair", "fii", "dii", "dfii", "ddii", "age"],
}
CONFIGS = ["logit-0.001", "logit-0.1", "hist-5", "hist-15", "extra-40", "extra-160"]
PREDICTORS = [*CONFIGS, "blend"]
FOLD = 5


def estimator(name):
    family, value = name.split("-")
    if family == "logit":
        return make_pipeline(
            StandardScaler(), LogisticRegression(C=float(value), max_iter=300)
        )
    if family == "hist":
        return HistGradientBoostingClassifier(
            max_leaf_nodes=int(value),
            max_iter=60,
            learning_rate=0.05,
            min_samples_leaf=80,
            l2_regularization=10,
            early_stopping=False,
            random_state=42,
        )
    if family == "extra":
        return ExtraTreesClassifier(
            n_estimators=64,
            min_samples_leaf=int(value),
            max_features=0.65,
            n_jobs=1,
            random_state=42,
        )
    raise ValueError(name)


def split(panel, b):
    # Block numbers decrease with time. Block b+1 ends at the origin of b.
    fit = panel[panel.block.between(b + 2, b + 61) & panel.actual.notna()].copy()
    test = panel[panel.block.between(b - FOLD + 1, b) & panel.selected].copy()
    if fit.end.max() >= test.origin.min() or fit.block.nunique() != 60:
        raise ValueError("Invalid training cutoff")
    if (
        len(test) != 2 * N * FOLD
        or not test.groupby(["block", "size"]).size().eq(N).all()
    ):
        raise ValueError("Unbalanced evaluation")
    return fit, test


def fold(args):
    _b, fit, test, model = args
    y = (fit.actual > fit.close).to_numpy(dtype=int)
    test["trainThrough"] = fit.end.max()
    test["rate"] = float(y.mean())
    for features, columns in FEATURES.items():
        x = fit[columns].to_numpy(float)
        query = test[columns].to_numpy(float)
        predictions = []
        for name in CONFIGS if model in (None, "blend") else [model]:
            pred = estimator(name).fit(x, y).predict_proba(query)[:, 1]
            predictions.append(pred)
            test[features + "_" + name] = pred
        if model in (None, "blend"):
            test[features + "_blend"] = np.mean(predictions, axis=0)
    print("Scored", test.origin.min(), "-", test.origin.max(), flush=True)
    return test


def generate(panel, model, jobs):
    start = 101 if model is None else 50
    # Never send future columns for a forecast to the fitting routine.
    keep = ["block", "size", "origin", "symbol", *FEATURES["ownership"]]
    tasks = []
    for b in range(start, start - 50, -FOLD):
        fit, test = split(panel, b)
        tasks.append((b, fit[keep + ["end", "actual", "close"]], test[keep], model))
    with ProcessPoolExecutor(max_workers=jobs) as pool:
        estimates = pd.concat(pool.map(fold, tasks))
    scores = panel.loc[estimates.index].join(estimates.drop(columns=keep))
    validate(scores)
    return scores


def validate(df):
    if (
        len(df) != 5000
        or df.duplicated(["origin", "symbol"]).any()
        or df.symbol.isin(OLD).any()
    ):
        raise ValueError("Unexpected evaluation universe")
    if (
        df[["entry", "actual", "close"]].isna().any().any()
        or (df[["entry", "actual", "close"]] <= 0).any().any()
    ):
        raise ValueError("Missing realized outcomes")
    if not (df.trainThrough < df.origin).all():
        raise ValueError("Look-ahead in training")
    for col in ("filing", "previous"):
        if not (df[col].fillna("") < df.origin).all():
            raise ValueError("Look-ahead in ownership")


def tune(df):
    y = (df.actual > df.close).to_numpy(dtype=int)
    table = []
    for features in FEATURES:
        for model in PREDICTORS:
            p = df[features + "_" + model].to_numpy()
            if not np.isfinite(p).all():
                raise ValueError(model)
            table.append(
                {
                    "features": features,
                    "model": model,
                    "hits": int(((p > 0.5) == y).sum()),
                    "brier": round(float(np.mean((p - y) ** 2)), 10),
                }
            )
    table.sort(key=lambda r: (-r["hits"], r["brier"], r["features"], r["model"]))
    return {
        "start": df.origin.min(),
        "finish": df.end.max(),
        "n": len(y),
        "always": int(y.sum()),
        "trials": table,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["tune", "score"])
    parser.add_argument("--jobs", type=int, default=2)
    parser.add_argument("--rebuild", action="store_true")
    args = parser.parse_args()
    file = CACHE / "panel.csv"
    if args.rebuild or not file.exists():
        build()
    panel = pd.read_csv(file, float_precision="round_trip")
    if args.mode == "tune":
        result = tune(generate(panel[panel.block >= 52], None, args.jobs))
        (HERE / "tuning.json").write_text(json.dumps(result, indent=2) + "\n")
        print(pd.DataFrame(result["trials"]).to_string(index=False), flush=True)
        print("Always up", result["always"])
    else:
        from score import publish

        winner = json.loads((HERE / "tuning.json").read_text())["trials"][0]
        publish(generate(panel, winner["model"], args.jobs), winner)
