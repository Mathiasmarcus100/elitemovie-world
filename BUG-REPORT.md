# EliteMovie World — Bug Report (static review, 2026-12-10)

Scope: cloned `Mathiasmarcus100/elitemovie-world` @ `b26589f`. Read-only static review of `src/` + `api/` + config. `tsc --noEmit` could not complete on the review host (exec RAM cap ~479MiB), so type errors are **not** ruled out — re-run `npm run build` on your PC/Vercel.

## Critical / security

### 1. Mock login grants admin to anyone (when Supabase not configured)
`src/lib/auth.tsx` login fallback: `isAdmin = emailOrUsername.toLowerCase().includes('admin')` → any string containing "admin" becomes `role:'admin'` with **no password check at all**. If `VITE_SUPABASE_URL` is missing/placeholder in production, anyone can log in as admin. The same file's register mock also accepts anything.
**Fix:** Fail closed. If Supabase is not configured, login/register must return an error in production builds (`import.meta.env.PROD`). Never create an admin from a substring.

### 2. `/api/download?url=` is an open proxy (SSRF + bandwidth theft)
`api/download.ts` fetches **any** `http(s)://` URL supplied by the caller and streams it back, unauthenticated, no allowlist, no size/timeout cap. Anyone can proxy arbitrary files (or probe internal-ish URLs) through your Vercel bandwidth bill.
**Fix:** Require auth; allowlist hosts (your stream CDN / `movie-api.shacks.tech`); add a size cap and fetch timeout; set `Content-Length` off if unknown.

### 3. Payment verify trusts caller-supplied `userId`/`plan`
`api/payments/verify.ts` (and webhook) activate a subscription for `body.userId` + `body.plan` after checking MarzPay status — but the amount actually charged is never compared to the plan price, and the plan is taken from the request. A user who pays the daily price (1000) can send `plan:'monthly'` and get 30 days. The webhook infers the plan from amount — inconsistent with verify.
**Fix:** Derive plan **only** from the verified paid amount (or the `payments` row created at collect time). Ignore client-supplied `plan`/`userId` for activation; use the payment row's `user_id`.

### 4. Webhook accepts unsigned requests when secret unset; body re-serialization breaks HMAC
`api/_lib/marzpay.ts verifyWebhook`: `if (!secret) return true;` — and webhook only checks *if a signature header is present*. If `MARZPAY_WEBHOOK_SECRET`/`MARZPAY_API_SECRET` is unset, anyone can POST a fake "completed" webhook and activate VIP. Also the handler verifies against `JSON.stringify(req.body)` (re-serialized), not the raw body — Vercel parsed bodies may not byte-match the signed payload, so legit signatures can fail / be bypassable depending on provider.
**Fix:** Require secret (fail closed, 500 if unset in prod). Verify HMAC over the **raw** request body.

### 5. Cron auth bypass when `CRON_SECRET` unset; hardcoded fallback secret
`api/cron/sync-movies.ts`, `approve-payments.ts`, `approve-comments.ts`: `if (cronSecret && ...)` — if the env var is missing, **no auth at all** (anyone can trigger syncs / payment approvals). `check-api.ts` / `expire-subscriptions.ts` fall back to a hardcoded `'em_cron_dev_secret_token_2026'` that is committed to git.
**Fix:** Fail closed when `CRON_SECRET` is unset. Remove the hardcoded fallback. Rotate the committed secret (also the one in `.env.example`).

### 6. Unauthenticated payment initiation (`/api/payments/collect`)
Any caller can trigger Mobile Money prompts to any phone number with any `userId`, no session check. Enables prompt-spamming strangers and fake pending-payment rows.
**Fix:** Verify the Supabase JWT server-side (like `GET /api/users` does) and require `userId === token user`.

## Functional bugs

### 7. Password reset goes nowhere — `/reset-password` route doesn't exist
`auth.tsx resetPassword` redirects to `/reset-password`, but `App.tsx` has no such route → users land on `*` → `/` (behind `AdminMovieGate`, so logged-out users see the sign-in gate). Password recovery is broken end-to-end.
**Fix:** Add a ResetPassword page/route that calls `supabase.auth.updateUser({password})` on the recovery session.

### 8. `expire-subscriptions` cron is a stub that lies
It returns `subscriptions_checked: 42, subscriptions_expired: 0` without touching the DB. Expired users keep `status:'active'` in Supabase (UI masks some of this by comparing dates client-side, but server-side checks like `/api/users` do filter — direct DB consumers don't).
**Fix:** Actually `UPDATE subscriptions SET status='expired' WHERE status='active' AND expires_at < now()`.

### 9. `approve-comments` auto-approves *all* pending comments
Cron bulk-updates every pending comment to approved. If you intended moderation, this defeats it (spam goes live within a cron tick).
**Fix:** Only approve if that's truly the policy; otherwise review per-comment / rate-limit.

### 10. Home page never fetches live data
`Home.tsx` only reads the bundled `movies_catalog.json` (499 titles); `fetchFromApi()` exists but is never called on Home. New synced/shacks titles won't appear until you rebuild. (`Movies`/`Search` do hit `/api/movies`.)
**Fix:** Call `movieApi.fetchFromApi()` on mount, or sync from Supabase.

### 11. Movies page pagination params are ignored
`movie-api.ts getMovies` accepts `page`/`limit` but never slices — browse returns the full filtered list every time. Fine at 499 titles; will hurt with thousands.
**Fix:** Implement paging or remove the params to avoid confusion.

### 12. `getMovieDetails` misses `/api/movie-details`
Client resolves details from the in-memory catalog or `/api/movies?q=<id>` (a *search*), never the dedicated `api/movie-details.ts`. Deep links to movies not in the local catalog can 404 even when the API knows them.
**Fix:** Try `/api/movie-details?id=` before the search fallback.

### 13. Downloads record success before the download succeeds
`MovieDetails.handleDownload` writes history + shows "✓ Download started!" immediately after clicking the anchor — even if `/api/download` 502s. Also the anchor `download` attribute is ignored cross-origin, so users may just navigate.
**Fix:** Fetch the proxy URL first (blob) or at least check response status before recording.

### 14. Duplicate subscriptions on verify retries / realtime+poll race
`verify.ts` inserts a new subscription row every time it's called with a completed tx (earlier "already verified" return only helps if the payment row exists and is verified). Webhook + polling verify + `approve-payments` cron can each insert one → triple stacking is harmless-ish but messy; `handleProgress`'s `% 15` check also silently drops saves (progress at 14s/16s skipped if no tick lands on a multiple of 15).
**Fix:** Make activation idempotent (unique constraint / check-then-insert), share one activation helper.

### 15. `changePassword` ignores the old password
Signature takes `_oldPass` and never verifies it — anyone with a live session can change the password. (Supabase `updateUser` only needs the session, so this is "session = full control", but the UI implies verification.)
**Fix:** Re-authenticate with `signInWithPassword` first, or document that it's session-based.

### 16. VideoPlayer state desyncs
`toggleMute` flips `video.muted` from stale `isMuted` state instead of mirroring `setIsMuted`; volume slider `value={isMuted ? 0 : volume}` fights state. Rotate handler sets `setRotated(false)` on the success path (orientation-lock branch) so the button appears to do nothing on devices that support lock.
**Fix:** Drive mute/volume from the video element + `volumechange` event.

### 17. `vercel.json` cron only registers 1 of 5 crons
Only `sync-movies` is in `crons` (daily 03:00), while README/cron-job.org docs assume all five run. `check-api`, `expire-subscriptions`, `approve-payments`, `approve-comments` rely on external cron-job.org pings that may not be configured.
**Fix:** Either add all to `vercel.json` crons or document/verify cron-job.org jobs exist.

### 18. `.env.example` commits a real-looking CRON_SECRET
`CRON_SECRET=em_cron_production_secret_token_change_me_9482` — looks like a production secret in git history. Rotate it and use a placeholder.

### 19. Remember-me is half-broken in auth persistence effect
`useEffect([user])` always writes `ew_user` to localStorage when a user is set, then the login code removes it when `rememberMe=false` — the effect re-runs on the same `setUser` batch ordering can resurrect it. Also `loadUser()` prefers sessionStorage but the effect never writes there except in login.
**Fix:** Centralize persistence in the effect keyed off a `rememberMe` flag.

## Minor / cleanup
- `npm audit`: 2 vulns (1 moderate, 1 high) in the tree at clone time — run `npm audit` and update.
- `api/movies.ts` Supabase fallback returns rows in DB shape (`vj_name`, `external_movie_id`) while the live path returns raw shacks shape; the client mapper handles both imperfectly (genre/type may differ between paths). Normalize server-side.
- `NotificationPopup`/admin plan toggles live in `localStorage` (`ew_plan_*`) — per-browser only; the DB `site_settings` path exists in payments but Admin UI writes local-only in places. Unify on `site_settings`.
- README references a Windows absolute path (`C:\Users\Error404\...`) in the Supabase migration link — broken for everyone else.
- Catalog: 499 titles, 1 missing poster image (falls back to Unsplash — fine, but that fallback poster is the same for every missing title).

## Suggested fix order
1. #1 mock-admin, #5 cron auth, #4 webhook fail-closed, #2 download allowlist (security, ~1 hour)
2. #3 payment plan-from-amount, #6 collect auth
3. #7 reset-password route, #8 real expire cron, #10 Home live fetch
4. Rest as cleanup.
