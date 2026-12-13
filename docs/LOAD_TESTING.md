# API load testing

`tools/load-test.mjs` simulates logical users with bounded client concurrency. It is intentionally read-only and refuses non-local targets unless explicitly enabled.

## Local public smoke test

```bash
pnpm load:test -- --users 1000 --concurrency 100 --ramp-sec 10
```

This checks public health, catalog, app-version and readiness routes. It does not represent an authenticated user journey.

## Authenticated 100k-user simulation

Create access tokens only in a disposable staging database. Store them as either `[{"token": "..."}]` is not supported; use a plain array or `{ "tokens": ["...", "..."] }`:

```json
["access-token-1", "access-token-2"]
```

Then run:

```bash
pnpm load:test -- \
  --base-url https://staging.example/api/v1 \
  --tokens-file ./tmp/load-tokens.json \
  --users 100000 \
  --concurrency 500 \
  --ramp-sec 300
```

Set `LOAD_TEST_ALLOW_NONLOCAL=true` for a staging URL. Never use production tokens or run this against production. The output includes request rate, status counts, error rate and p50/p95/p99/max latency per route.

## Acceptance gates

Use the staging server and database sized like production. Before calling the result smooth, require:

- 0 unexpected 5xx responses and no connection-pool timeouts;
- p95 below 500 ms for read routes and p99 below 1 s;
- PostgreSQL CPU below 70%, no sustained pool saturation, and no lock queue growth;
- API memory stable during the run and for 15 minutes afterward;
- `/api/v1/ready` remains 200 and the scheduler continues ticking.

This harness models request load, not 100,000 simultaneous TCP connections. For connection-level capacity, repeat with a distributed load generator from multiple machines; a single laptop cannot produce a trustworthy 100k-connection result.
