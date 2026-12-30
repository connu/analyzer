"""Build as-of feature rows. Only the labels and fill fields read beyond t."""

import hashlib
import io
import json
import os
import urllib.request
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
CACHE = Path(os.environ.get("CAP_CACHE", HERE / "cache"))
PIT = "https://raw.githubusercontent.com/yurukatsu/nse-historical-membership/6695e8468c42ed5222265a5078a53a298cec88f7/"
FILES = {
    "nse.zip": (
        "https://codeload.github.com/BhaktijPatil/NSE-stock-market-historical-data/zip/1743aef9276dce33811185d34bb6d844fd713cb1",
        "be368e3b21c3dfcae241529b372f37d04f2f4b803a1b29b779f81a39711a79b1",
    ),
    "index_membership_history.csv": (
        PIT + "index_history/data/index_membership_history.csv",
        "75ebfac3b5d1fb2285d7efadd264df239cf228f6de7dd7e2f84d853546e01152",
    ),
    "_wide.csv": (
        PIT + "shareholding_history/data/parsed/_wide.csv",
        "a23d1885c28f33e03819438754c4342478281d344e11b88310ba795b6056793d",
    ),
}
INDEX = {"Nifty 100": "Large", "Nifty Midcap 150": "Mid"}
OLD = {
    "AXISBANK",
    "FEDERALBNK",
    "ICICIBANK",
    "TATASTEEL",
    "TECHM",
    "INFY",
    "ASIANPAINT",
    "SBIN",
    "TCS",
    "RELIANCE",
    "SUNPHARMA",
}
DATES = np.array(
    json.loads((HERE.parents[1] / "public/research/nse.json").read_text())["dates"]
)
H = 10
N = 50


DAILY = (
    "https://codeload.github.com/partha186/NSE_daily_data/zip/3195d5f1f936d21dbcdadef02dcefaa132999cda",
    "52f1f92ef66cc54e5aee1924f4f02083f3d58150716082399e2e693c38fc962a",
)


def fetch(recent=False):
    CACHE.mkdir(exist_ok=True, parents=True)
    sources = dict(FILES)
    if recent:
        del sources["nse.zip"]
        sources["daily.zip"] = DAILY
    for name, (url, expected) in sources.items():
        file = CACHE / name
        if not file.exists():
            print("Downloading", name, flush=True)
            with urllib.request.urlopen(url, timeout=180) as response:
                raw = response.read()
            if hashlib.sha256(raw).hexdigest() != expected:
                raise ValueError("Unexpected download: " + name)
            file.write_bytes(raw)
        with file.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != expected:
                raise ValueError("Unexpected input: " + name)


def ownership():
    f = pd.read_csv(
        CACHE / "_wide.csv",
        usecols=["ticker", "period", "broadcast_date", "fii_pct", "dii_pct"],
    )
    f["date"] = pd.to_datetime(
        f.broadcast_date, format="%d-%b-%Y %H:%M:%S"
    ).dt.normalize()
    f["period"] = pd.to_datetime(f.period) + pd.offsets.MonthEnd(0)
    f = f[
        (f.period.dt.month % 3 == 0)
        & (f.date >= f.period)
        & f.fii_pct.between(0, 100)
        & f.dii_pct.between(0, 100)
    ]
    if f.duplicated(["ticker", "period"]).any():
        raise ValueError("Ambiguous filing")
    return {
        s: list(g.sort_values("period").itertuples()) for s, g in f.groupby("ticker")
    }


def filing_asof(filings, day):
    # Quarter, not arrival order, determines the latest observation. Wait
    # until the day after broadcast even for intra-day disclosures.
    seen = [r for r in filings if r.date < day]
    if not seen or (day - seen[-1].period).days > 180:
        return ["", "", 0, 0, 0.0, 0.0, 0.0, 0.0, 0.0]
    cur = seen[-1]
    paired = len(seen) > 1 and 88 <= (cur.period - seen[-2].period).days <= 93
    prev = seen[-2] if paired else cur
    return [
        str(cur.date.date()),
        str(prev.date.date()) if paired else "",
        1,
        int(paired),
        cur.fii_pct,
        cur.dii_pct,
        cur.fii_pct - prev.fii_pct,
        cur.dii_pct - prev.dii_pct,
        (day - cur.date).days,
    ]


def technical(c, v):
    # All arrays contain exactly 30 completed trading observations per name.
    ret = np.diff(np.log(c), axis=1)
    daily = np.diff(c, axis=1)
    gain = np.maximum(daily, 0)
    loss = np.maximum(-daily, 0)
    g, l = gain[:, :14].mean(1), loss[:, :14].mean(1)
    for i in range(14, 29):
        g, l = (13 * g + gain[:, i]) / 14, (13 * l + loss[:, i]) / 14
    price = c[:, -1]
    window = c[:, -20:]
    mean = window.mean(1)
    sd = window.std(1)
    out = {f"r{n}": np.log(price / c[:, -n - 1]) for n in (1, 3, 5, 10, 20, 29)}
    out.update(
        rsi=g / np.maximum(g + l, 1e-12),
        boll=(price - mean) / np.maximum(sd, 1e-12),
        width=sd / mean,
        vol=ret.std(1) * np.sqrt(252),
        shortVol=ret[:, -5:].std(1) * np.sqrt(252),
        drawdown=price / c.max(1) - 1,
        efficiency=out["r29"] / np.maximum(abs(ret).sum(1), 1e-12),
    )
    median = np.median(v, axis=1)
    out.update(
        volumeSpike=np.log(v[:, -1] / median),
        volumeTrend=np.log(v[:, -5:].mean(1) / median),
        signedFlow=(np.sign(ret) * v[:, 1:]).sum(1) / v[:, 1:].sum(1),
        volReturn=(ret * v[:, 1:]).sum(1) / v[:, 1:].sum(1) - ret.mean(1),
    )
    return pd.DataFrame(out)


def members(index, date):
    active = index[(index.valid_from <= date) & (date < index.valid_to)]
    return active[~active.symbol.duplicated(keep=False)]


def daily_arrays(symbols):
    arrays = {}
    with ZipFile(CACHE / "daily.zip") as z:

        def read(path):
            # Stop at the last verified membership date. Later rows in the
            # upstream archive can contain malformed concatenated records.
            lines = z.read(path).splitlines()
            data = b"\n".join(
                [lines[0]]
                + [l for l in lines[1:] if b"2019-01-01" <= l < b"2026-05-16"]
            )
            df = pd.read_csv(
                io.BytesIO(data),
                usecols=["Date", "Close", "Volume", "DLV_QTY"],
                index_col="Date",
            )
            if not df.index.is_unique or not df.index.is_monotonic_increasing:
                raise ValueError("Invalid calendar " + path)
            return df

        calendar = read(
            next(p for p in z.namelist() if p.endswith("/daily/nifty 50.csv"))
        ).index.to_numpy()
        # This index print is absent from the constituent archive (development only).
        calendar = calendar[calendar != "2022-05-11"]
        for path in z.namelist():
            symbol = Path(path).stem.upper()
            if "/daily/" not in path or symbol not in symbols:
                continue
            df = read(path).reindex(calendar)
            arrays[symbol] = df[["Close", "Volume", "DLV_QTY"]].to_numpy(float)
    return arrays, calendar


def build(recent=False):
    fetch(recent)
    index = pd.read_csv(CACHE / "index_membership_history.csv")
    index = index[index.index_name.isin(INDEX) & ~index.symbol.isin(OLD)].copy()
    index["valid_to"] = index.valid_to.fillna("9999-12-31")
    filings = ownership()
    symbols = set(index.symbol)
    dates = DATES
    if recent:
        arrays, dates = daily_arrays(symbols | {"AURIONPRO"})
    else:
        arrays = {}
        with ZipFile(CACHE / "nse.zip") as z:
            for path in z.namelist():
                symbol = Path(path).name.removesuffix(".NS.csv")
                if not path.endswith(".NS.csv") or symbol not in symbols:
                    continue
                df = pd.read_csv(z.open(path), usecols=["Date", "Close", "Volume"])
                df.index = df.Date.str[:10]
                if not df.index.is_unique:
                    raise ValueError("Duplicate date for " + symbol)
                arrays[symbol] = df.reindex(DATES)[["Close", "Volume"]].to_numpy(float)
    frames = []
    for block in range(170, 0, -1):
        t = len(dates) - 1 - H * block
        day = str(dates[t])
        active = members(index, day)
        if recent:
            extra = pd.DataFrame([{"symbol": "AURIONPRO", "index_name": "Outside"}])
            active = pd.concat([active, extra], ignore_index=True)
        records = []
        for row in active.itertuples():
            a = arrays.get(row.symbol)
            if a is None:
                continue
            history = a[t - 29 : t + 1, :2]
            if (
                history.shape == (30, 2)
                and np.isfinite(history).all()
                and (history > 0).all()
            ):
                records.append(
                    (row.symbol, INDEX.get(row.index_name, "Outside"), history)
                )
        records.sort(
            key=lambda r: hashlib.sha256(
                ("trendline-cap-v2|" + day + "|" + r[0]).encode()
            ).digest()
        )
        if recent:
            records.sort(key=lambda r: r[0] != "LENSKART")
        c, v = np.stack([r[2] for r in records]).transpose(2, 0, 1)
        f = technical(c, v)
        f["symbol"] = [r[0] for r in records]
        f["size"] = [r[1] for r in records]
        f["mid"] = (f["size"] == "Mid").astype(int)
        f["selected"] = f.groupby("size").cumcount() < N
        if recent:
            f.loc[f["size"] == "Outside", "selected"] = False
            delivery = np.stack([arrays[s][t - 29 : t + 1, 2] for s in f.symbol]) / v
            valid = ((delivery >= 0) & (delivery <= 1)).all(axis=1)
            f["deliveryAvailable"] = valid.astype(int)
            f["delivery"] = np.where(valid, delivery[:, -5:].mean(1), 0.0)
            f["deliveryChange"] = np.where(
                valid, delivery[:, -5:].mean(1) - delivery[:, :-5].mean(1), 0.0
            )
        f["block"], f["origin"], f["end"] = block, day, str(dates[t + H])
        # Market context uses today's eligible cross-section only.
        for col in ["r5", "r20", "vol"]:
            f["market_" + col] = f.loc[f["size"] != "Outside", col].median()
            f["relative_" + col] = f[col] - f.groupby("size")[col].transform("median")
        f["breadth"] = (f.loc[f["size"] != "Outside", "r10"] > 0).mean()
        daystamp = pd.Timestamp(day)
        f[
            [
                "filing",
                "previous",
                "hasFiling",
                "hasPair",
                "fii",
                "dii",
                "dfii",
                "ddii",
                "age",
            ]
        ] = pd.DataFrame([filing_asof(filings.get(s, []), daystamp) for s in f.symbol])
        f["close"] = c[:, -1]
        # Forward data for scoring only. Never determine eligibility using this.
        for j, key in [(1, "entry"), (H, "actual")]:
            f[key] = [
                arrays[s][t + j, 0] if arrays[s][t + j, 1] > 0 else np.nan
                for s in f.symbol
            ]
        f["trace"] = [
            ",".join(f"{x:.5f}" for x in arrays[s][t - 29 : t + H + 1, 0])
            for s in f.symbol
        ]
        frames.append(f)
    data = pd.concat(frames, ignore_index=True)
    if recent:
        (CACHE / "calendar.json").write_text(json.dumps(dates.tolist()))
    data.to_csv(CACHE / ("recent.csv" if recent else "panel.csv"), index=False)
    return data


if __name__ == "__main__":
    import sys

    data = build("--recent" in sys.argv)
    print("Rows:", len(data))
    for a, b in [(170, 102), (101, 52), (50, 1)]:
        s = data[data.block.between(b, a) & data.selected]
        print(
            a,
            b,
            len(s),
            s.origin.min(),
            s.end.max(),
            s.groupby("size").size().to_dict(),
            s.hasPair.mean(),
        )
        print(
            "Unavailable outcomes",
            s.loc[s.actual.isna() | s.entry.isna(), ["symbol", "origin"]].values[:10],
        )
