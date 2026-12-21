# Orchestration ledger

Spec: `docs/superpowers/specs/2026-12-20-nse-research-workspace-design.md`
Plan: `docs/superpowers/plans/2026-12-20-nse-research-workspace.md`
Branch: `feature/nse-workspace`; new local Git repository.

## Parallel wave 1

| Agent | Scope | Files owned | Status |
| --- | --- | --- | --- |
| setup | Workspace and package manifests | Root configs, package manifests | Running |
| planning | Plan feasibility and sequencing | Review report only | Running |
| feedback | Acceptance rubric | Review report only | Complete; not yet adjudicated |
| domain | Issuer/evidence/analysis core | `packages/domain/src`, tests | Running |
| collectors | MCP client and source adapters | `packages/collectors/src`, tests | Running |
| ui | Terminal interaction prototype | `apps/web/src`, tests | Running |
| operations | Scheduler and release gates | `workers/scheduler/src`, tests, workflows | Running |

## Rulings

- Separate file ownership permits parallel construction. Root integrates interfaces and tests afterward. A completed agent report does not imply a tested release.
- The first local environment cannot resolve npm registry DNS. Node built-in tests may still verify domain and collectors. Web build remains unverified until dependencies install.
- Synthetic UI fixtures are development/test only. Production renders unavailable states until verified API data exists.
- The connected ChatGPT NSE MCP cannot be reused as deployed credentials. Collectors test the public endpoint separately from each runtime.
- No external account changes or deployments occur in wave 1. The user authorized building, but release evidence must precede publication.

## Preflight interface review

| Tasks | Interface overlap | Current decision |
| --- | --- | --- |
| 1, 2, 3 | Collectors consume issuer/evidence contracts | Domain owns types; root wires imports after both reports. |
| 2, 4 | Domain files and tests | One domain owner implements both as a unit. |
| 3, 6 | Collection feeds alert rules | Alert implementation follows normalized source output. |
| 4, 5 | Derived metrics appear in dossier | UI prototypes unavailable/synthetic states; root wires real values. |
| 5, 7, 8 | UI touches private portfolio and review | Later tasks own new components, avoiding current UI files until integration. |
| 6, 9 | Scheduler heartbeat and release health | Operations owns scheduler skeleton; root integrates provider and deployed probes. |
| 8, 9 | Approved artifact and publication manifest | Explicit approval digest gates promotion. |
| 9, 10 | Coverage expansion and release | Expand after Nifty 50 release evidence. |

## Evidence requirements

For each merged task: inspect diff, read agent report, run available tests, review specification coverage, and record remaining limitations. No green release status until live collection, actual email delivery, deployed version match, and seven-day unattended observation.
