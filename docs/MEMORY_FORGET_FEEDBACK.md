# Accessible memory removal feedback

December 10, 2026. Based on main at 167eb10f09f5475003b2d8ea761ac58f7098a44e.

Previously, Forget removed its focused button and refreshed the list without a
completion announcement. The component now checks the refreshed list for absence
of the requested memory, announces its removal through the existing status region,
and moves keyboard focus to the stable Refresh memories control. The announcement
distinguishes device memory from account memory without repeating the private text.
A failed DELETE, failed refresh, or still-present memory never produces a success
announcement. Unmount during DELETE prevents a follow-up read and focus change.

Validation: all 374 web tests passed, including five new JSDOM regression tests;
Vite build and git diff --check passed. The build retains its large-chunk warning.
Tests cover local/account wording, focus after removing the last item, deletion
failure, refresh failure, retained items, duplicate activation, and unmount.
Requests and memories in the new tests are synthetic; no live user data was deleted.

Real-browser/TalkBack and XREAL device behavior have not been verified. Prior runs
reported missing Chromium and HTTP 403 downloading it; no installation was retried.
Manual check in a test environment:

1. Save a disposable memory, focus Forget with keyboard or TalkBack, and activate it.
2. Verify the removal announcement identifies device or account storage, and focus
   lands on Refresh memories, including when the list becomes empty.
3. Simulate a failed delete/refresh and verify an error is announced without a
   success claim. Refresh to check actual state before retrying.

This branch is independent of open privacy/registration/deletion PRs #68–70.
No production merge, deployment, permissions, native code, or paid services changed.
