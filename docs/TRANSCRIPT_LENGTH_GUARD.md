# Preserve complete cloud voice instructions

December 12, 2026; based on main 167eb10f09f5475003b2d8ea761ac58f7098a44e.

The cloud transcription adapter previously returned only the first 1,000 JavaScript
string code units. A trailing correction or cancellation clause could be discarded.
It now rejects trimmed transcripts exceeding that existing limit with HTTP 422 and
`transcript_too_long`. Accepted text is returned intact after whitespace trimming.
This does not improve recognition accuracy or guarantee interpretation of corrections.

Validation:
- The oversized-transcript regression failed against the original implementation.
- Five transcription tests pass, including three new tests for rejection, exact
  boundary preservation, and empty/non-string provider responses.
- All 372 web tests, Vite build, and git diff --check pass. The existing large-chunk
  build warning remains.
- All provider responses were mocked; no paid API request or real recording was used.

Source review found that CloudCommandCapture rejects non-200 responses before
returning text and HandsFreeSession speaks its existing transcription-unavailable
fallback instead of passing the result to handle(). This is source inspection,
not verified Android runtime behavior. A specific spoken command-too-long message
is not implemented. Native voice recognition, wake detection, and XREAL are unchanged.

Pending device/accessibility check in a test environment with a stubbed provider:
1. Return a transcript over 1,000 code units ending with a correction. Verify HTTP
   422, no shortened text, no interpretation or device action, and audible failure.
2. Return exactly 1,000 code units and confirm the response preserves all text.
3. Return normal short speech and check the existing voice flow still works.

No merge, production deployment, permissions, or existing PRs #68–72 changed.
