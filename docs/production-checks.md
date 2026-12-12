# Production checks

## Deployment

Keep the pooled Neon DATABASE_URL for application traffic. Prisma uses up to five connections per process by default. A URL connection_limit overrides PRISMA_CONNECTION_LIMIT. Size this against peak worker count, connection budget and observed queue time. Monitor P2024 pool timeouts.

Review pending migrations with `npx prisma migrate status` using the direct migration endpoint. Test on staging and verify a backup before running `npx prisma migrate deploy`. The chronological index uses CREATE INDEX CONCURRENTLY and must run outside a transaction. Check for an invalid index if deployment is interrupted.

Run `node --env-file=.env scripts/check-redis.mjs` locally or `node scripts/check-redis.mjs` in the deployed environment. Expect PONG success. Check the Upstash REST hostname and DNS if ENOTFOUND persists. Concurrent catalog requests share work within each process. Separate instances can still fill the same key.

Filter hosting logs for JSON event server_error. Configure alerts for P2024 and increases in server_error, HTTP 5xx, and product-cache invalidation warnings. The Next hook covers uncaught request errors. Product, checkout and admin exception handlers report caught failures too.

## Checkout regression

Use Node 24 and an empty disposable PostgreSQL database named bh_test on 127.0.0.1. The script leaves synthetic rows for inspection. In a fresh PowerShell session, substitute the local port and credentials.

```powershell
$env:CHECKOUT_TEST_URL = 'postgresql://user:password@127.0.0.1:5432/bh_test'
$env:DATABASE_URL = $env:CHECKOUT_TEST_URL
npx prisma db push --skip-generate
node scripts/test-checkout.mjs
npm test
```

The script calls the checkout handler directly with Redis disabled and Firebase stubbed. It tests PostgreSQL concurrency. Measure HTTP latency separately on staging.

## Encrypted backups

The GitHub Actions workflow runs at 02:17 UTC daily on the default branch and retains encrypted artifacts for 14 days. Enable Actions and configure the following before deployment.

- Set the repository secret BACKUP_DATABASE_URL to a direct, TLS-enabled PostgreSQL URL with access to all data needed by pg_dump. Use libpq-compatible parameters.
- Generate a key pair offline with `age-keygen -o recovery.key`. Store the private key securely outside the repository and runner. Put only the public age1 recipient in repository variable BACKUP_AGE_RECIPIENT.
- Run Encrypted PostgreSQL backup manually, enable failure notifications and download the artifact. Verify a restore to an empty isolated database before relying on the schedule. Keep an independent copy for longer retention.

```sh
age -d -i recovery.key -o restored.dump database.dump.age
pg_restore --exit-on-error --no-owner --no-acl --dbname="$EMPTY_RESTORE_URL" restored.dump
```

Compare order counts, item counts, latest timestamps and constraints with the snapshot. Protect and remove decrypted files after verification. This logical dump excludes cluster roles, Firebase and external images.
