# Atlas WhatsApp webhook

## Local verification

Use Node.js 22 or later and run `npm test`. The tests use synthetic values and replace all network calls with mocks. Production credentials are unnecessary.

## Booking

The webhook retains the existing verification token, phone ID, WhatsApp token and Upstash REST configuration. Resend continues to use `RESEND_API_KEY`, the optional `EMAIL_FROM` and the existing recipient fallback order `BOOKING_EMAIL_TO`, `BOOKING_MAIL_TO`, `EMAIL_TO`. The booking notification is now plain text.

Groups of nine or more can submit the same booking request as smaller groups. Their summary explains that multiple vehicles may be needed and that the office will confirm availability. Passenger counts must be positive whole numbers within the JavaScript safe-integer range, so the office receives the exact count. The bot does not calculate multi-vehicle pricing. The flow accepts UK dates with a four-digit year, ISO dates, today and tomorrow. Times require a two-digit 24-hour hour or an explicit AM/PM. Customers can choose a different date with CHANGE DATE after reaching the time step.

The sender lease serializes state transitions. The webhook writes the session and processed-event receipt atomically. Pending submission records retain the Resend idempotency key for six hours and preserve it across retries. Resend deduplicates API acceptance for 24 hours. The bot acknowledges the booking request after Resend accepts the office email. Mailbox delivery and human acceptance may follow separately. If the WhatsApp reply fails after the Redis commit, the event stays processed and the reply may be lost. This avoids replaying a completed submission. Pending requests with unknown email outcomes require office reconciliation once the session expires.

## Monitoring and release gates

The protected GET route is `/api/health`. Set `HEALTH_CHECK_SECRET` in Vercel and the same value as `WA_HEALTH_SECRET` in GitHub Actions. Generate a random secret of at least 32 characters with an approved password manager. Store the Healthchecks UUID ping URL in `WA_HEALTH_HEARTBEAT`. The endpoint uses the application's Upstash REST connection and checks Meta with a read-only phone-ID request. It reports email configuration only. Review the existing Meta token permissions and Graph version before enabling monitoring. `WA_GRAPH_VERSION` can override the supported v25.0 default in both code paths.

The GitHub Actions job is gated on `WA_HEALTH_ENABLED=true` on the default branch. It runs at 06:23 UTC daily, or 06:23 GMT / 07:23 BST, and can be dispatched manually. It has a three-minute run limit. Each endpoint request has a 30-second timeout, with one retry for timeouts, unreachable endpoints or a busy probe. Heartbeat delivery has two attempts of five seconds each. The monitor sends sanitized outcomes to Healthchecks, which owns the independent incident state. It detects an explicit failure or a missing heartbeat after the grace period. GitHub may delay or drop runs, and inactive public repositories may have schedules disabled after 60 days. Review Actions history and the Healthchecks overview after any missing run.

The launch requires read-only verification of the existing production binding and rollback eligibility. See [Stage 2 owner instructions](WA-STAGE-2.md) for the dashboard paths, release gates and alert acceptance rehearsal.

Once owner approval is recorded:

1. Verify the Vercel team and Upstash database plan, Vercel Git production branch and deployment protection settings. Record the current deployment ID, commit and eligible rollback target in the incident runbook. Confirm the Meta lookup permission, and reconcile any existing unconfirmed email incidents.
2. Test the candidate against an approved isolated environment with separate credentials and synthetic recipients. Save the masked health response, including a deliberate authentication failure and a deliberate Redis failure. Test provider transitions with an approved monitoring account. Confirm what the provider email contains, its event log retention and how delivery failures are surfaced. Provider-managed email may omit ping detail, the previous success timestamp or UK time. Where the email omits these fields, verify an approved way to include them before declaring monitoring complete.
3. Configure Healthchecks for the same daily UTC cron with an initial 60-minute grace period. Set the check name to Atlas WhatsApp Bot and configure email to contact@atlastaxicabs.co.uk. Add instructions for investigating GitHub Actions, Vercel, Upstash and Meta from the check dashboard. Verify the recipient and control access to the private ping URL. Recommended Actions history retention is 30 days, subject to owner approval. The published Healthchecks Hobbyist allowance is 100 pings per check.
4. Use the separately authorized deployment method, then confirm the expected Git SHA and Vercel alias. Verify unauthenticated GET returns 401 and run one owner-approved authenticated health probe. Verify that the health checks report their scope and cannot create bookings.
5. Set `WA_HEALTH_ENABLED=true`, dispatch one approved run and verify a success ping. Verify failure, duplicate failures, recovery, missed-run detection and notification delivery status using an isolated check before relying on the production check. Review the first two scheduled runs. A live booking smoke test requires separate approval for a designated test number and office email, followed by office reconciliation of the synthetic request.
6. On an incident, check the Healthchecks history for the last successful ping and GitHub Actions for the failing component and UK execution time. Check Vercel aliases and function logs for application failures, Upstash availability and REST configuration for Redis failures, and Meta version and permissions for phone lookup failures. Escalate unresolved delivery failures to the provider and the office via an approved channel.

## Rollback

Start the rollback decision if the webhook rejects valid Meta verification, booking requests cannot reach the office or are duplicated, valid conversations corrupt session data, or a candidate regression makes the service unavailable. An independent-monitor configuration failure alone calls for disabling the scheduler and investigating the integration first. Notify the office through its approved channel while monitoring or bookings are impaired.

1. Pause the GitHub job and pause the independent check so the maintenance period is recorded without creating a false outage alert. Capture the candidate deployment ID and the incident evidence.
2. In Vercel, confirm the recorded previous deployment is eligible and points to the working Redis environment. Use Instant Rollback under separate authorization. If unavailable, use an authorized Git revert of the candidate changes and build against the verified current Redis configuration. A Vercel alias rollback alone leaves Git at the candidate commit.
3. Preserve Redis data and TTLs. The candidate retains legacy Redis keys and writes legacy-compatible fields for in-progress sessions. The old code asks for combined date/time and has weaker validation. Completed and pending sessions use step 6 to avoid reopening old confirmation. Let those sessions expire normally. Reconcile any pending submissions against Resend before considering an office resend. Review in-progress sessions in a synthetic rollback rehearsal because the old code can overwrite fields while keeping candidate metadata.
4. Verify the public verification route and approved smoke test after rollback. Leave the candidate-only scheduler paused until the health route is restored. Use the office escalation path while monitoring is paused.

See the [implementation report](WA-IMPLEMENTATION.md) for test coverage, provider references and open release gates.
