# Remaining workstreams

Six workstreams remain before the requested product is operational. The
roadmap's Tasks 7–10 are partly or wholly open; earlier live-service gates
also remain open. Passing CI alone never closes an operational gate.

| # | Workstream | Current evidence | Gate to close |
| --- | --- | --- | --- |
| 1 | Source rights and NSE coverage | Personal queries permitted; automated reuse denied; one stale observation | Owner provision, dated Nifty 50 roster, fresh deployed observation; separate scheduled-use permission |
| 2 | Watchlist, brief, alerts, email | Synthetic UI, evaluation contracts, rights-gated email adapter | Durable owner state, configured scheduler and sender, confirmed live delivery |
| 3 | Private Mac portfolio | Encrypted store, CSV, Dock source | Provisioned device-only Keychain, live GUI, isolation and wake checks |
| 4 | Qwen and editorial approval | Source-fenced drafts and durable review queue | Real model benchmark, Mac review UI, signed export |
| 5 | Release operations | CI and fail-closed public shell | Deployed artifact match, rollback, seven-day unattended soak |
| 6 | Wider coverage and iPhone push | Planned only | Permitted Nifty 500 data, quotas, real-device notification checks |

The local model service is unavailable here. A review queue entry never
becomes approved automatically. Public reports require a Mac-local human
signature and independently verified rights.

## First two workstreams: operational gate

The 2026-12-28 rights review distinguishes personal, on-demand MCP queries
from scheduled collection and redistribution. NSE explicitly invites
individual informational dashboards through MCP. The owner-only quote
endpoint has no cloud storage and requires a long secret. Its feature flag
and secret are not provisioned. Public research remains original, sourced,
and separately approved; it cannot contain copied NSE data. Scheduled NSE
alerts remain disabled pending clarification of unattended use. Tool discovery
and private informational probing do not grant redistribution permission.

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
permissions and a fresh, validated deployed observation. Personal on-demand
queries can run while the Mac is off after owner authentication is provisioned.
