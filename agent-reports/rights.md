# Rights gate

Added `@nse/rights`, with no runtime dependencies. Entries are scoped by provider and content category. Each use requires explicit permission and a current review. Entries record terms, review date, expiry, and optional curated public source links.

The public serializer projects permitted content and curated links. It omits denied quotes, weights, constituents, and excerpts. Derived charts require explicit redistribution rights for every supplied input. Callers must classify content and supply complete provenance.

## Verification

- `node --experimental-strip-types --test packages/rights/test/*.test.ts` failed before implementation. The module did not exist.
- The same command passed all six tests after implementation.
- `npm test --prefix packages/rights` also passed six tests.
- `git diff --check` reported no whitespace errors.

No production permission grants were added. Vercel routes, build artifacts, caches, and publication workflows were outside this change. Typechecking remains unverified because TypeScript is unavailable locally.
