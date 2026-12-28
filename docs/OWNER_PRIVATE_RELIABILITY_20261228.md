# Owner-only ICARUS reliability candidate — 2026-12-28

## Scope and isolation

This reconciles the existing private branch at
27d41610104ace7b0d60bcf097c408d7cf989710 with the validated reliability
integration 92026f92feedb460d7af7aa3745502d8dec8f201 (#94).

The private branch's monotonic wake watchdog and rearm diagnostic states,
truthful microphone-readiness indicator, corresponding regression tests and
existing private-test-only file-access manifest/bridge checks are retained.
The #94 navigation focus, account focus timing tests and connected-action
gate remain present. The private candidate advances to 1.6.30-test (61),
for the separate com.icarusalmighty.app.test package. No permission is added
relative to the pre-existing private test variant.

The existing private APK signing, exact-commit health verification, package
and origin checks and strict GitHub OIDC delivery rules are unchanged.
No public APK, Play release, production merge, or deployment is part of
this draft. The currently live private web service remains at #94.

## Validation

Fresh npm installation (Node 24.24.0); full sequential web suite: 453/453
passed, no failures, cancellations, or skips. Native/source contracts:
59/59 passed. Existing private APK-validation Python suite: 12/12 passed.
The relative-base web build succeeded, with the existing large-bundle
warning. Focused companion and voice-status tests: 16/16, included in the
full suite. Git diff checks passed.

Commands (from repository root):
- cd web; npm ci --include=dev
- node --test --test-concurrency=1 server/*.test.js src/password-recovery.test.js
- npm run build -- --base=./
- cd ..
- node --test tests/*.test.mjs native/android/scripts/*.test.mjs
- python3 .github/scripts/test_private_test_validation.py

No Android SDK/Gradle or physical phone was available locally; compilation,
native lint/unit tests, actual bandwidth throttle and TalkBack remain
unverified. The existing private-test CI must validate and sign only after
approval of this specific candidate and verification that the private host
runs the exact approved commit. The user can install the verified private
APK beside the Play build; disable the regular app's wake listener before
testing the private app to prevent microphone competition. No credentials
or real account actions were used in local validation.

## Phone acceptance

1. Confirm application ID ends in .test, version 1.6.30-test (61), and
   private origin only; keep regular ICARUS 1.6.29 (60) installed.
2. Verify local and cloud startup, six destination headings announced with
   TalkBack, no unexpected focus jumps or draft submission.
3. With an unavailable Android bridge, confirm reviewed actions send nothing;
   reconnect and confirm an explicit new review is required.
4. Check wake readiness, command handoff/rearm, stale input and recovery
   feedback; do not claim a ready microphone based only on an open recorder.
5. Test slow connectivity and retained drafts. Real Google account-link
   and mailbox-registration flows require a separately isolated test setup;
   the owner-only private service deliberately disables them.

Tested source tree before this documentation: c3aeb25a099e7e8ee3a0f0617d9bd50298c0afb6
