# UI prototype

Implemented the React demo and six component tests.
Development loads fictional symbols and stale synthetic observations.
Production renders an unavailable state pending verified publication.
No portfolio payloads, localhost sessions, or trading actions exist.
Watchlist entries are static. Delivery and rules remain unsupported.
The market map compares volumes within each industry.
Search supports slash, arrow keys, Enter and Escape.
Company panels open routed dossiers with six ordered sections.
Industry shares and uncited analysis remain unavailable.

## Checks

Run from `apps/web`.

- `npm test` failed before and after implementation. Vitest was missing.
- `npm run build` failed. Vite was missing.
- `NODE_PATH="$(npm root -g)/vercel/node_modules" node test/check-bundle.cjs` passed.
  The offline check uses globally installed Vercel esbuild.
  Development, production and test sources bundled in memory.
  Production omitted three synthetic markers. Other bundles included them.
  External dependencies remained unresolved by design.

Actual Vite bundling, component execution and browser checks remain unverified.
No screenshots were captured. React dependencies were unavailable.
Desktop and mobile layouts still need visual review.
