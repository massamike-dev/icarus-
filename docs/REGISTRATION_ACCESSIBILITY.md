# Registration and sign-in accessibility — 2026-12-08

Based on `release/privacy-account-deletion` at `6ce1148` (draft PR #68).
This is a stacked, non-production change; it does not duplicate or publish that PR.

## Change

A signed-out visit to `/register` or `/register/` now opens account creation once the server explicitly enables registration. `/` still opens sign-in. Private-test deployments and configuration failures do not enable registration.

The extracted Auth component gives each input a persistent visible label and appropriate autofill metadata, links password guidance, exposes validation/API failures through an alert, and announces pending work through a status region. Invalid fields receive focus. A synchronous submission guard prevents duplicate credential requests while the request is pending. Existing password recovery, local-mode links, and the fixed account-deletion continuation are retained. Server authentication/authorization and account data are unchanged.

## Verification

- Node v24.22.3; existing installed dependency tree reused, no dependency changes.
- `cd web && npm test`: 375 passed, including six new component regression tests using Vite + JSDOM.
- `node --test tests/native-contract.test.mjs tests/private-hud-contract.test.mjs native/android/scripts/local-runtime-contract.test.mjs`: 12 passed.
- `cd web && npm run build`: passed; existing large-bundle warning remains.
- `git diff --check`: passed.
- Real-browser visual/keyboard smoke blocked: Playwright's browser is missing, system Chromium launcher points to a missing executable, and browser download returned HTTP 403. JSDOM tests verify label associations, live-region markup, focus, and behavior; they are not a TalkBack/screen-reader device test.

## Remaining review

Review this PR after/alongside #68. Confirm registration and deletion continuation in a browser and on Android with TalkBack. Resolve and verify canonical-domain routing separately; this source fix cannot repair a hosting-level 404. No production user was registered or deleted. No merge, deployment, APK, signing, permission, or billing change.
