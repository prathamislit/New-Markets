import {strict as assert} from "node:assert";
import {test} from "node:test";
import {evaluateAlert, type AlertObservation, type AlertRule} from "../src/alerts.ts";

const row: AlertObservation = {
  issuerId: "issuer-1", session: "2026-12-18", asOf: "2026-12-18T10:00:00Z",
  stale: false, price: 101, changePercent: 2.5, volumeRatio: 3,
  sourceUrl: "https://example.org/evidence/1",
};
const rule: AlertRule = {id: "r1", issuerId: "issuer-1", kind: "price-above", threshold: 100, enabled: true};
const now = new Date("2026-12-18T10:05:00Z");

test("alerts only on a fresh crossing and creates a stable session key", () => {
  const event = evaluateAlert(rule, row, now, {...row, price: 99, asOf: "2026-12-18T09:55:00Z"});
  assert.equal(event?.key, JSON.stringify(["r1", "issuer-1", "2026-12-18", "price-above", 100]));
  assert.equal(event?.sourceUrl, row.sourceUrl);
  assert.equal(evaluateAlert(rule, {...row, asOf: "2026-12-18T10:01:00Z"}, now, row), undefined);
  assert.equal(evaluateAlert(rule, {...row, session: "2026-12-21", asOf: "2026-12-21T10:00:00Z"}, new Date("2026-12-21T10:05:00Z"), row), undefined);
  assert.notEqual(evaluateAlert({...rule, threshold: 100.5}, row, now, {...row, price: 99, asOf: "2026-12-18T09:55:00Z"})?.key, event?.key);
  assert.equal(evaluateAlert(rule, {...row, stale: true}, now), undefined);
});

test("supports downside, absolute moves, and volume thresholds", () => {
  assert.equal(evaluateAlert({...rule, kind: "price-below", threshold: 102}, row, now, {...row, price: 103, asOf: "2026-12-18T09:55:00Z"})?.value, 101);
  assert.equal(evaluateAlert({...rule, kind: "move-absolute", threshold: 2}, row, now, {...row, changePercent: -1, asOf: "2026-12-18T09:55:00Z"})?.value, 2.5);
  assert.equal(evaluateAlert({...rule, kind: "volume-spike", threshold: 2}, row, now, {...row, volumeRatio: 1, asOf: "2026-12-18T09:55:00Z"})?.value, 3);
});

test("rejects mismatched identity, disabled rules, and invalid data", () => {
  assert.equal(evaluateAlert(rule, {...row, issuerId: "issuer-2"}, now), undefined);
  assert.equal(evaluateAlert({...rule, enabled: false}, row, now), undefined);
  assert.equal(evaluateAlert(rule, {...row, price: Number.NaN}, now), undefined);
  assert.equal(evaluateAlert(rule, {...row, sourceUrl: "http://example.org"}, now), undefined);
  assert.equal(evaluateAlert(rule, {...row, sourceUrl: "https://"}, now), undefined);
  assert.equal(evaluateAlert(rule, row, new Date("2026-12-18T10:16:00Z")), undefined);
  assert.equal(evaluateAlert(rule, row, new Date("2026-12-18T09:59:00Z")), undefined);
  assert.equal(evaluateAlert(rule, row, now, {...row, asOf: "2026-12-18T10:01:00Z"}), undefined);
});
