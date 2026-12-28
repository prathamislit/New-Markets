# Remaining workstreams

Six workstreams remain before the requested product is operational. The
roadmap's Tasks 7–10 are partly or wholly open; earlier live-service gates
also remain open. Passing CI alone never closes an operational gate.

| # | Workstream | Current evidence | Gate to close |
| --- | --- | --- | --- |
| 1 | Source rights and NSE coverage | NSE MCP reuse denied in the reviewed policy; discovery and one stale observation | Written permission for exact uses, dated Nifty 50 roster, fresh deployed observations |
| 2 | Watchlist, brief, alerts, email | Synthetic UI, evaluation contracts, rights-gated email adapter | Durable owner state, configured scheduler and sender, confirmed live delivery |
| 3 | Private Mac portfolio | Encrypted store, CSV, Dock source | Provisioned device-only Keychain, live GUI, isolation and wake checks |
| 4 | Qwen and editorial approval | Source-fenced drafts and durable review queue | Real model benchmark, Mac review UI, signed export |
| 5 | Release operations | CI and fail-closed public shell | Deployed artifact match, rollback, seven-day unattended soak |
| 6 | Wider coverage and iPhone push | Planned only | Permitted Nifty 500 data, quotas, real-device notification checks |

The local model service is unavailable here. A review queue entry never
becomes approved automatically. Public reports require a Mac-local human
signature and independently verified rights.

## First two workstreams: operational gate

The 2026-12-28 rights review records explicit denial for automated NSE MCP
collection, retention, alerts, public display, and derivatives. The official
MCP notice restricts redistribution. A written agreement must identify the
permitted scopes and uses before these permissions change. Tool discovery
and private informational probing do not constitute that agreement.

The email adapter uses a separate provider, an idempotency key, an explicit
free-tier daily budget, verified evidence, and reviewed alert permissions.
It only records provider acceptance. Inbox delivery needs a signed provider
webhook or independent receipt reconciliation. No sender, recipient, worker,
owner-state store, production tick secret, or webhook is configured here.
Vercel currently has only a preview canary setting. The production alert
endpoint remains disabled. No live alerts or briefs are being delivered.

Cloudflare Workers Free permits SQLite-backed Durable Objects; the account,
namespace, Cron trigger, and health secret still require provisioning.
Resend's Free transactional quota is 100 daily and 3,000 monthly. The adapter
requires a verified sender domain and sending-only API key. Neither service
is connected to this project. Cloud collection cannot start without source
permissions and a fresh, validated deployed observation.
