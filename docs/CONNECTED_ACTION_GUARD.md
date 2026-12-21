# Connected Android action guard — December 21, 2026

## Behavior

Reviewed Chat actions previously treated protocol version 1 as sufficient readiness, even when the correlated status explicitly said connected=false or omitted a valid connection flag. Readiness now requires connected===true as well as protocol version 1. The same predicate prevents an unconfirmed native voice session from restoring a saved conversation.

Rejected readiness sends no device action and gives reconnect/update guidance. A later connection does not automatically retry an action: a fresh explicit review is required. Existing transport identity checks, timeouts and post-dispatch uncertainty handling remain unchanged. Raw diagnostic status is still available through readDeviceStatus.

Android's IcarusNativeBridge.statusJson already supplies connected=true and actionProtocolVersion=1. Test fixtures were aligned with that existing contract. Hosts that omit the connection flag now fail closed for reviewed Chat actions and native voice context restoration.

## Validation

Base: main commit 1e19749c1801f86e32e20b61439cacd16376cec5, tree 7356c66bfea694df89fe9ec582ca1521c08531ca. The isolated worktree matched that tree before edits. PR #90 remains separate and unchanged.

- Both new regression tests failed on the original source.
- All 37 focused device-action, assistant and Chat-context tests passed.
- Eight invalid connection values covered: false, missing, null, 0, 1, string true, object and array. Tests assert no dispatch, no restored voice session and callback cleanup.
- Reconnection regression confirms no automatic retry and a successful fresh explicit request.
- All 57 native/source-contract checks passed.
- Web build and diff checks passed; existing large-bundle warning remains.
- Full web suite: 442 passed, 2 failed, zero skipped/cancelled. It encountered two intermittent focus assertions in unchanged account UI tests: mailbox-code focus and native Google-link password focus. All 10 account UI tests passed in an isolated rerun. These tests wait for the element to exist before asserting focus, while the implementation focuses in a React effect; this suggests a timing race, but this change does not resolve or suppress those failures.

Node v24.24.0, existing dependency installation. Tests use simulated native callbacks and provider responses; no live account changes or real phone actions. Chat results use the existing polite live region, checked by source review. Actual spoken output, TalkBack, browser and physical Android/XREAL behavior remain unverified; local Chromium is unavailable. Android source was not changed or compiled.

Commands:
```sh
cd web
node --test server/device-actions.test.js server/assistant.test.js server/chat-context.test.js
node --test --test-concurrency=1 server/*.test.js src/password-recovery.test.js
node --test server/auth-ui.test.js
npm run build
cd ..
node --test tests/*.test.mjs native/android/scripts/*.test.mjs
git diff --check
```

## Remaining checks

Using a simulated Android host, return a correlated protocol-1 status with connected=false and review an app-open proposal. Confirm no action message is posted and the result says nothing was sent. Change the fixture to connected=true; confirm no automatic retry occurs, then explicitly review again. Verify the same behavior and readable recovery feedback with TalkBack on a test device before release.

No merge, deployment, release, hosted build, expense or sensitive permission change. CI skipped to avoid publishing an unrelated debug APK.
