"""Rebuild the frozen panel or prepare the optional later sample with Python 3."""
import csv
import hashlib
import io
import json
import sys
import urllib.request
from datetime import date, timedelta
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://raw.githubusercontent.com/"
SOURCE = "BhaktijPatil/NSE-stock-market-historical-data/1743aef9276dce33811185d34bb6d844fd713cb1/v1/"
DIGESTS = {
    "AXISBANK": "c2e41eafc695de3000f2fc4a585f20ea3d81811a381e9ed85665a76736885008",
    "FEDERALBNK": "79d4d07b41ea6cac8d9fdde2e25e9ebc4f054555da3a01890e103df83ec1c621",
    "ICICIBANK": "35f2da983da43fdb817c24c7047f6a73689664ed576dcecb3cb17de6d40bbcc6",
    "TATASTEEL": "2f96adee49a848608c080e8b5e4f69d2f449bd1f5b29c15a2e78caeb90e894b5",
    "TECHM": "a2611958c00012785ca35b267ac058e80a6c456ac862c1180c3effda149b803c",
}
BOOK = "mahendramahtorock/nifty50-investment-dashboard/26b94635bc1e36aeeb404113ba90f05a5b42faf0/data/Nifty50_20_years_of_data.xlsx"


def get(path, expected):
    with urllib.request.urlopen(BASE + path, timeout=90) as response:
        raw = response.read()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError("Unexpected source digest for " + path)
    return raw


def primary():
    panel = {}
    for ticker, digest in DIGESTS.items():
        data = get(SOURCE + ticker + ".NS.csv", digest)
        rows = csv.DictReader(io.StringIO(data.decode()))
        panel[ticker] = [(r["Date"][:10], float(r["Close"])) for r in rows
                         if r["Date"][:10] <= "2023-10-31" and int(r["Volume"]) > 0][-3260:]
    return panel


def later():
    raw = get(BOOK, "991106cdfb08c3299d938314c24b340cce78be1e39324a8923cceba08e8c641a")
    panel = {s: [] for s in "AXISBANK TATASTEEL ICICIBANK TECHM INFY ASIANPAINT SBIN TCS RELIANCE SUNPHARMA".split()}
    # Only read the first sheet's inline symbol, Excel date, Close and volume.
    with ZipFile(io.BytesIO(raw)) as z, z.open("xl/worksheets/sheet1.xml") as sheet:
        for _, row in ET.iterparse(sheet):
            if not row.tag.endswith("}row"):
                continue
            symbol = row[0].findtext("{*}is/{*}t")
            if symbol in panel and float(row[7].findtext("{*}v")) > 0:
                day = date(1899, 12, 30) + timedelta(days=int(row[1].findtext("{*}v")))
                panel[symbol].append((day.isoformat(), float(row[3].findtext("{*}v"))))
            row.clear()
    return {s: rows[-1760:] for s, rows in panel.items()}


if __name__ == "__main__":
    extra = "--later" in sys.argv
    panel = later() if extra else primary()
    dates = [d for d, _ in next(iter(panel.values()))]
    prices = {}
    for symbol, rows in panel.items():
        if [d for d, _ in rows] != dates or len(rows) != (1760 if extra else 3260):
            raise ValueError("Unexpected calendar for " + symbol)
        prices[symbol] = [p for _, p in rows]
    path = ROOT / ("research/later.json" if extra else "public/research/nse.json")
    path.write_text(json.dumps(dict(dates=dates, prices=prices), separators=(",", ":")) + "\n")
    print(path, dates[0], dates[-1], len(prices))
