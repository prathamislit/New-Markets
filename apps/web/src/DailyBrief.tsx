import React from "react";
import {companies} from "./fixture";

import {breadth} from "./market";

export function DailyBrief(){
  const {up, down, unchanged} = breadth(companies);
  return <><h1>Daily Research Brief</h1>
    {[
      ["Indian moves and breadth", "Synthetic sample only · "+up+" advances / "+down+" declines / "+unchanged+" unchanged"],
      ["RBI policy, rates, rupee", "Policy and currency feeds unavailable."],
      ["Global transmission to India", "No verified global observations."],
      ["Company earnings, filings, deals", "Issuer feeds unavailable."],
      ["Upcoming catalysts and watchlist risks", "Event calendar unavailable. Watchlist snapshot stale."],
    ].map(([title,body])=><article key={title}><h2>{title}</h2><p>{body}</p></article>)}
  </>
}
