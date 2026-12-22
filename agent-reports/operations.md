# Operations execution report

Cloudflare Worker code claims each slot in transactional storage. A short lease prevents overlapping dispatch. Replays keep the same idempotency key. The receiver must persist completion before acknowledging it. Failed attempts and missed slots remain in durable counters.

## Integration contracts

- Configure one periodic Cron schedule. Match its interval with `TICK_INTERVAL_SECONDS`. Export `SchedulerHeartbeat` using SQLite Durable Object migration `new_sqlite_classes`. Bind it as `HEARTBEAT`.
- Configure `TICK_URL` and secret `TICK_SECRET`. POST carries `id`, `scheduledAt`, and `cron`. The idempotency header repeats `id`. Hex HMAC-SHA256 signs the attempt timestamp, dot, and raw body. The receiver checks a bounded timestamp and stable slot identity.
- A committed collection returns `{"status":"succeeded"}`. Its duplicate returns the same result. An accepted-but-unfinished request does not count as collection success.
- Configure Worker and GitHub secret `HEALTH_TOKEN`. The Worker exposes authenticated `GET /health`. It exposes no public scheduling path.
- Configure GitHub variables `HEARTBEAT_URL`, `DEPLOYED_SITE_URL`, and `VERIFY_ISSUER`. Two optional monitored counters default to zero. Review and record incidents before changing counter baselines.
- The verifier checks `/api/release-manifest` and `/api/company/:issuerId`. The first supplies commit, digest, deployment, schema, and date. The company response supplies dated evidence and HTTPS sources. Collection health is evaluated separately.
- The release job verifies a successful main-branch CI artifact. It checks the exact artifact hash before querying deployment. It does not deploy or promote any publication. SHA and digest describe the archived frontend build. Backend bundle provenance and signed approval promotion remain pending.
- The independent monitor runs twice hourly. A failed check appears in GitHub Actions separately from release failure. Confirm workflow notifications and monitor execution cadence before acceptance.

## Verification

| Check | Result |
| --- | --- |
| `node --experimental-strip-types --disable-warning=ExperimentalWarning --test workers/scheduler/test/scheduler.test.ts scripts/verify-deployment.test.ts` | 10 passed |
| Credential-free fixture replay across rollover clocks | Eight collector tests passed under each clock. No output files. |
| Release CLI with temporary artifact | Record and verify passed. Tampered bytes failed. |
| Ruby YAML parse of three GitHub workflows | Passed |
| `git diff --check` | Passed |
| Locked install, audit, frontend build and preview | Unverified locally. pnpm and registry were unavailable. |
| Worker preview and production scheduled runs | Unverified |
| Production manifest, real collection and delivery | Unverified |
| Free-tier usage, CPU measurement and unattended soak | Unverified |

No Gmail dependency was added. No cloud services were modified.
