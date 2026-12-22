# NSE Research Workspace

A personal research workspace for NSE-listed companies. Initial coverage targets the Nifty 50.

## Local development

Use Node.js 22.22.2 or newer and pnpm 10.12.1.

```sh
corepack enable
pnpm install
pnpm dev
```

| Command | Purpose |
| --- | --- |
| `pnpm test` | Run workspace unit and component tests |
| `pnpm --filter @nse/collectors test` | Run collector tests |
| `pnpm --filter @nse/domain test` | Run domain tests |
| `pnpm typecheck` | Check TypeScript across the workspace |
| `pnpm build` | Build the web app |
| `pnpm preview` | Serve the web build locally |
| `pnpm test:e2e` | Run Playwright browser tests |

Browser tests require Playwright's browser binaries. Install them with `pnpm exec playwright install chromium`.

## Project layout

| Directory | Responsibility |
| --- | --- |
| `apps/web` | Research interface and public API |
| `packages/domain` | Issuer contracts, evidence, and calculations |
| `packages/collectors` | Source adapters and freshness checks |
| `workers/scheduler` | Scheduled checks and collection heartbeat |
| `docs/superpowers` | System design and implementation plan |

Public reports require explicit approval. Public quotes require verified redistribution rights. Portfolio data stays on the Mac. Fixtures must carry a synthetic marker. Live collection and delivery require separate verification.

## Stage-one gate

The protected Vercel preview discovered both NSE MCP endpoints. A manual RELIANCE
observation returned an exchange timestamp, but was stale when checked. Bhavcopy
has only passed tool discovery. No public quote, scheduled collection, or live
company integration is enabled. Reviewed collection permissions and a fresh,
valid deployed observation remain required. Nifty 50 membership and industry
coverage need dated, verified source records before display. Synthetic fixture
results stay explicitly synthetic in freshness summaries.

NSE's [MCP notice](https://www.nseindia.in/nse-mcp) invites informational,
noncommercial apps. Its [terms](https://www.nseindia.in/static/nse-terms-of-use)
and [data policy](https://www.nseindia.in/static/market-data/nse-data-policy)
do not establish permission for this project's public redistribution,
persistent market-data storage, or unattended collection. Those capabilities
remain disabled pending a reviewed permission covering each exact use.
