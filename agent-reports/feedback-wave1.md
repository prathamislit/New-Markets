# Wave 1 acceptance review

No current public quote or portfolio leak identified. Production main.tsx renders only an unavailable state. Portfolio.tsx contains static guidance. Six rights tests passed independently. The esbuild smoke check passed all three entries. Vite, React and browser behavior remain unverified here.

## P0 before enabling publication

- packages/rights/src/index.ts, serializePublicResearch. Original analysis accepts arbitrary strings with display permission alone. No approval digest or complete claim lineage is required. A permitted analysis can repeat a denied quote. Require a verified immutable approval and validated claim inputs upstream. Test altered text, missing approval and missing restricted inputs. Reject each before writing artifacts.
- apps/web/test/check-bundle.cjs substitutes DEV and checks three strings. Dependencies remain external. Scan actual production chunks, maps and route responses. Reject fixture symbols, private canaries and denied values. Test network and telemetry during local imports. The portfolio component test only excludes forms and inputs.

## P1 before accepting the interface

- packages/rights/src/index.ts drops per-item source identity. Global links include denied items and lack metric associations. Bind each public metric to approved evidence metadata. Test two providers sharing one scope plus a denied item. Verify individual links, units, observation times and stale labels.
- apps/web/src/App.tsx and CompanyPanel.tsx compete for focus. Navigation focuses main while the modal remains open. Cleanup then restores the previous trigger. Test slash, search, Enter, then dossier by keyboard. Focus the new heading after dismissal. Restore trigger only on cancellation.
- MarketMap.tsx and DailyBrief.tsx count unchanged prices as declines. Map classes exceed defined ranges beyond ±3% or fractional volumes. Test 0%, ±4%, 0.5M and 8.5M. Separate unchanged observations and clamp legend bins.
- Watchlist.tsx lists five fixed symbols without editable rules. CompanyPanel.tsx and Dossier.tsx expose placeholders. Verify saved state, dated events and sourced facts before milestone acceptance. Six dossier headings and brief ordering match the design.
