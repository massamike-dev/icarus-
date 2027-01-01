# Stop speaking while Android is busy

2026-12-29. Follow-up to draft #94 at remote commit
`92026f92feedb460d7af7aa3745502d8dec8f201`. This change is independent of
Chat-focus draft #95 and owner-only build candidate #96.

## Change

Voice and Settings previously disabled Stop speaking whenever any voice request
was awaiting acknowledgement, potentially leaving the user waiting five seconds
before being able to request silence. Stop speaking now remains enabled during
another pending voice-control request. It is disabled only while its own stop
request is pending or no native transport is available.

A stop replaces the earlier pending web acknowledgement and clears its timeout.
Late success or failure replies for the earlier request cannot settle the stop,
release its busy state, or overwrite its feedback. Repeated clicks send only one
stop while it is pending. A rejected stop permits an explicit retry and does not
retry automatically. Other controls retain their existing busy restrictions.

The existing Android stop_speaking handler calls WakeWordService.cancelTurn and
queues cancellation of the voice operation. This patch changes only the web
control and acknowledgement handling; dispatch is not proof that audible speech
has stopped. No native permissions or execution policies change.

## Validation

Two new regressions failed against the original code because Stop speaking was
disabled. All 17 focused HUD/voice tests passed after the change. Coverage includes
late success/failure replies, duplicate stop clicks, rejected stop retry, and a
wait beyond the old five-second timeout to check that it cannot replace the stop
acknowledgement. Tests mount the actual App with JSDOM and a mock native bridge.

Full validation with Node v24.24.0 and the existing dependencies: 453 web tests
passed, 57 native/source checks passed, no failures or skips. Production web build
passed with the existing large-bundle warning. `git diff --check` passed.

Commands:

```sh
node --test web/server/hud-controls.test.js
node --test --test-concurrency=1 web/server/*.test.js web/src/password-recovery.test.js
node --test tests/*.test.mjs native/android/scripts/*.test.mjs
cd web && npm run build
```

## Device acceptance still needed

On the owner-only build, use TalkBack or keyboard navigation to request Talk now,
then activate Stop speaking while the first acknowledgement is delayed. Verify
that the stop is reachable, no duplicate start is sent, feedback describes only
the latest request, and speech/command capture actually stops. Repeat with a stop
failure and explicit retry. Test both Voice and Settings. Physical TalkBack,
Android cancellation timing and XREAL hardware are not covered by JSDOM.

No production merge, deployment, signing, tester update or hosted workflow
dispatch is part of this change.
