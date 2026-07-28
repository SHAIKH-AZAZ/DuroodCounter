# Load checks

Run against an isolated seeded environment:

```bash
k6 run -e BASE_URL=https://staging.example.com -e COUNT_RATE=2000 \
  -e DURATION=10m tests/load/counter.js
```

Use `COUNT_RATE=5000` for the short spike gate. The script asserts zero failed
acknowledgements, p95 below 300 ms, and p99 below one second. Realtime
connections can be checked with:

```bash
k6 run -e BASE_URL=https://staging.example.com -e CONNECTIONS=10000 \
  tests/load/realtime.js
```

Redis-rebuild gates require the deployed Vercel/Redis environment and are
tracked in `docs/operations.md`.
