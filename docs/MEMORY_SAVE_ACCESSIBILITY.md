# Memory save progress and keyboard focus

December 16, 2026. Stacked on draft #71 at
`45efa27fe26b86bf32a655fb63a4cfc16b98997a`.

The memory entry form disabled its controls while saving but did not announce
progress or restore entry focus afterward. Add a Saving memory status and mark
the form busy. After success, failure or an unconfirmed response, restore focus
to the enabled entry field if focus is still in the form or on the document body.
Respect focus moved to another control while waiting; do not update after unmount.

Existing confirmed-save notices and failure alerts remain. Failed/unconfirmed saves
retain the draft. A confirmed save followed by a refresh failure clears the saved
draft and shows both the saved notice and refresh error, without resubmitting.
The duplicate-submit lock and verified deletion behavior from #71 are preserved.

## Validation

Ten focused JSDOM tests pass, including five new tests covering pending status and
aria-busy, duplicate submission, device/account notices, focus on success and
failure, retained drafts, refresh failure, outside focus and unmount. The pending
status regression failed against the original source; that red run was stopped
after failure while its held request remained unresolved.

Web build and git diff --check pass. The existing large-chunk warning remains.
Node v24.24.0 with the existing dependency tree; no package installation.
Real-browser keyboard behavior, actual screen-reader announcements, TalkBack and
XREAL device checks remain pending. DOM tests do not establish audible output.

## Before release

On a non-production account, save a memory using only the keyboard. Confirm saving
progress is announced, completion scope is correct and typing can resume in the
empty field. Simulate a failed save: confirm the text remains and the error is
announced. While a save waits, move focus outside the form and verify it stays
there. Repeat with TalkBack. Do not use personal memories for failure simulation.

Direct Git fetch failed with a certificate-chain error. The connected GitHub API
confirmed main and #71 heads and was used for publication; TLS checks were not
disabled. Existing branches/worktrees were preserved. No live memory/account data,
permissions, merge or deployment changed. Hosted CI is skipped on the review commit.

Full web suite: 379 passed, zero failed/skipped/cancelled, using
`node --test --test-concurrency=1 server/*.test.js src/password-recovery.test.js`
from web. The default parallel run was stopped after it ceased visible progress;
its result is incomplete, not passing. Sequential execution completed in 52 seconds.
