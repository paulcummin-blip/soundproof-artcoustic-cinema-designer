# Access journey monitoring: record and limitations

Purpose: show an administrator, without a dealer reporting it, whether each Sound Proof sign-in reached a usable landing page, and if not, where and why it stopped.

## What is recorded (AccessJourney)
- One row per attempt, keyed by the single attempt reference the browser already sends as the correlation id to `getAccountAccessContext`. The same reference is the dealer's support reference when no incident exists.
- Sources: `client_journey` (server-observed denials and the signed-in browser's own arrival or failure) and `platform_auth` (the Base44 sign-in workflow, user id, method and time only).
- Administrator read only. Written only by trusted backend functions. Never stores passwords, tokens, submitted email addresses or request payloads.
- A failure is never deleted. A later successful entry by the same verified user marks it recovered and keeps the original evidence.

## Request overhead
- Routine 60-second revalidation, focus, reconnect and reload of a working tab send no journey flag and add no System Health writes (tested).
- A journey is reported at most once per attempt, and only for the first start of a browser tab or a retry after a failure: one extra function call on arrival, sent after the landing page has settled (1.5 s), and never awaited by sign-in.
- `getAccountAccessContext` adds a few small request fields. Journey and incident writes for denials run after the response is on its way (`waitUntil`), so they cannot delay or change an access decision.
- Writes are bounded: at most 20 attempt records per user per 10 minutes.

## Known limitations
1. Base44 hosted sign-in is outside Sound Proof. Wrong passwords, SSO cancellations and abandoned sign-ins at the provider are not observable. Sound Proof can only count hosted sign-in redirects made by a tab (`prior_login_redirects`); two or more is consistent with a retried sign-in, but the cause is not known.
2. A sign-in is detected as "authenticated but never reached Sound Proof" only through the Base44 sign-in workflow plus the System Health watchdog's grace period. It is a delayed, after-the-fact finding, not a live one, and depends on that workflow being active.
3. If the browser cannot reach Sound Proof at all (offline, blocked network, page never loads), nothing can be reported from the browser. Only the `platform_auth` row and the watchdog's "not observed" finding exist for that case.
4. A failure report from the browser is queued in that tab's session storage and delivered with its next successful entry. Closing the tab first loses the queued report.
5. Background tabs are given extra time before a startup timeout is reported, so a throttled tab is not falsely flagged; a genuinely stuck hidden tab is reported later than a visible one.
6. An unverified session user is never attributed to an account or named, so such attempts appear without account detail.
7. Monitoring is diagnostic only. If recording fails, access decisions are unchanged and nothing is thrown to the dealer.
8. The Base44 platform provides no event for a failed sign-in, so only successful sign-ins (login and signup) appear as `platform_auth` rows.

## Richer Sounds
The Richer Sounds master-account verification, positional lookups, bounded retry (fail closed, one retry for transient errors only) and support references are unchanged by this monitoring.
