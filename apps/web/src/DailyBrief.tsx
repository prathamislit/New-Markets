import React from "react";
import {companies} from "./fixture";

import {breadth} from "./market";
import {composeBrief, briefSections} from "../../../packages/domain/src/brief.ts";

export function DailyBrief(){
  const {up, down, unchanged} = breadth(companies);
  const brief = composeBrief([{section:briefSections[0], evidence:{
    id:"synthetic-breadth-2026-11-23", value:`Synthetic sample only · ${up} advances / ${down} declines / ${unchanged} unchanged`,
    unit:"text", period:{kind:"instant",date:"2026-11-23"}, sourceUrl:"https://example.invalid/fixture",
    publishedAt:"2026-11-23T10:00:00Z", retrievedAt:"2026-11-23T10:01:00Z",
    asOf:"2026-11-23T10:00:00Z", quality:"synthetic",
  }}], new Date("2026-12-01T00:00:00Z"));
  return <><h1>Daily Research Brief</h1>
    {brief.map(section=><article key={section.title}><h2>{section.title}</h2>
      <p>{section.status === "unavailable" ? "Verified coverage unavailable." : section.items[0]?.text}</p>
      <small>{section.status === "synthetic" ? "Synthetic fixture · 23 Nov 2026 · never published" :
        section.status === "unavailable" ? "No dated source" : `As of ${section.items[0]?.asOf}`}</small>
    </article>)}
  </>
}
