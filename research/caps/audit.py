"""Cross-check the published case files directly against the pinned archives."""

import csv
import json
import math
from collections import defaultdict
from datetime import datetime
from zipfile import ZipFile

from prepare import CACHE, HERE, fetch

PUBLIC = HERE.parents[1] / "public/research"


def audit(recent):
    fetch(recent)
    name = "followup" if recent else "caps"
    paths = json.loads((PUBLIC / (name + "-paths.json")).read_text())
    calendar = paths["calendar"]
    with (PUBLIC / (name + ".csv")).open() as file:
        rows = list(csv.DictReader(file))
    if recent:
        with (PUBLIC / "aurionpro.csv").open() as file:
            rows.extend(csv.DictReader(file))
    assert len(rows) == len(paths["prices"]) == (5050 if recent else 5000)
    index = defaultdict(list)
    with (CACHE / "index_membership_history.csv").open() as file:
        for r in csv.DictReader(file):
            if r["index_name"] in ("Nifty 100", "Nifty Midcap 150"):
                index[r["symbol"]].append(r)
    reports = defaultdict(list)
    with (CACHE / "_wide.csv").open() as file:
        for r in csv.DictReader(file):
            r["date"] = (
                datetime.strptime(r["broadcast_date"], "%d-%b-%Y %H:%M:%S")
                .date()
                .isoformat()
            )
            reports[(r["ticker"], r["date"])].append(r)
    by_symbol = defaultdict(list)
    for i, r in enumerate(rows):
        by_symbol[r["symbol"]].append((i, r))
    with ZipFile(CACHE / ("daily.zip" if recent else "nse.zip")) as z:
        for symbol, items in by_symbol.items():
            suffix = (
                ("/daily/" + symbol.lower() + ".csv")
                if recent
                else ("/v1/" + symbol + ".NS.csv")
            )
            key = next(n for n in z.namelist() if n.endswith(suffix))
            prices = {
                row["Date"][:10]: float(row["Close"])
                for row in csv.DictReader(z.read(key).decode().splitlines())
                if calendar[0] <= row["Date"][:10] <= calendar[-1]
            }
            for i, row in items:
                day = row["origin"]
                active = [
                    r["index_name"]
                    for r in index[symbol]
                    if r["valid_from"] <= day < (r["valid_to"] or "9999")
                ]
                if symbol == "AURIONPRO":
                    assert not active and i >= 5000
                else:
                    assert active == [
                        {"Mid": "Nifty Midcap 150", "Large": "Nifty 100"}[row["size"]]
                    ]
                t = calendar.index(day)
                assert row["end"] == calendar[t + 10]
                for key, lag in (("close", 0), ("entry", 1), ("actual", 10)):
                    assert math.isclose(
                        float(row[key]), prices[calendar[t + lag]], rel_tol=1e-12
                    )
                for j, v in enumerate(paths["prices"][i]):
                    assert abs(prices[calendar[t - 29 + j]] - v) < 0.000006
                if row["filing"]:
                    assert row["filing"] < day
                    matches = [
                        r
                        for r in reports[symbol, row["filing"]]
                        if all(
                            math.isclose(
                                float(r[k + "_pct"]), float(row[k]), abs_tol=0.00001
                            )
                            for k in ("fii", "dii")
                        )
                    ]
                    assert matches
                    if row["previous"]:
                        assert row["previous"] < day
                        assert any(
                            all(
                                math.isclose(
                                    float(row[k]) - float(r[k + "_pct"]),
                                    float(row["d" + k]),
                                    abs_tol=0.000051,
                                )
                                for k in ("fii", "dii")
                            )
                            for r in reports[symbol, row["previous"]]
                        )
    print("Checked", len(rows), "cases against", name, "sources")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    audit(False)
    audit(True)
