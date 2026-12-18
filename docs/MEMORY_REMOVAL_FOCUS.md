# Memory removal progress and focus — 2026-12-17

Based on the combined testing candidate from draft PR #77 (remote commit
7039a9facdec67773c3f77c09788a0cb878f4533, tree
15df5734242707b407002938947d1ca372229036). PR #78's separate session-recovery
work is not included or modified.

## Behavior

A pending Forget operation exposes “Forgetting memory…” through a status region
and marks the memory list busy. Success still requires reloading the list and
verifying the item is gone. Errors never claim success.

On success, focus moves to Refresh memories only when it was lost to the document
body or remains on the original Forget button. If the user navigates elsewhere
while waiting, the completion leaves that focus alone. Existing duplicate-operation
and unmount guards remain in place.

## Validation

The pending-progress regression failed against the original component. All 12
focused memory tests pass with this change, covering local/account feedback,
duplicate suppression, failed deletion/reload, retained items, unmount and focus.
All 401 web tests pass with sequential test execution on Node 24.24.0.
The production web build passes with the existing large-chunk warning.

## Device check still needed

With TalkBack and a disposable memory, activate Forget on a slow connection.
Verify progress and confirmed success are announced. Repeat while moving focus
to navigation; completion must not take focus back. On failure, verify an error
is announced without a success message. Actual TalkBack speech and Android runtime
have not been verified here. No deployment, release or permissions change.
