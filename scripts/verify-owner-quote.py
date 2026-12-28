"""Verify deployed private query without printing credentials or quote values."""

import json
import pathlib
import stat
import urllib.error
import urllib.request
from datetime import datetime, timezone

URL = "https://new-markets-canary.vercel.app/api/private-quote"
TOKEN = pathlib.Path(__file__).resolve().parents[1] / ".secrets" / "owner-token.txt"
BODY = b'{"symbol":"RELIANCE"}'


def request(token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(URL, BODY, headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=12) as response:
            return response.status, json.load(response), response.headers
    except urllib.error.HTTPError as error:
        return error.code, json.load(error), error.headers


def main():
    mode = TOKEN.stat().st_mode
    if not stat.S_ISREG(mode) or mode & 0o077:
        raise RuntimeError("Owner token file must be private")
    token = TOKEN.read_text().strip()
    if len(token) < 32:
        raise RuntimeError("Owner token missing")
    anonymous, _, _ = request()
    owner, data, headers = request(token)
    if anonymous != 401 or owner != 200 or data.get("status") != "informational":
        raise RuntimeError("Production owner gate or quote failed")
    if data.get("symbol") != "RELIANCE" or data.get("sourceUrl") != "https://mcp.nseindia.in/cmmkt/mcp":
        raise RuntimeError("Quote identity or source failed")
    if data.get("unit") != "INR_per_share" or not isinstance(data.get("stale"), bool):
        raise RuntimeError("Quote unit or freshness failed")
    observed = datetime.fromisoformat(data["asOf"].replace("Z", "+00:00"))
    if observed > datetime.now(timezone.utc) or "no-store" not in headers.get("Cache-Control", ""):
        raise RuntimeError("Quote timestamp or cache policy failed")
    print("Owner gate verified; dated personal quote available.")
    print("Observation:", data["asOf"], "stale:", data["stale"])


if __name__ == "__main__":
    main()
