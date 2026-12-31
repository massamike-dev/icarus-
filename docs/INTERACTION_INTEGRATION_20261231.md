# Combined interaction reliability candidate — 2026-12-31

## Scope

This candidate combines the three recent interaction fixes on top of #94,
without merging a PR or changing production or the private-test branch.

| Source | Remote commit | Included behavior |
| --- | --- | --- |
| #94 base | 92026f92feedb460d7af7aa3745502d8dec8f201 | Navigation focus, connected-action guard, account-focus timing tests |
| #95 | 7dc9719250700f7e1a76f3a62617761ab5d63767 | Focus the action question; restore composer focus after review; preserve deliberate focus changes |
| #97 | b6cb85cf0add67b4f91628a2bdb05d33e836d922 | Allow Stop speaking while another voice request awaits acknowledgement; ignore superseded replies/timeouts |
| #98 | acfee222064473d32ba1fabc04de1738ab3bda56 | Prevent old history failures from replacing newer cancellation or device-report feedback |

The #98 tree already includes #95. It was combined with #97 without conflicts.
Remote source tree hashes were checked against the local source trees before
combining. Chat and its tests match #98 exactly; VoiceControls and its tests
match #97 exactly. No runtime behavior was added beyond those reviewed changes.

Source-only combined tree before this report:
`3698b5d1fab51efce5696ed487548cbf5937f306`.

## Validation

Combined result: **463 web tests passed; 57 native/source checks passed**, with
zero failures, cancellations or skips. Production web build passed with the
existing large-bundle warning. `git diff --check` passed.

Commands use Node v24.24.0 and the existing dependency installation:

```sh
node --test --test-concurrency=1 web/server/*.test.js web/src/password-recovery.test.js
node --test tests/*.test.mjs native/android/scripts/*.test.mjs
cd web && npm run build
```

The full UI suites compile the combined App. Existing regressions exercise
review-heading and composer focus, deliberate outside focus, delayed Android
acknowledgements, duplicate stops, stale timeouts, late history failures, and
live-status feedback. No new tests were added solely to mirror the integration.

## Private Build 61 and release boundary

At inspection, #96 was merged into `work/icarus-private-test` at
`a2d1845e3b0680de4da9d8b3349f8cbc7439deb0`; main remained
`1e19749c1801f86e32e20b61439cacd16376cec5`. The three newer fixes were still
separate open drafts. This candidate is based on #94, not the private Build 61
branch: it does not replace that branch's wake watchdog/rearm, private variant,
file-access, signing or release configuration. Applying it to that variant would
require a separate reconciliation and validation against its exact current head.

The returned private-branch workflow history contained older runs, not a
successful Build 61 run at the approved commit. This report does not claim that
Build 61 has been built, delivered or installed.

## Remaining acceptance

JSDOM verifies focus and live-region content, not actual TalkBack speech or
physical Android execution. Before release, use the owner-only device workflow
to verify action-question focus, Cancel/Confirm recovery, Stop speaking during a
delayed voice response, and preserved cancellation feedback after an old history
failure. Check that speech actually stops; a bridge acknowledgement alone is not
proof. XREAL hardware acceptance remains unverified.

The source drafts stay available for review. No hosted workflow dispatch,
signing, deployment, tester update, permissions change or main merge is part of
this integration. Publication uses a [skip ci] commit.
