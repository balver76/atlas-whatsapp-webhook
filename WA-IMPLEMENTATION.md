# WA-FIX-01 and WA-HEALTH-01

## A. Baseline

- Repository: balver76/atlas-whatsapp-webhook. Clean main checkout at ce31ac7c0f2d3cffadcb7915a07e961fc1aa5870. The original desktop workspace is a separate repository. The isolated clone contained only main and origin/main. No feature commits or local edits were present. The baseline already had a 10-minute old-message filter and a 24-hour Redis event marker.
- Public GitHub Production record 4613173974 references the baseline SHA and the Vercel deployment hostname atlas-whatsapp-webhook-gw1i6obv1-bulent-alvers-projects.vercel.app. Record 4606952031 references 999a32531e73cee374d624b934c4586f80cab039 and atlas-whatsapp-webhook-i5udnckba-bulent-alvers-projects.vercel.app. These are historical records. The reported December restoration deployment ID, current alias target and exact rollback eligibility require Vercel dashboard access. Public GET to /api/webhook returned HTTP 403 from Vercel without a verification token.
- Verified a complete-history Git bundle at C:/Users/balve/AppData/Local/Temp/atlas-wa-a11427e2-baseline.bundle using git bundle verify. The clone and bundle contain Git-tracked public source. The clean clone had no local production environment file or customer data to include.
- Vercel documents automatic production deployment for production-branch pushes or merges and preview deployments for other branches by default. Actual project linkage and branch settings remain unverified. [Vercel Git](https://vercel.com/docs/git)

## B. Implementation

- Booking changes are in api/webhook.js and lib/booking.js. They add the requested welcome, sequential prompts, UK validation, legacy compatibility, contact and pricing notices, request confirmation, completion state, per-sender serialization and email idempotency. The existing notification field values and routing are retained, using a plain-text body.
- lib/redis.js and lib/config.js share dependency configuration with api/health.js. The health route checks configuration, Redis, and Meta read-only connectivity and access. vercel.json bounds the endpoint invocation. WA_GRAPH_VERSION defaults to the inherited v20.0. Live compatibility and the read-only permission of the current token are unverified.
- scripts/wa-health.js and .github/workflows/wa-health.yml implement the external runner and sanitized heartbeat. Healthchecks is responsible for missed runs, incident state, deduplication, recovery and email. Go-live requires provider-side setup and verification, including the requested alert fields and delivery failure visibility. Availability of an approved existing account has not been established.
- package.json and test/atlas.test.js add the zero-dependency test entry point. README.md contains deployment, incident escalation and rollback instructions.

## C. Acceptance results

22 tests passed, 0 failed. Coverage combines pure validation unit tests with local webhook, health route and runner integration tests using in-memory dependency mocks. The mocks do not validate actual Redis Lua execution on Upstash, Vercel runtime configuration, Meta permissions or notification delivery. The public route check in section A was read-only.

### WA-FIX-01

| Criterion | Result |
| --- | --- |
| 1 Welcome | PASS |
| 2 Single question sequence | PASS |
| 3 Successful booking request | PASS, mocked |
| 4 Multiline multiple fields | PASS |
| 5 Multiline postal address | PASS |
| 6 Missing journey time | PASS |
| 7 Invalid date | PASS |
| 8 Past date | PASS |
| 9 Past same-day time | PASS |
| 10 Invalid or ambiguous time | PASS |
| 11 UK timezone and DST | PASS |
| 12 Valid passenger count | PASS |
| 13 Invalid passenger count | PASS |
| 14 Over proposed capacity | PASS locally, capacity decision pending |
| 15 YES | PASS, mocked |
| 16 NO | PASS |
| 17 Repeated YES | PASS |
| 18 Thank you | PASS |
| 19 Thanks | PASS |
| 20 OK | PASS |
| 21 Intentional new booking | PASS |
| 22 Duplicate events | PASS, mocked |
| 23 Simultaneous events | PASS, mocked |
| 24 Old events | PASS |
| 25 Legacy sessions | PASS, mocked representative fixtures |
| 26 Notification generation and delivery call | PASS, mocked |
| 27 Duplicate email prevention | PASS, mocked idempotent acceptance |
| 28 Pricing notice | PASS |
| 29 Office telephone | PASS |
| 30 Request and booking distinction | PASS |
| 31 Regression coverage | PASS locally; live delivery NOT RUN |

### WA-HEALTH-01

| Criterion | Result |
| --- | --- |
| 1 Redis connectivity | PASS, mocked |
| 2 Temporary key | PASS, mocked |
| 3 Temporary TTL | PASS, command verified |
| 4 Read and verify | PASS, mocked |
| 5 Delete temporary key | PASS, mocked |
| 6 Redis connectivity failure | PASS, mocked |
| 7 Read and write failures | PASS, mocked |
| 8 Invalid and missing environment | PASS |
| 9 Unauthorised request | PASS |
| 10 Authorised request | PASS, mocked |
| 11 Timeout | PASS, simulated |
| 12 Controlled retry | PASS, mocked |
| 13 Concurrent probe protection | PASS, mocked |
| 14 Scheduled execution | BLOCKED, default-branch scheduler and permissions unverified |
| 15 Missed-run detection | BLOCKED, external account and configuration required |
| 16 Application outage detection | PASS, simulated external request failure |
| 17 Independent alert during Redis outage | BLOCKED, failure signal passed locally, email unverified |
| 18 Independent alert during Vercel outage | BLOCKED, failure signal passed locally, email unverified |
| 19 Failure notification generation | BLOCKED, provider-side actual email unverified |
| 20 Notification deduplication | BLOCKED, provider-side incident behavior unverified |
| 21 Recovery notification | BLOCKED, provider-side recovery unverified |
| 22 Notification failure handling | BLOCKED, heartbeat submission errors passed locally, email failure visibility unverified |
| 23 Record retention | BLOCKED, published provider bounds documented, account settings unverified |
| 24 Session isolation | PASS, mocked |
| 25 No bookings | PASS, mocked |
| 26 No WhatsApp sends | PASS, read-only mock |
| 27 No credential exposure | PASS in local response and tracked-diff checks |
| 28 Regression | PASS locally; live monitoring NOT RUN |

## D. Provider and cost assessment

Official documentation checked 10 December 2026. Production subscription tiers, balances, quotas consumed, Meta token scope and account settings were inaccessible.

- **Vercel.** Hobby is personal and non-commercial. Pro starts at $20/month plus applicable usage. Vercel Cron runs in UTC, with Hobby limited to daily frequency and hourly scheduling precision. The candidate uses GitHub Actions to probe externally. Its health function is capped at 30 seconds, within the published Fluid Compute limits. Pro includes usage credits and additional requests or compute can be billable. Actual project settings are unverified. [Hobby](https://vercel.com/docs/plans/hobby) · [Pricing](https://vercel.com/pricing) · [Cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing) · [Function duration](https://vercel.com/docs/functions/configuring-functions/duration) · [Compute pricing](https://vercel.com/docs/functions/usage-and-pricing)
- **Upstash.** Free lists 500,000 commands/month, 250 MB and 10 GB/month. Upstash reports deleting inactive free databases after approximately 30 days and retaining a backup for restore through its console. The terms reserve inactivity deletion rights. Free is marketed for prototypes and hobby projects and no blanket commercial-use assurance was established for this account. For a production alternative, PAYG lists $0.20 per 100K commands and usage-based storage and transfer. Fixed starts at $10/month for 250 MB plus applicable read regions. A routine monitoring run makes five REST commands, or 150 in 30 days, plus up to two Redis operations inside the cleanup script per run if metered separately. A probe retry adds up to three requests. At the PAYG command rate the routine increment is under $0.001/month, excluding baseline traffic, storage and transfer. Monitoring does not guarantee retention. [Pricing](https://upstash.com/pricing/redis) · [Inactivity FAQ](https://upstash.com/docs/redis/help/faq) · [Terms](https://upstash.com/trust/terms)
- **GitHub Actions.** The repository is public. Standard hosted runners are free for public repositories within the service terms. Scheduled workflows use the default branch and can be delayed, dropped, or disabled after inactivity. Actions history is bounded by the repository policy. [Billing](https://docs.github.com/en/actions/concepts/billing-and-usage) · [Scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
- **Healthchecks.io.** Hobbyist lists $0, 20 checks and 100 ping entries per check. Its FAQ explicitly illustrates use on company infrastructure. Business lists $20/month and 1,000 ping entries per check. Ping and alert handling are separate from Vercel and Redis. Account availability, email routing and actual delivery remain unverified. [Pricing](https://healthchecks.io/pricing/) · [FAQ](https://healthchecks.io/faq/) · [Monitoring and email](https://healthchecks.io/docs/)
- **Meta and email.** The health check makes a read-only phone metadata request and sends zero WhatsApp messages or templates, for $0 estimated incremental messaging fees. Booking notification volume continues to depend on customer requests. Healthchecks email is included with its service and does not use Resend. Resend API acceptance is deduplicated for 24 hours, with no claim of exactly-once mailbox delivery. Plan and existing usage are unverified. [Meta API](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview) · [Phone management](https://developers.facebook.com/docs/whatsapp/business-management-api/guides) · [WhatsApp pricing](https://business.whatsapp.com/products/platform-pricing) · [Resend pricing](https://resend.com/pricing) · [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)
- **Total.** About $0 incremental per month if current commercial hosting is suitable and the free external option is approved, excluding usage overages. If hosting or Redis must change, budget about $20/month for Vercel Pro plus PAYG Redis usage, or $30/month with entry fixed Redis before read regions, usage charges and tax. Add $20/month only if the owner chooses Healthchecks Business. No services were activated.

## E–I. Isolation, Git and release

All changes are local to feature/wa-fix-01-health-01. The original workspace, production credentials, production Redis data and customer sessions were left intact. No WhatsApp messages, notification emails or bookings were generated on live services. There was no push, pull request, deployment or paid activation. See Git log on the implementation branch for the candidate SHA and commit history.

The release and rollback runbooks are in [README.md](README.md). Vercel alias restoration is documented against the provider procedure, but rollback eligibility and session handling across a real rollback have not been rehearsed. [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback)

Owner gates are the Vercel and Upstash account details and rollback reference, the fleet cutoff, live Meta token and version compatibility, Healthchecks configuration and independent alert delivery, and separately authorized release and smoke testing. If provider email omits required detail or cannot surface failed delivery, an approved independent alerting integration is still required.

**WA-FIX-01 & WA-HEALTH-01 — OWNER REVIEW REQUIRED — OUTSTANDING BLOCKERS**

**PRODUCTION DEPLOYMENT — NOT AUTHORISED**
