# Reject oversized native voice commands

December 15, 2026. Based on draft #73 at
`5183f1cd196fa9b91f6879002ef15769e78499be`.

## Problem and change

The cloud transcription endpoint now rejects transcripts over 1,000 UTF-16 units,
but Android recognition still reaches HandsFreeSession.handle directly. Its cloud
interpretation request used text.take(1000), silently discarding trailing words,
including possible corrections. Deterministic parsing and pending confirmation
also ran before any length validation.

A small VoiceCommandLength policy now rejects raw inputs over 1,000 UTF-16 units
at the start of handle, before parsing, confirmation or local/cloud interpretation.
It cancels a pending unexecuted proposal and uses the existing speech path to say:

> That command was too long. Nothing was executed. Try Hey ICARUS again with a shorter command.

Accepted cloud commands are sent intact. There is no automatic retry or new network
call. The raw length check is conservative: surrounding whitespace counts too.
Kotlin and JavaScript String.length both count UTF-16 units. Long stop/home text
is also rejected; ordinary short stop/home commands preserve existing behavior.

This does not change the generic message for a cloud transcription HTTP 422, fix
microphone capture duration limits, or detect truncation by the speech recognizer.
No permission, account, wake-word, HUD or deployment settings were changed.

## Actual validation

- Two added source-contract checks failed on the old source, then passed after the
  guard and removal of text.take(1000). They check control-flow placement, pending
  cancellation, the spoken-message call and intact cloud serialization. These are
  static assertions, not execution of Kotlin or an Android session.
- 14 native source-contract checks passed (zero failed/skipped/cancelled).
- 372 web tests passed (zero failed/skipped/cancelled), on this branch alone.
- Web build and git diff --check passed. Existing large-chunk warning remains.
- Node v24.24.0, existing installed web dependencies; no dependency installation.
- Added three Kotlin/JUnit tests for 999/1000/1001 boundaries, trailing corrections,
  long confirmation-like input, and supplementary Unicode characters. NOT RUN:
  no Gradle executable/wrapper or Kotlin compiler was available in this environment.
- Android compilation, runtime flow, audible output, TalkBack and physical XREAL
  testing remain unverified. Web build success does not validate Android compilation.

## Required before release

In the established Android build environment run the new VoiceCommandLengthTest
and full Android unit tests, then compile/lint the debug app. With mocked recognized
text and a non-production command service, inject 1,000-unit and 1,001-unit inputs:
verify only the accepted request is sent, with its complete text. Repeat the oversized
case while waiting for confirmation: the pending proposal must be cancelled, no
execution request sent, and the shorter-command message spoken. Verify a later
ordinary short command works and short cancel/home behavior is unchanged.

The commit skips hosted CI to avoid starting billable builds. No paid transcription,
real calls or other live phone actions were performed. This draft is stacked on #73;
all existing drafts and worktrees are preserved. Nothing was merged or deployed.
