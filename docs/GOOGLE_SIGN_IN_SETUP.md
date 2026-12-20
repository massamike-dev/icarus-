# Google sign-in setup (web)

Google sign-in is disabled by default. It is intentionally unavailable on private test deployments and offline mode. Google authorization pages must never be loaded inside the embedded Android WebView; Android uses the system Credential Manager flow when configured.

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

## Android Credential Manager (production app)

Android Google sign-in is independently disabled until the Android OAuth client IDs are configured. The existing web client and callback remain unchanged. The canonical Android app's cloud UI now uses https://icarusassistant.com rather than the legacy Base44 app; keep the production API build variable ICARUS_WEB_URL on the same official HTTPS origin. A changed WebView origin means a one-time fresh cloud sign-in; the separate on-device vault stays on its existing app-assets origin. This does not migrate local-only history to the cloud.

1. In the SAME Google Cloud project, create an Android OAuth client for package `com.icarusalmighty.app` and the SHA-1 fingerprint of the actual signing certificate. Register each authorized distribution certificate separately (Play app-signing, approved sideload signing, stable development signing if needed). Use public certificate fingerprints, never private keys or signing passwords. Debug APKs signed with a fresh CI key are not the same signature as the installed release.
2. Add the resulting comma-separated Android OAuth client IDs to Render as `ICARUS_GOOGLE_ANDROID_CLIENT_IDS`. Do not replace the web client ID/secret or register the private test package. The web client ID is public and sent to Credential Manager as the server audience; the client secret remains server-only. Only approved presenters (the existing web ID or an explicitly configured Android ID) are accepted.
3. Deploy the reviewed server change and verify the official host advertises `googleAndroidSignInEnabled: true`; alternate hosts, private test and missing config must not advertise it. The installed app additionally checks the exact trusted official cloud origin and its native bridge capability before showing the button.
4. Build a signed APK using an already approved registered certificate. Test on a physical Google Play services device: switch to cloud mode; sign in via the system account chooser; link an existing password account once; sign out; sign in again with the same Google account; assert identical account ID, existing memories, access tier and settings; verify another Google identity remains an ordinary distinct account. Cancel the chooser, test expired proof/retry, switch to local mode mid-chooser, and check TalkBack announcements. Test password login/recovery and browser Google sign-in as regressions. Do not use the creator's account for destructive tests.
5. Roll back by removing the Android ID allowlist and redeploying; existing web sign-in, account data and password login remain available. No Google credential is stored by the bridge: the server verifies the signed ID token against a short-lived cookie-bound one-time nonce, then uses the existing account-link/finish endpoint. Local sessions continue to use the existing independent vault.
