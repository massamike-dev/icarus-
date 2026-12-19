# Google sign-in setup (web)

Google sign-in is disabled by default. It is intentionally unavailable on private test deployments, offline mode, and embedded Android WebViews. Android native sign-in is a separate integration; do not send users to Google's authorization page in WebView.

## Configure after HTTPS is healthy

1. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview) in the authorized ICARUS Google Cloud project. Configure the consent page, support contact, audience and test users. Use only OpenID, email and profile scopes. Supply the real ICARUS public home page and privacy policy; complete any required Google domain ownership/brand checks.
2. Create a **Web application** OAuth client. The redirect URI must exactly match `https://icarusassistant.com/api/auth/google/callback` when the custom domain completes TLS. If starting on an alternate approved HTTPS origin, use that exact origin and corresponding callback consistently instead. Do not register an HTTP production callback.
3. In Render, set these server-side environment variables on the public service (never put the secret in a frontend bundle, repository, or chat):
   - `ICARUS_GOOGLE_CLIENT_ID`: web OAuth client ID
   - `ICARUS_GOOGLE_CLIENT_SECRET`: web OAuth client secret
   - `ICARUS_GOOGLE_AUTH_ORIGIN`: exact HTTPS origin, e.g. `https://icarusassistant.com` (no trailing slash)
4. Deploy and verify the actual HTTPS origin; `GET /api/auth/config` should report `googleSignInEnabled: true` on that host only. A missing or invalid configuration hides the button.
5. Use a consent-test Google account first. Test new registration, returning sign-in, cancelled/expired callbacks, original password sign-in, existing account linking, saved memory access, sign-out and account deletion. Verify a new account has no creator permissions. The OAuth transaction is short-lived and in process memory; a restart or multi-instance routing may require starting again. Keep a single web instance until a shared transaction store is implemented.

## Creator access

A matching email is not sufficient to claim an existing ICARUS account. Link using its current ICARUS password once, then the verified Google subject identifies that same immutable account ID on subsequent Google sign-ins. Existing chats, memories and grants stay with the original ID. New Google registrations require a verified Gmail or Google Workspace identity; other emails can use original password registration.

Only after the account owner has demonstrated access, obtain its immutable ID from the authenticated `GET /api/me` response. Set `ICARUS_OWNER_USER_ID` and add that ID to the existing comma-separated `ICARUS_PREMIUM_GRANT_USER_IDS` in Render if authorized; do not overwrite other approved grants or use email as a grant. Never copy session tokens or OAuth credentials into a PR. Confirm the authenticated entitlement and diagnostics access afterward.

Disabling Google config hides the option and stops new OAuth sessions; existing ICARUS password sign-in is unchanged. Google-only users need Google sign-in or the separately configured password recovery flow to access their account, so plan rollback and support accordingly. Never revoke provider credentials until account recovery is available.
