import sys
import unittest
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from import_csv import preview_csv
from portfolio import Holding, Portfolio


class LocalPortfolioTests(unittest.TestCase):
    def test_preview_and_atomic_import(self):
        portfolio = Portfolio()
        portfolio.import_batch(preview_csv("issuer_id,quantity,currency\nissuer-a,2.5,INR\nissuer-b,1,INR\n"))
        self.assertEqual(portfolio.holdings()[0].quantity, Decimal("2.5"))
        with self.assertRaises(ValueError):
            portfolio.import_batch([Holding("issuer-c", Decimal("1")), Holding("issuer-d", Decimal("-2"))])
        self.assertEqual(len(portfolio.holdings()), 2)

    def test_rejects_ambiguous_or_dangerous_csv(self):
        for source in [
            "issuer_id,quantity\na,1\n",
            "issuer_id,quantity,currency\n=cmd,1,INR\n",
            "issuer_id,quantity,currency\na,1,USD\n",
            "issuer_id,quantity,currency\na,NaN,INR\n",
            "issuer_id,quantity,currency\na,1,INR\na,2,INR\n",
            "issuer_id,quantity,currency\na,1,INR,extra\n",
        ]:
            with self.subTest(source=source), self.assertRaises(ValueError):
                preview_csv(source)


if __name__ == "__main__":
    unittest.main()
