# Reviewed action acknowledgements after a connection change

December 14, 2026. Stacked on draft PR #72, commit
`cf67b0df2bbdbdd9eb462d90f5523254c499f9ed`.

The Chat action adapter verified transport identity during its support check, but
not when consuming an action result. Replacing/removing the bridge after dispatch
could still yield "Android confirmed flashlight on" or a stale battery reading.
A correlated acknowledgement now also requires the currently selected transport to
be the same object used to dispatch the action. Otherwise it returns an explicit
connection-changed/unknown result and asks the user to check before retrying.
No automatic retry occurs; the original action may already have started.

This is a conservative identity guard, not proof of response provenance or action
completion. It cannot detect a bridge replaced and restored between observations,
or internal native lifecycle changes that preserve the same JavaScript object.
No native protocol or permissions change is included. Existing timeout, cancellation,
request correlation, callback cleanup and normal result handling remain in place.

## Validation

- Two new regression tests failed on the original source with false-success output.
- All 20 device-action tests pass with the change. New cases cover replacement,
  removal, legacy-to-canonical upgrade, unrelated and stale responses, no resending,
  callback cleanup, and a fresh action on the replacement connection.
- Full web suite: 373 passed, zero failed/skipped/cancelled.
- Native source contract suite: 12 passed, zero failed.
- Vite build and git diff --check pass; existing large-chunk warning remains.
- Runtime: Node v24.24.0, reused installed dependencies; no fresh dependency install.

These checks use simulated Android responses. No actual calls, device actions or
paid services were used. There are no UI markup changes or new accessibility DOM
assertions; real-browser, TalkBack, voice output, Android compilation and XREAL
checks remain pending. No merge or deployment is included. CI is skipped on this
review commit to avoid initiating hosted builds during this run.

## Manual verification before release

Use a non-production harness with a stubbed native transport. Dispatch a reviewed
flashlight action, replace the transport before delivering its matching response,
and check that Chat displays the connection-changed uncertainty message without
sending a second action. Verify TalkBack announces that message. Then run a new
battery request and verify it checks support on the replacement transport and uses
only the new request's result. On-device behavior still needs separate testing.
