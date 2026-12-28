# Chat action-review focus

## Scope and base

2026-12-28: bounded accessibility follow-up to draft #94, based on its remote
commit `92026f92feedb460d7af7aa3745502d8dec8f201` (tree
`3f232b5c373e1f40b8dddf09541cf3136709fc6c`). Main and the separate Android
closed-test release branch are unchanged by this work.

## Behavior

Previously, an action proposal disabled Chat's composer without transferring
keyboard focus to the review. Removing the review after confirmation or
cancellation also left focus without a useful destination.

When a proposal arrives and focus is still in the composer or on the document
body, Chat now focuses the action question. The heading has `tabIndex=-1` and
describes the existing explanation that nothing has executed. It adds no regular
tab stop and does not focus or activate Confirm. Cancel remains the first review
button in DOM order.

When a user confirms or cancels from the review, focus returns to the composer
once the operation and report persistence have settled and the composer is
enabled. This also covers a failed report save. Focus explicitly moved elsewhere
while waiting is preserved, both before a proposal arrives and after a review
action. No action dispatch, cancellation, retry, persistence or permission rules
were changed.

## Validation

- New regressions reproduced five focus failures before the runtime change.
- All 16 Chat context tests passed after the change. Seven new cases cover
  review focus/description, a delayed proposal, confirm and cancel with successful
  and failed report persistence, and focus moved outside while waiting.
- The tests verify zero battery-action dispatches before confirmation and after
  cancellation, and exactly one after confirmation.
- Full web suite: 458 passed, zero failed, cancelled or skipped.
- Native/source contract suite: 57 passed, zero failed or skipped.
- Web production build passed, with the existing large-bundle warning.

Commands run locally with Node v24.24.0 and the existing dependency installation:

```sh
node --test web/server/chat-context.test.js
node --test --test-concurrency=1 web/server/*.test.js web/src/password-recovery.test.js
node --test tests/*.test.mjs native/android/scripts/*.test.mjs
cd web && npm run build
```

These automated accessibility checks use JSDOM and mock Android responses; they
do not validate TalkBack announcements, real browser tab navigation, native
execution or XREAL hardware.

## Device acceptance still needed

1. With TalkBack or a hardware keyboard, submit a harmless battery-status request
   from Chat. Confirm that the action question and explanation are reachable
   immediately, with Cancel before Confirm, and no action occurs automatically.
2. Cancel, then repeat and confirm. Check the resulting status and that the next
   message can be entered without searching for the composer.
3. With delayed responses, move focus to navigation before the proposal or report
   completes. Verify that focus stays where the user moved it.
4. Simulate report-save failure after a reviewed action. Verify that the failure
   is announced and Retry saving result remains reachable without rerunning the
   Android action.

Publishing this draft does not update testers' installed apps or production.
