"""Mac-only portfolio draft. No disk, network, or cloud serialization."""
from dataclasses import dataclass
from decimal import Decimal


@dataclass(frozen=True)
class Holding:
    issuer_id: str
    quantity: Decimal
    currency: str = "INR"


class Portfolio:
    def __init__(self) -> None:
        self._holdings: dict[str, Holding] = {}

    def replace(self, holding: Holding) -> None:
        if not holding.issuer_id.strip() or holding.quantity <= 0 or not holding.quantity.is_finite():
            raise ValueError("Invalid holding")
        if holding.currency != "INR":
            raise ValueError("Currency mismatch")
        self._holdings[holding.issuer_id] = holding

    def import_batch(self, holdings: list[Holding]) -> None:
        if len({h.issuer_id for h in holdings}) != len(holdings):
            raise ValueError("Duplicate issuer")
        candidate = Portfolio()
        candidate._holdings = self._holdings.copy()
        for holding in holdings:
            candidate.replace(holding)
        self._holdings = candidate._holdings

    def holdings(self) -> tuple[Holding, ...]:
        return tuple(self._holdings.values())
