# Nifty 50 membership manifest

No real constituent list is bundled. Collection and redistribution rights remain
unverified. Do not infer industry membership from index membership.

The versioned `Nifty50Manifest` contract lives in
`packages/domain/src/issuer.ts`. A future manifest needs exactly 50 distinct,
verified security IDs active on its `asOf` date. Each record carries its own
effective interval, official source URL, publication time, and retrieval time.
All 50 IDs must resolve to one active NSE security listing. Validation rejects
partial lists, test data, duplicates, and missing listing identities.

The current tests fabricate identifiers solely to verify these rejection rules.
