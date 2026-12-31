# Preserve current Chat feedback when old history reads fail

2026-12-30. Based on action-review focus draft #95, remote commit
`7dc9719250700f7e1a76f3a62617761ab5d63767`, tree
`b24010ccda5d507df2c71427569ad94ae5fad3ea`. This follow-up does not incorporate
or change owner-only candidate #96 or voice-stop draft #97.

## Reproduced problem and change

Chat can start a history read during its initial native-context refresh, then
start newer history reads after a sent turn or a persisted action report. A
failure of the original read could arrive last and replace the current live
status with "History is temporarily unavailable", even when newer reads had
succeeded. In tests it replaced both "Cancellation saved. Nothing was sent to
Android." and the saved device-report message.

Successful history reads already check their request sequence number. The error
path now checks the same number as well as mount state before updating the live
status. Only a failure from the latest history request is announced. This does
not hide current failures, change stored conversations, retry requests, or alter
Android execution or confirmation rules.

## Validation

The two stale-failure regressions failed before the runtime change, showing the
exact unwanted live-status replacement. A third test verifies that a current
failure still appears and leaves action review available. All 19 focused Chat
tests passed after the change, including the prior focus regressions. Tests
verify zero battery actions after cancellation, exactly one after confirmation,
and exactly one report-save request for either outcome.

Full validation on Node v24.24.0 with existing dependencies: 461 web tests and
57 native/source checks passed, with no failures or skips. Production web build
passed with the existing large-bundle warning. `git diff --check` passed.

Commands:

```sh
node --test web/server/chat-context.test.js
node --test --test-concurrency=1 web/server/*.test.js web/src/password-recovery.test.js
node --test tests/*.test.mjs native/android/scripts/*.test.mjs
cd web && npm run build
```

These tests use JSDOM and mocked network/native responses. They check the content
of the role=status live region, not actual speech output or screen-reader event
ordering. TalkBack and physical Android/XREAL behavior remain unverified.

For manual acceptance, delay and fail an initial history request after a newer
history read and a cancellation report have completed. Confirm that the
cancellation status remains readable and announced. Repeat with a confirmed
battery request; verify the saved device-report status remains. Then fail the
latest history request and verify that its genuine failure is announced.

This draft does not merge, deploy, sign a build, update testers, or change
permissions. Hosted CI is skipped for publication; validation above is local.
