"""Fast synthetic checks. No network access or source archives needed."""

import unittest
from types import SimpleNamespace

import numpy as np
import pandas as pd
from followup import RANKS, rank_inputs
from prepare import filing_asof, members, technical
from train import FEATURES, split


def record(quarter, arrival, fii, dii):
    return SimpleNamespace(
        period=pd.Timestamp(quarter),
        date=pd.Timestamp(arrival),
        fii_pct=fii,
        dii_pct=dii,
    )


class PointInTime(unittest.TestCase):
    def test_broadcast_revision_staleness(self):
        filings = [
            record("2024-03-31", "2024-07-17", 20, 10),
            record("2024-06-30", "2024-07-15", 19, 12),
        ]
        self.assertEqual(filing_asof(filings, pd.Timestamp("2024-07-15"))[2:4], [0, 0])
        self.assertEqual(filing_asof(filings, pd.Timestamp("2024-07-16"))[2:4], [1, 0])
        self.assertEqual(
            filing_asof(filings, pd.Timestamp("2024-07-18"))[:8],
            ["2024-07-15", "2024-07-17", 1, 1, 19, 12, -1, 2],
        )
        self.assertEqual(filing_asof(filings, pd.Timestamp("2025-04-01"))[2:4], [0, 0])

    def test_membership_end_is_exclusive(self):
        d = pd.DataFrame(
            {
                "symbol": ["A", "B", "C", "C"],
                "valid_from": [1, 2, 1, 1],
                "valid_to": [2, 3, 4, 4],
            }
        )
        self.assertEqual(list(members(d, 2).symbol), ["B"])

    def test_fold_purges_boundary_and_masks_labels(self):
        d = pd.DataFrame(
            [
                (n, -n, 1 - n, 1, True, "Mid" if i < 50 else "Large")
                for n in range(1, 112)
                for i in range(100)
            ],
            columns=["block", "origin", "end", "actual", "selected", "size"],
        )
        train, test = split(d, 50)
        self.assertEqual((len(train), len(test)), (6000, 500))
        self.assertEqual(train.end.max(), test.origin.min() - 1)
        forbidden = {"actual", "close", "trace", "entry", "end", "hit", "trainThrough"}
        for fields in [*FEATURES.values(), *RANKS.values()]:
            self.assertFalse(forbidden.intersection(fields))

    def test_rank_uses_only_same_day_and_excludes_probe(self):
        d = pd.DataFrame({k: [1, 2, 3, 0] for k in RANKS["ownership"]})
        d["origin"] = [1, 1, 2, 1]
        d["size"] = ["Mid", "Large", "Mid", "Outside"]
        ranked = rank_inputs(d)
        self.assertEqual(list(ranked.pct_r1), [-0.25, 0.25, 0.0, -0.5])

    def test_price_scale_does_not_explain_differences(self):
        x = np.arange(100, 130, dtype=float)[None, :]
        v = x * x
        np.testing.assert_allclose(technical(x, v), technical(x * 3, v * 7), atol=1e-10)


if __name__ == "__main__":
    unittest.main()
