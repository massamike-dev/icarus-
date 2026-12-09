# Account deletion session guard

## Problem and behavior

The deletion page could show account A but send DELETE using account B's token
if another tab changed the saved sign-in after the page loaded. A delayed DELETE
response could also clear a newer sign-in from local storage.

The page now captures the token used to identify the displayed account and pins
both the identity lookup and deletion request to it. A changed or cleared token
blocks submission and requires reloading and reviewing the account again. Late
responses cannot clear a different session or report it as deleted. Responses
after unmount are ignored. Existing explicit confirmation, duplicate submission
protection, and server confirmation requirements remain in place.

A status announcement identifies deletion in progress. An alert explains a
session change and links to reload the review page. If deletion was already
submitted, the alert explains that it may have completed for the previous account;
changing sign-in does not cancel an in-flight server request.

## Validation on 2026-12-09

- `cd web && npm test`: 376 passed, 0 failed, including seven new deletion tests.
- `cd web && npm run build`: passed.
- `git diff --check`: passed.
- Tests use synthetic accounts and mocked network responses in JSDOM. They check
  explicit authorization, account switches and sign-out, delayed identity lookup,
  late success/401/500 responses, duplicate submissions, status/alert roles,
  unconfirmed server results, and unmount during a pending request.
- No live account was deleted. No merge or deployment was performed.

## Pending manual verification

Browser and TalkBack checks are not complete. The preceding registration run
reported an unavailable Chromium executable and an HTTP 403 while attempting to
install Playwright Chromium. This run did not repeat that installation attempt.

Use disposable accounts in a non-production environment:

1. Open deletion for account A, switch to B in another tab, and submit the original
   confirmation. Expect a sign-in-change alert, no DELETE, and B still signed in.
2. Delay a submitted deletion for A, switch to B, and allow the response to finish.
   Expect B's session retained and no success message claiming B was deleted.
3. With TalkBack, verify the progress status and session-change alert are announced
   and the reload link is discoverable and operable without viewing the screen.

## Branch context

Based on `release/privacy-account-deletion` at
`6ce114861abcd00625f0b243c9a4321e4f6b0c9b` (draft PR #68). This is a separate,
bounded follow-up alongside the registration accessibility work in draft PR #69.
The branches have not been merged together or into production.
