"""Preview strict manual CSV imports before committing them locally."""
import csv
import io
from decimal import Decimal, InvalidOperation
from portfolio import Holding

HEADERS = ["issuer_id", "quantity", "currency"]


def preview_csv(source: str) -> list[Holding]:
    if len(source.encode("utf-8")) > 1_000_000:
        raise ValueError("CSV too large")
    reader = csv.DictReader(io.StringIO(source, newline=""), strict=True)
    if reader.fieldnames != HEADERS:
        raise ValueError("Invalid CSV headers")
    results: list[Holding] = []
    seen: set[str] = set()
    for row in reader:
        if len(results) >= 500 or None in row or any(value is None for value in row.values()):
            raise ValueError("Invalid CSV row")
        issuer = row["issuer_id"].strip()
        if not issuer or issuer[0] in "=+-@" or not issuer.replace("-", "").replace("_", "").isalnum():
            raise ValueError("Invalid issuer ID")
        if issuer in seen:
            raise ValueError("Duplicate issuer")
        seen.add(issuer)
        try:
            quantity = Decimal(row["quantity"])
        except InvalidOperation as exc:
            raise ValueError("Invalid quantity") from exc
        if not quantity.is_finite() or quantity <= 0 or row["currency"] != "INR":
            raise ValueError("Invalid quantity or currency")
        results.append(Holding(issuer, quantity))
    if not results:
        raise ValueError("Empty CSV")
    return results
