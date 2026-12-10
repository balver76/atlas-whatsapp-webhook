# WA-FIX-01 and WA-HEALTH-01 — Stage 2

## Result

Groups of one through eight continue through the normal booking flow. Groups of nine or more continue with an advisory in the confirmation summary that multiple vehicles may be needed and that the office confirms availability. The office email includes the exact passenger count. There is no fleet-based cap and no automatic multi-vehicle price. Invalid counts and counts outside the safe-integer range are rejected so they cannot be silently rounded.

The original 22 tests and six targeted additions passed, for 28 total and zero failures. The added cases verify the eight/nine boundary and a 120-person group through the office email, provider rejection followed by a new YES, a Redis commit failure after email acceptance, legacy pickup and date correction, late acknowledgements after TTL expiry, and external timeout reporting. The test file uses synthetic input, in-memory Redis and simulated HTTP dependencies. No production probes, messages or emails ran in Stage 2.

## Complete acceptance matrix

| Booking criterion | Result and evidence |
| --- | --- |
| 1 Welcome | PASS — exact candidate welcome assertion |
| 2 One question per step | PASS — local webhook conversation |
| 3 Successful sequential request | PASS — mocked webhook and Resend |
| 4 Multiline/multiple fields | PASS — labeled and unlabelled example fixtures |
| 5 Legitimate multiline address | PASS — fixture retained in state and summary |
| 6 Missing time | PASS — remains at time step |
| 7 Invalid calendar date | PASS — February fixture |
| 8 Past date | PASS — London date comparison |
| 9 Past same-day time | PASS — parser and webhook recovery fixture |
| 10 Invalid or ambiguous time | PASS — bad hours, minutes and DST overlap |
| 11 UK GMT/BST | PASS — offset, midnight, spring gap and autumn overlap |
| 12 Valid passenger count | PASS — includes 8, 9 and 120 |
| 13 Invalid passenger count | PASS — invalid, zero, negative, fractional and out-of-range input |
| 14 Larger party handling | PASS — accepts 9 and 120, warns on possible multiple vehicles and preserves count |
| 15 YES | PASS — mocked accepted email and acknowledgement |
| 16 NO | PASS — cancellation with zero emails |
| 17 Repeated YES | PASS — completed request stays closed |
| 18 Thank you | PASS — no new request |
| 19 Thanks | PASS — includes late message after expiry |
| 20 OK | PASS — no new request |
| 21 Intentional new booking | PASS — explicit start after completion |
| 22 Duplicate events | PASS — mocked processed marker |
| 23 Simultaneous events | PASS — mocked atomic sender lease |
| 24 Old events | PASS — older than ten minutes ignored |
| 25 Existing sessions | PASS — legacy pickup and confirmation fixtures; live production sessions NOT RUN |
| 26 Notification generation and delivery | PASS — mocked payload and API acceptance; live delivery NOT RUN |
| 27 Duplicate email prevention | PASS — same key and payload after unknown acceptance or Redis write failure; provider delivery NOT RUN |
| 28 Airport and Central London notice | PASS — summary assertion |
| 29 Office number | PASS — summary assertion |
| 30 Request vs confirmed booking | PASS — acknowledgement and larger-party advisory |
| 31 Regression | PASS — all local tests; production smoke test NOT RUN |

| Health criterion | Result and evidence |
| --- | --- |
| 1 Redis connectivity | PASS — mocked application REST configuration |
| 2 Temporary key | PASS — unique probe namespace |
| 3 Key TTL | PASS — 45-second TTL command |
| 4 Read and verify | PASS — mocked write/read sequence |
| 5 Remove key | PASS — mocked cleanup |
| 6 Redis unavailable | PASS — simulated failure |
| 7 Redis read/write failure | PASS — simulated timeout and write error |
| 8 Missing/invalid environment | PASS — sanitized response |
| 9 Unauthorized request | PASS — skips dependencies |
| 10 Authorized request | PASS — mocked success |
| 11 Timeout | PASS — bounded signal and simulated timeout; live timing NOT RUN |
| 12 Controlled retry | PASS — isolated Redis and external runner checks |
| 13 Concurrent health requests | PASS — one mocked probe writer |
| 14 Scheduled execution | BLOCKED — workflow is local and inactive |
| 15 Missed execution | BLOCKED — documented external grace deadline, hosted test pending |
| 16 Complete application outage | PASS — simulated unreachable/timeout; live outage NOT RUN |
| 17 Independent alert during Redis outage | BLOCKED — failure signal passes locally, mailbox delivery pending |
| 18 Independent alert during Vercel outage | BLOCKED — failure signal passes locally, mailbox delivery pending |
| 19 Failure notification | BLOCKED — integration, email contents and receipt pending |
| 20 Deduplication | BLOCKED — documented transition alerts, managed-check test pending |
| 21 Recovery notification | BLOCKED — documented up transition, managed-check test pending |
| 22 Notification delivery failure | BLOCKED — heartbeat rejection is logged locally; downstream email failure visibility unverified |
| 23 Record retention | BLOCKED — provider limits documented, project settings unverified |
| 24 Session isolation | PASS — synthetic session unchanged |
| 25 No bookings | PASS — no mocked booking side effect |
| 26 No unsolicited WhatsApp | PASS — mocked GET only |
| 27 Credential exposure | PASS — sanitized mocked output and candidate diff scan |
| 28 Regression | PASS — local suite; live monitoring NOT RUN |

## Provider and account verification

Reviewed 10 December 2026. No authenticated provider dashboard or local CLI credentials were available for inspection. GitHub repository metadata from Stage 1 established that the repository is public. The Stage 1 public deployment record 4613173974 points to baseline ce31ac7c0f2d3cffadcb7915a07e961fc1aa5870 and Vercel deployment hostname atlas-whatsapp-webhook-gw1i6obv1-bulent-alvers-projects.vercel.app. Historical record 4606952031 points to commit 999a32531e73cee374d624b934c4586f80cab039. The active production alias, current Vercel deployment ID and exact deployed SHA, and eligible rollback deployment remain BLOCKED. A historical GitHub deployment record cannot establish the currently active Vercel deployment or validate its archived environment.

| Provider | Published terms and expected costs | Account result |
| --- | --- | --- |
| Vercel | Hobby is personal/non-commercial. Pro starts at $20/month with published usage credit and possible overages. [Plan](https://vercel.com/docs/plans/hobby) · [Pricing](https://vercel.com/pricing) · [Rollback](https://vercel.com/docs/instant-rollback) | BLOCKED — owning team and actual plan |
| Upstash | Free lists 500,000 commands/month, 250 MB and 10 GB/month. FAQ describes two inactivity warnings before deletion around day 30 and a console backup. Confirm commercial eligibility for the actual plan. PAYG lists $0.20 per 100K commands plus usage, or entry fixed at $10/month plus applicable read regions. [Pricing](https://upstash.com/pricing/redis) · [FAQ](https://upstash.com/docs/redis/help/faq) · [Terms](https://upstash.com/trust/terms) | BLOCKED — database plan, billing source, account policy and current headroom |
| GitHub Actions | Public repositories receive free standard GitHub-hosted runner use, independently of account minutes. Delayed or dropped executions are possible, and public schedules can disable after 60 days of inactivity. [Billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) · [Schedule](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) | PASS for published public-runner allowance; BLOCKED for repo and org Actions policy and live schedule |
| Healthchecks.io | Hobbyist lists $0, 20 checks and 100 ping history entries per check. FAQ allows company infrastructure use within the limits. Business lists $20/month. [Pricing](https://healthchecks.io/pricing/) · [FAQ](https://healthchecks.io/docs/faq/) · [State transitions](https://healthchecks.io/docs/) | PASS for published eligibility and price; BLOCKED for actual project, recipient and delivery |
| Meta and Resend | Health performs a metadata GET and no paid WhatsApp messaging. Resend documents API deduplication for 24 hours. Email mailbox delivery is separate from API acceptance. [Meta management](https://developers.facebook.com/docs/whatsapp/business-management-api/guides) · [WhatsApp pricing](https://business.whatsapp.com/products/platform-pricing) · [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys) | BLOCKED — production token scope, Graph version, asset access and mailbox delivery |

Estimated incremental cost is approximately $0/month if current commercial hosting is suitable, regular allowances cover usage and the Hobbyist monitoring plan is available. Routine monitoring uses five Redis REST calls per day or 150 per 30 days before retry and server-side script accounting. If changing hosting is necessary, budget $20/month plus PAYG Redis usage, or about $30/month with entry fixed Redis, before applicable usage and tax. Add $20/month only if Healthchecks Business is selected. No paid resources were activated.

## Owner dashboard actions

Use existing owner or read-only access. Record only non-secret facts and screenshots with sensitive fields hidden.

1. **Vercel**. Open the owning team in the [Vercel dashboard](https://vercel.com/dashboard). In Team Settings → Billing record the plan. Open atlas-whatsapp-webhook → Deployments, filter Production, and open the deployment that currently owns the production alias. Record deployment ID, source branch and SHA, alias and deployment timestamp. In Settings → Git record the production branch and automatic deployment policy. In Project Overview → Instant Rollback inspect the eligible targets and exit before confirming. Record the prior production ID/SHA, then verify that target used the restored Redis environment before approving it as a fallback. In Settings → Environment Variables confirm production-scoped names only.
2. **Upstash**. In the [Upstash console](https://console.upstash.com/), select atlas-whatsapp-redis. Record the database plan, London region and current usage versus limits on Details/Usage. In Billing confirm the billing account and whether Vercel Marketplace or Upstash bills it. Read the plan's inactivity terms and check who receives inactivity warnings. Leave the REST token fields hidden.
3. **GitHub**. Open [repository Actions settings](https://github.com/balver76/atlas-whatsapp-webhook/settings/actions). Record whether standard hosted jobs and the pinned checkout action are permitted. In Actions look for existing repository scheduling policy and available run history. Record current visibility and default branch in repository Settings. If the repo goes private or moves to a larger runner, check Billing → Usage before enabling.
4. **Meta**. In [Meta Business Settings](https://business.facebook.com/settings/) open Users → System Users and select the integration user. Confirm the WhatsApp account is assigned under Assets. In the developer app confirm whether the existing token is a system-user token and verify granted permissions, particularly whatsapp_business_management for phone metadata and whatsapp_business_messaging for sending where applicable. Use Meta's [Access Token Debugger](https://developers.facebook.com/tools/debug/accesstoken/) privately only if approved for the existing token. Record scopes, app match and expiry, never the token. Check the supported Graph version and, in an approved isolated run, verify GET /{PHONE_NUMBER_ID}?fields=id. Rotate or expand scope only with separate authorization if required.

## Independent monitoring setup and acceptance rehearsal

- The daily GitHub runner uses 06:23 UTC, equivalent to 06:23 GMT or 07:23 BST. The 60-minute proposed grace allows normal queueing while detecting a missed run around 07:23 UTC. Network errors cause a bounded retry and then an explicit failure ping. Redis failure, bad auth, and invalid configuration use sanitized reason codes. If GitHub fails to run or cannot reach the heartbeat provider, the provider detects the absent ping. Provider-side incident state and mail delivery are independent of Vercel and Upstash. [Healthchecks schedule and alerts](https://healthchecks.io/docs/) · [Notification setup](https://healthchecks.io/docs/configuring_notifications/)
- After approval, use an isolated Healthchecks project or check. Set a Cron check with expression 23 6 * * * and timezone UTC, grace 60 minutes, and link an email integration for contact@atlastaxicabs.co.uk. Verify the address and turn recurring down reminders off for this setup. Use a short schedule and grace on the disposable rehearsal check to test missing completion without waiting a day. Observe a known success, a missed window, one Down alert, suppression of duplicate fail pings during the incident, one Up alert after the next success, and no alert on ordinary successes. Inspect ping history for last success and failure payload, which contains local UK time and a sanitized cause.
- Check Integrations for provider errors and check the recipient inbox and spam folder after an approved test. Confirm with the provider whether hard bounces or accepted-but-undelivered email are recorded for the email integration. A successful heartbeat response only establishes ping acceptance. If email lacks the requested timestamp, cause, last success or investigation details, or delivery failures are invisible, record that gap and obtain approval for an independent integration providing those fields and delivery visibility before marking the release ready. No integration was enabled in Stage 2.
- For later rollout, preserve Vercel production names VERIFY_TOKEN, PHONE_NUMBER_ID, WA_TOKEN, KV_REST_API_URL, KV_REST_API_TOKEN and RESEND_API_KEY. Optional names are WA_GRAPH_VERSION, EMAIL_FROM, BOOKING_EMAIL_TO, BOOKING_MAIL_TO and EMAIL_TO. Set the new HEALTH_CHECK_SECRET privately in Vercel. In GitHub Settings → Secrets and variables → Actions place the matching value in WA_HEALTH_SECRET and the private heartbeat UUID URL in WA_HEALTH_HEARTBEAT. Only after approved deployment, isolated alert rehearsal and owner sign-off, set variable WA_HEALTH_ENABLED=true on the default branch. Verify failure and recovery before depending on the monitor. Review the first two scheduled jobs and investigate if GitHub disables the schedule due to inactivity.

## Release and rollback status

The tracked README contains deployment order, rollback triggers, session data preservation, monitoring disable order and recovery checks. The previous release reference must be confirmed in Vercel before promotion. For an approved synthetic live booking smoke test, use a designated office-controlled WhatsApp number and a labeled test request, verify one office email, and reconcile it with the office. Keeping the production monitor disabled until after rehearsal separates candidate release from monitoring activation.

The candidate preserves existing key names and six-hour sessions. The rollback rehearsal must confirm the old webhook handles in-flight candidate sessions safely, especially the old combined date/time prompt. The old webhook must not replay completed/pending requests. Retain Redis keys and TTLs throughout rollback and reconcile uncertain emails via the office. Provider eligibility and a real rollback rehearsal are BLOCKED.

The permanent copy manifest in the release folder records the baseline, Stage 1 candidate, updated candidate, commit history, file hashes and final Git status. The original historical Stage 1 report is preserved separately.

**WA-FIX-01 & WA-HEALTH-01 — OWNER REVIEW REQUIRED — OUTSTANDING BLOCKERS**

**PRODUCTION DEPLOYMENT — NOT AUTHORISED**
