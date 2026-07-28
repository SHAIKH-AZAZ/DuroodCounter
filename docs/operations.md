# Operations runbook

## Deployment

- Use Node 26 and pnpm 10.15.1.
- Place Vercel Functions, pooled PostgreSQL, and Redis in the same region.
- Set `DATABASE_URL` to the pooled application URL and
  `DIRECT_DATABASE_URL` to the direct migration URL.
- Run `pnpm env:check`, `pnpm test`, `pnpm typecheck`, `pnpm lint`,
  `pnpm build`, and `pnpm test:e2e` before deployment.
- Run `pnpm db:deploy` once per release before shifting traffic.
- Keep realtime and device ingestion disabled until their staging gates pass.

The minute cron is secured by Vercel's `Authorization: Bearer $CRON_SECRET`
header. It must acquire the Redis lock and process outbox rows idempotently;
overlap and duplicate delivery are normal operating conditions.

## Observability

Every API error includes `x-request-id` and an `application/problem+json`
body. Application logs are structured JSON and must include that request ID,
actor ID when known, route, duration, and outcome. Alert on:

- acknowledged count errors or sequence-gap spikes;
- p95 write latency above 300 ms for five minutes;
- PostgreSQL saturation above 70%;
- outbox age above two minutes;
- Redis reconciliation drift;
- refresh-token reuse detection;
- cron lock contention across three consecutive invocations.

Forward Vercel logs to the production monitoring account and configure Sentry
before public traffic. Never send tokens, credentials, Durood text entered by
users, email addresses, phone numbers, or city values to analytics.

## Backup and restore

1. Enable managed PostgreSQL point-in-time recovery and daily backups.
2. Enable R2 object versioning and lifecycle rules for replaced media.
3. Treat Redis as disposable; rebuild it from PostgreSQL aggregates.
4. Restore the latest database backup into an isolated project.
5. Apply any later migrations, verify row counts and aggregate checksums, then
   rebuild Redis.
6. Verify login, one idempotent count retry, leaderboard privacy, audio
   access, and an audit-log lookup.
7. Record recovery point and recovery time. Complete one full drill before
   launch and at least quarterly afterward.

Raw operational logs retain 30 days, refresh sessions 30 days, and audit rows
at least one year. Confirm final retention and deletion behavior with the
applicable privacy review before launch.

## Load gates

Seed 100,000 synthetic users and 90 days of aggregates in an isolated
environment. Run `tests/load/counter.js` at 2,000 batches/second for ten
minutes and 5,000/second for the agreed spike window. Release claims require:

- zero lost or duplicated acknowledged counts;
- counter writes below 300 ms p95 and one second p99;
- cached reads below 150 ms p95;
- realtime staleness below two seconds p95;
- 10,000 simultaneous realtime connections;
- Redis reconstruction within five minutes;
- at least 30% compute, database-connection, and Redis headroom.

Roll out internally, invited beta, 10%, 50%, and 100%. At each stage verify
the rollback flags and stop if any gate regresses.
