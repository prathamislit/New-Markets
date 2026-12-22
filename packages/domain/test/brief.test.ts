import assert from "node:assert/strict";
import test from "node:test";
import {briefSections, composeBrief, type BriefObservation} from "../src/brief.ts";

const now = new Date("2026-11-30T12:00:00Z");
const sample = (section: BriefObservation["section"], quality: BriefObservation["evidence"]["quality"] = "verified"): BriefObservation => ({
  section, evidence: {id: section, value: "Fixed dated observation.", unit: "text",
    period: {kind:"instant",date:"2026-11-23"}, sourceUrl:"https://example.org/evidence",
    publishedAt:"2026-11-23T10:00:00Z", retrievedAt:"2026-11-23T11:00:00Z",
    asOf:"2026-11-23T10:00:00Z", quality},
});

test("keeps five ordered sections and missing feeds explicit", () => {
  const items = composeBrief([sample(briefSections[3]), sample(briefSections[0], "synthetic")], now);
  assert.deepEqual(items.map(item => item.title), briefSections);
  assert.deepEqual(items.map(item => item.status), ["synthetic","unavailable","unavailable","verified","unavailable"]);
  assert.equal(items[0]?.items[0]?.asOf, "2026-11-23T10:00:00Z");
  assert.equal(composeBrief([], new Date("2026-12-07T12:00:00Z"))[0]?.status, "unavailable");
});

test("rejects future, duplicate, insecure or malformed evidence", () => {
  const item = sample(briefSections[0]);
  assert.throws(() => composeBrief([item,item], now), /Duplicate/);
  assert.throws(() => composeBrief([{...item,evidence:{...item.evidence,sourceUrl:"http://example.org"}}], now), /Invalid brief/);
  assert.throws(() => composeBrief([{...item,evidence:{...item.evidence,asOf:"2026-12-01T00:00:00Z",
    retrievedAt:"2026-12-01T01:00:00Z"}}], now), /Invalid brief/);
});
