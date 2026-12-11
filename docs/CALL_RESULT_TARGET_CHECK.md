# Reviewed call result target checks

December 11, 2026; based on main 167eb10f09f5475003b2d8ea761ac58f7098a44e.

The web reviewed-action adapter previously accepted any well-formed phone number
in a correlated Android call acknowledgement, even if a different explicit number
was reviewed and sent. It now compares the reported number with the reviewed
number, ignoring only spaces, parentheses, and hyphens. Digits and a leading plus
must agree; country codes are never inferred. Malformed and punctuation-only
returned numbers remain unknown. Named-contact resolution stays with Android.

This is acknowledgement validation, not prevention or cancellation of an already
sent call. A mismatch returns the existing completion-unknown message without
retrying. Even matching acknowledgements only report request acceptance, never
independent proof that a call connected. Native voice parsing/execution is unchanged.

Validation:
- The new mismatch regression failed against the original implementation.
- All 18 device-action tests passed with the fix, including two new tests covering
  matching formats, differing digits/prefixes, malformed values, contact resolution,
  callback cleanup, and no retry.
- All 371 web tests passed; Vite build and git diff --check passed.
- Vite retains the existing large-chunk warning.
- All call responses were simulated. No real calls, paid services, deployment,
  merge, or permission changes occurred.

Manual accessibility/device verification remains pending. In a test harness with
native calls stubbed out, inject a mismatched number and confirm that the result
is presented as unknown and announced by the existing Chat accessibility path.
Inject a formatting-only match and verify it says accepted, not completed. Verify
that neither case sends a second call request. Actual TalkBack, Android calling,
and XREAL behavior are not established by these adapter tests.

Open account/privacy/memory PRs #68–71 remain separate and unmodified.
