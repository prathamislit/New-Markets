import {validateEvidence, type Evidence} from "./source.ts";

export const briefSections = [
  "Indian moves and breadth",
  "RBI policy, rates, rupee",
  "Global transmission to India",
  "Company earnings, filings, deals",
  "Upcoming catalysts and watchlist risks",
] as const;

export type BriefSection = typeof briefSections[number];
export interface BriefObservation {
  section: BriefSection;
  evidence: Evidence<string>;
}
export interface BriefEntry {
  title: BriefSection;
  status: "verified" | "partial" | "synthetic" | "unavailable";
  items: readonly {text: string; sourceUrl: string; asOf: string; quality: Evidence<string>["quality"]}[];
}

/** Dated, ordered brief projection. Missing feeds never borrow another section. */
export function composeBrief(observations: readonly BriefObservation[], now: Date): readonly BriefEntry[] {
  const ids = new Set<string>();
  const groups = new Map<BriefSection, BriefObservation[]>();
  if (!Number.isFinite(now.valueOf())) throw new TypeError("Invalid brief clock");
  for (const observation of observations) {
    if (!briefSections.includes(observation.section)) throw new TypeError("Unknown brief section");
    validateEvidence(observation.evidence);
    if (observation.evidence.unit !== "text" ||
      new URL(observation.evidence.sourceUrl).protocol !== "https:" ||
      Date.parse(observation.evidence.asOf) > now.valueOf()) throw new TypeError("Invalid brief evidence");
    if (ids.has(observation.evidence.id)) throw new Error("Duplicate brief evidence ID");
    ids.add(observation.evidence.id);
    const section = groups.get(observation.section) ?? [];
    section.push(observation);
    groups.set(observation.section, section);
  }
  return briefSections.map(title => {
    const entries = groups.get(title) ?? [];
    const status = entries.length === 0 ? "unavailable" :
      entries.some(item => item.evidence.quality === "synthetic") ? "synthetic" :
      entries.some(item => item.evidence.quality !== "verified") ? "partial" : "verified";
    return {title, status, items: entries.map(({evidence}) => ({text: evidence.value,
      sourceUrl: evidence.sourceUrl, asOf: evidence.asOf, quality: evidence.quality}))};
  });
}
