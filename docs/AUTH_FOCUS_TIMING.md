# Account focus timing validation — December 26, 2026

## Problem and change

The mailbox-verification and native Google account-link tests waited for an input to exist, then immediately asserted focus. The application applies that focus in a React effect after rendering. The preceding validation run caught both assertions before their effects ran; isolated retries passed.

The two tests now wait for the actual focused element within the existing bounded wait, retaining all assertions about session issuance, credentials, challenge proof and Google request reuse. Each runs with 0, 100 and 200 ms of injected latency per mock HTTP response. The 200 ms case doubles the 100 ms baseline latency; this is not a bandwidth throttle, CPU slowdown, network-loss simulation or proof of real mobile performance.

Only the test fixture and these tests change. Application code, authentication behavior, native services, versions, workflows, release artifacts and permissions are unchanged.

## Validation evidence

- Base main commit: 1e19749c1801f86e32e20b61439cacd16376cec5. Initial local source tree matched 7356c66bfea694df89fe9ec582ca1521c08531ca exactly.
- Full sequential web suite: 446 passed, zero failed/skipped/cancelled.
- Focused account UI suite: 14 passed, zero failures.
- Negative control: temporarily removed the two application focus effects locally; all six affected tests failed, with zero passing. Restored the exact original application bytes afterward and confirmed no application-source diff. This demonstrates that waiting for focus does not hide a missing focus implementation.
- Web production build passed; existing large-chunk warning remains.
- Node v24.24.0 with existing installed dependencies; no fresh npm ci.
- JSDOM and simulated responses only. No real Google credentials, emails, accounts or phone actions were used.

Commands:
```sh
node --test web/server/auth-ui.test.js
node --test --test-concurrency=1 web/server/*.test.js web/src/password-recovery.test.js
cd web && npm run build
```

## Remaining validation

Confirm with TalkBack on a disposable test account that verification-code and account-link password fields receive focus when they appear, including on a slow connection. Real browser, Android, XREAL and spoken output checks were not run. Chromium remains unavailable locally.

The previous navigation and connection-guard drafts and the Build 60 release candidate are preserved. This branch does not integrate or deploy them. CI is skipped to avoid unrelated debug artifact publication.
