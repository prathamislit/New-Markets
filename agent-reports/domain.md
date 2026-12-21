# Domain contracts and deterministic analysis

## Implemented

- Effective-dated issuer lookup rejects ambiguous symbols and names.
- Security listing history keeps security and issuer identifiers separate.
- Evidence validation checks units, timestamps, periods, and duplicate IDs.
- Claims carry deterministic IDs, formulas, and evidence references.
- Free cash flow handles explicit capex sign and scale.
- Sector share requires a versioned, complete NSE industry universe.
- Sector share records numerator, denominator evidence, basis, and period.
- Moving averages require dated split and bonus action coverage.
- Technical results record whether adjustment is supported.

## Verification

Commands ran from `packages/domain` using Node v22.23.1.

| Command | Result |
| --- | --- |
| `node --disable-warning=ExperimentalWarning --experimental-strip-types --test test/*.test.ts` | Before implementation, both suites failed with `ERR_MODULE_NOT_FOUND`. |
| `npm test` | 10 passed, 0 failed. |

## Boundaries

- Fixtures contain synthetic names and source links.
- The parent owns the official Nifty 50 map.
- Live peer completeness depends on authoritative industry membership.
- Technical calculations require caller-supplied daily observations and verified coverage.
- Moving-average windows count observations. Session-calendar checks belong upstream.
- Production sources and coverage remain unverified by these tests.
