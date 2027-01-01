# Private interaction follow-up — 2027-01-01

## Exact baseline and scope

This draft reconciles the interaction fixes validated in #99 with the approved
private Build 61 source, instead of replacing the private branch with the generic
web candidate.

Private baseline: `a2d1845e3b0680de4da9d8b3349f8cbc7439deb0`, tree
`5eb8c8f9388b83cb0f07e19307b42ef78fe323f5`. The twelve files differing from #94
were fetched at that exact commit, with blob hashes checked. The reconstructed
local Git tree matched the private baseline exactly before applying changes.

Applied source commits:
- #95 `7dc9719250700f7e1a76f3a62617761ab5d63767`: accessible Chat action-review focus.
- #98 `acfee222064473d32ba1fabc04de1738ab3bda56`: ignore superseded history errors.
- #97 `b6cb85cf0add67b4f91628a2bdb05d33e836d922`: priority Stop speaking control.

No conflicts occurred. The four changed runtime/test files match #99 exactly.
The private wake watchdog/rearm, microphone-readiness diagnostics, companion
changes, private file-access manifest/bridge, workflows and native regression
tests remain byte-for-byte unchanged from the approved private baseline.

Combined tree before this report: `d7d3f87e1bcec8fde579c6876663948b3ce9a0e3`.
Only two web components, their two test files and documentation differ from the
private baseline. No native source, build version, signing, upload, permission,
release metadata or deployment configuration changes are included.

## Validation

Results: **465 web tests, 59 native/source checks and 12 private APK-validator
unit tests passed**, with no failures or skips. Relative-base web build passed
with the existing large-bundle warning; `git diff --check` passed. Validator
tests use synthetic fixtures and do not establish live delivery configuration.

Commands use Node v24.24.0 and the existing dependency installation:

```sh
node --test --test-concurrency=1 web/server/*.test.js web/src/password-recovery.test.js
node --test tests/*.test.mjs native/android/scripts/*.test.mjs
python .github/scripts/test_private_test_validation.py
cd web && npm run build -- --base=./
```

JSDOM tests verify action-review focus, preserved user navigation, stop-request
correlation and duplicate prevention, old-timeout rejection, and current live
status after delayed history failures. They compile the actual combined private
web source, including its separate companion and voice-diagnostics changes.

## Release and hardware boundary

This is a source follow-up, not a newly signed Build 61 artifact. Build 61's
version remains unchanged for review. No private branch ref was moved and no
workflow was dispatched. Existing source drafts remain available. Any release
must separately identify and approve its exact commit and follow the existing
private signing/upload and deployment checks.

Native compilation/lint/unit tests, actual APK validation, physical TalkBack,
Android speech interruption and XREAL acceptance are not established by these
local checks. On the owner device, verify review-heading announcements and
composer recovery, Stop speaking during a delayed Talk now response, and stable
cancellation feedback after an older history failure. Confirm actual microphone
and speech behavior; an Android acknowledgement is not proof of completion.
