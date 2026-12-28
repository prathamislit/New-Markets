import React from "react";
import {asOf, pct, type Company} from "./fixture";

export function EvidencePopover({company:c}:{company:Company}) {
  return <details>
    <summary>₹{c.price} · {pct(c.change)} · {c.volume}M shares · Evidence</summary>
    <p>Source · synthetic snapshot / {c.id}</p>
    <p>As of {asOf} · Stale</p>
    <p>INR per share · daily change · volume in million shares</p>
    <p>No exchange verification. No external source URL.</p>
  </details>
}
