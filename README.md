# Global Durood Network

A single-repository Next.js 16 application for reading approved Durood
content, contributing deliberate counts, and viewing privacy-safe global
progress. PostgreSQL is authoritative; Redis is a rebuildable realtime,
ranking, presence, and rate-limit projection.

This repository is a production-shaped MVP, not yet a claim that the service
supports 100,000 users. That claim is gated by the checks in
[`docs/operations.md`](docs/operations.md).

## Local setup

Requirements: Node 26, pnpm 10.15.1, and Docker.

```bash
nvm use
pnpm install
cp .env.example .env.local
pnpm keys:generate
docker compose up -d
pnpm db:deploy
pnpm db:seed
pnpm dev
```

Copy the output of `pnpm keys:generate` into `.env.local`; do not commit it.
To bootstrap a super administrator, also set `SEED_ADMIN_EMAIL` and
`SEED_ADMIN_PASSWORD`; the generated `SEED_ADMIN_TOTP_SECRET` can be enrolled
in an authenticator before running the seed. Remove all bootstrap values after
the administrator is created.
The seed publishes religious content only when
`SEED_APPROVED_CONTENT=true`, which is an explicit acknowledgement that a
qualified human reviewed the text, translations, and usage rights.

Open `http://localhost:3000/en`. Urdu and Arabic use RTL layout; Hindi is
available at `/hi`.

> Prisma 7.9 currently prints an upstream Node support-matrix warning for
> Node 26. The project intentionally follows the requested Node 26 baseline;
> keep Prisma upgraded and re-run the full verification suite on each patch.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the Next.js development server |
| `pnpm test` | Run focused Node tests |
| `pnpm typecheck` | Generate Prisma Client and check TypeScript |
| `pnpm lint` | Run the Next.js ESLint rules |
| `pnpm build` | Create the production standalone build |
| `pnpm test:e2e` | Run Playwright against the latest production build |
| `pnpm env:check` | Validate production environment variables |
| `pnpm db:deploy` | Apply committed PostgreSQL migrations |
| `pnpm db:seed` | Seed content, badges, a season, and a global goal |
| `pnpm keys:generate` | Print local ES256 and application secrets |

## Architecture

```text
src/app/[locale]       Server-rendered pages and client interactions
src/app/api/v1         Versioned REST and realtime adapters
src/domain             Auth, counting, ranks, goals, devices, and admin rules
src/lib                PostgreSQL, Redis, time, HTTP, and security primitives
prisma                 Schema, migration, and explicit seed data
tests/load             k6 release-gate workload
```

Server-rendered pages call domain functions directly when data is needed.
External and client mutations use `/api/v1`. Counts are PostgreSQL `BIGINT`
values and always leave the API as decimal strings. Global day, week, and
month windows use `Asia/Kolkata`; a week starts Monday.

The browser counts optimistically and sends one batch after two seconds or ten
taps, capped at 25. The server owns actor identity, time, source, periods,
season, sharding, badges, and rate limits. Sequence retries are idempotent and
sequence gaps return `409`.

## Production checklist

- Supply human-approved religious text, translations, audio, artwork, and
  rights metadata.
- Configure pooled PostgreSQL, direct migration URL, Redis, R2, Google OAuth,
  Resend authentication email, Vercel Observability, and Sentry.
- Complete the security, accessibility, backup/restore, and load gates.
- Enable realtime and device ingestion through staged rollout flags only after
  their staging checks pass.

See [`docs/security.md`](docs/security.md) and
[`docs/operations.md`](docs/operations.md) for the release controls.
