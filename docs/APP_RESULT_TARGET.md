# Reviewed app-launch result — 2026-12-18

## Problem and change

Chat previously treated any nonempty app label in a correlated Android launch
acknowledgement as acceptance of the reviewed request. For example, a Maps
request followed by a Messages acknowledgement was reported as accepted.

The acknowledgement now must match the reviewed app name, ignoring case and
surrounding whitespace. A different, partial, missing or non-string label leaves
completion unknown and asks the user to check the phone before retrying. No
request is automatically repeated. Even a matching acknowledgement only confirms
Android accepted the request; it does not claim the app completed the user's task.

The existing native openApp implementation already resolves exactly one installed
label, case-insensitively, and returns that label. This change validates that
existing contract without changing the protocol or Android implementation.

## Scope

Based on the combined testing candidate in draft PR #77, remote commit
7039a9facdec67773c3f77c09788a0cb878f4533. Separate drafts #78 (session recovery)
and #79 (memory-removal focus) are unchanged. No release, deployment, merge,
permission change, dependency change or version bump.

## Validation

- Reproduced the wrong-app acknowledgement against the original implementation.
- 21 focused device-action tests pass, including nine app-label cases and checks
  that no automatic retry occurs and the result subscription is disposed.
- All 400 web tests pass sequentially on Node 24.24.0. This branch is based
  on #77; it does not include the additional tests in the separate #78/#79 drafts.
- 14 native source-contract checks pass; these do not compile or run Android.
- Production web build passes with the existing large-chunk warning.
- Source accessibility review: action results are appended to Chat's existing
  polite live region. Actual browser/TalkBack speech is not verified.

## Device check

With a disposable Chat action while stationary, review and confirm one exact
installed app name. Verify Android opens that app and the response describes
acceptance rather than completed work. With TalkBack, verify the result is read.
Wrong-target payloads are tested using a simulated bridge, not a physical phone.
