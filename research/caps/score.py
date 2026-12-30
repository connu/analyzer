"""Paired comparisons and deliberately separate prediction and execution horizons."""

import json

import numpy as np
import pandas as pd
from prepare import CACHE, DATES, HERE

PUBLIC = HERE.parents[1] / "public" / "research"


def metrics(g):
    up = g.actual > g.close
    pos = g.probability > 0.5
    return {
        "n": len(g),
        "names": g.symbol.nunique(),
        "hits": int((up == pos).sum()),
        "always": int(up.sum()),
        "momentum": int((up == (g.r10 > 0)).sum()),
        "base": int((up == (g.rate > 0.5)).sum()),
        "calls": int(pos.sum()),
        "trueUp": int((pos & up).sum()),
        "brier": float(((g.probability - up.astype(float)) ** 2).mean()),
        "priorBrier": float(((g.rate - up.astype(float)) ** 2).mean()),
        "coverage": int(g.hasFiling.sum()),
        "pairs": int(g.hasPair.sum()),
        "price": int(((g.priceP > 0.5) == up).sum()),
        "context": int(((g.contextP > 0.5) == up).sum()),
        "ownership": int(((g.ownershipP > 0.5) == up).sum()),
    }


def grouped(d, key):
    return [dict(name=str(k), **metrics(g)) for k, g in d.groupby(key)]


def interval(d, a, b):
    # Resample common market shocks jointly across all the names on one date.
    gap = (a.astype(float) - b.astype(float)).groupby(d.origin).mean().to_numpy()
    rng = np.random.default_rng(2025)
    starts = rng.integers(0, len(gap), size=(5000, 10, 1))
    means = gap[(starts + np.arange(5)) % len(gap)].mean(axis=(1, 2))
    return list(np.quantile(means, [0.025, 0.975]))


def stress(d, cost, model):
    take = d.probability > 0.5 if model else np.ones(len(d), dtype=bool)
    pnl = ((d.actual / d.entry - 1 - cost / 10000) * take).groupby(d.origin).mean()
    path = np.r_[1.0, (1 + pnl).cumprod()]
    return {
        "net": path[-1] - 1,
        "drawdown": float((path / np.maximum.accumulate(path) - 1).min()),
        "trades": int(take.sum()),
    }


def publish(df, winner, probe=None):
    prefix = "caps" if probe is None else "followup"
    dates = (
        DATES
        if probe is None
        else np.array(json.loads((CACHE / "calendar.json").read_text()))
    )
    for name in ("price", "context", "ownership"):
        df[name + "P"] = df[name + "_" + winner["model"]]
    df["probability"] = df[winner["features"] + "P"]
    if (
        not df[["priceP", "contextP", "ownershipP"]]
        .apply(lambda x: x.between(0, 1))
        .all()
        .all()
    ):
        raise ValueError("Invalid estimates")
    actual = df.actual > df.close
    df["hit"] = (df.probability > 0.5) == actual
    df["momentum"] = df.r10 > 0
    stats = {
        "start": df.origin.min(),
        "finish": df.end.max(),
        "winner": winner,
        "overall": metrics(df),
        "sizes": grouped(df, "size"),
        "years": grouped(df, df.origin.str[:4]),
        "disclosures": grouped(
            df, df.hasPair.map({1: "Two quarters", 0: "Missing pair"})
        ),
        "calibration": grouped(df, np.floor(df.probability * 10).astype(int) * 10),
        "gap": interval(df, df.hit, actual),
        "filingGap": interval(
            df, (df.ownershipP > 0.5) == actual, (df.contextP > 0.5) == actual
        ),
        "costs": [
            {"bps": c, "model": stress(df, c, True), "always": stress(df, c, False)}
            for c in (0, 20, 50, 100)
        ],
    }
    if probe is not None:
        for name in ("price", "context", "ownership"):
            probe[name + "P"] = probe[name + "_" + winner["model"]]
        probe["probability"] = probe[winner["features"] + "P"]
        probe["hit"] = (probe.probability > 0.5) == (probe.actual > probe.close)
        probe["momentum"] = probe.r10 > 0
        stats["aurionpro"] = metrics(probe)
        stats["lenskart"] = metrics(df[df.symbol == "LENSKART"])
        df = pd.concat([df, probe], ignore_index=True)
    print(json.dumps(stats, indent=2))
    (HERE / ("results.json" if probe is None else "followup-results.json")).write_text(
        json.dumps(stats, indent=2, allow_nan=False) + "\n"
    )
    columns = [
        "symbol",
        "size",
        "origin",
        "end",
        "close",
        "entry",
        "actual",
        "probability",
        "hit",
        "priceP",
        "contextP",
        "ownershipP",
        "rate",
        "momentum",
        "trainThrough",
        "filing",
        "previous",
        "fii",
        "dii",
        "dfii",
        "ddii",
    ]
    df.loc[df.hasFiling == 0, ["fii", "dii"]] = np.nan
    df.loc[df.hasPair == 0, ["dfii", "ddii"]] = np.nan
    df[["dfii", "ddii"]] = df[["dfii", "ddii"]].round(4)
    df[columns].iloc[:5000].to_csv(PUBLIC / (prefix + ".csv"), index=False)
    if probe is not None:
        df[columns].iloc[5000:].to_csv(PUBLIC / "aurionpro.csv", index=False)
    # Keep price sequences separate from the inference matrix for interactive replay.
    paths = []
    for r in df.itertuples():
        prices = [float(v) for v in r.trace.split(",")]
        if not np.isfinite(prices).all() or len(prices) != 40:
            raise ValueError(r.symbol)
        paths.append(prices)
    (PUBLIC / (prefix + "-paths.json")).write_text(
        json.dumps(
            {"calendar": dates[-530:].tolist(), "prices": paths}, separators=(",", ":")
        )
        + "\n"
    )
