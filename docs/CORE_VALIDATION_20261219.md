# Combined ICARUS Core validation — December 19, 2026

## Candidate and result

Validated PR #82 at commit `60c6cc955cb3a46a10539af0ec2ac5fc1a048d10`, tree `90378cb5b0087037f616952b4aa843f26fa0b72a`. This closes the combined web/source-test gap documented in TEST_CANDIDATE_INTEGRATION_20261218.md; it is not device or release approval.

| Check | Actual result |
| --- | --- |
| Full web suite, sequential execution | 424 passed; zero failed, skipped or cancelled |
| Root native/HUD/source contracts | 43 passed |
| Android script contracts | 14 passed |
| Web production build | Passed; existing chunk-size warning (entry about 1 MB minified) |
| Source whitespace checks | Passed |
| Playwright visual smoke | Blocked before tests: bundled Chromium executable absent |
| Android JUnit, lint and compile | Not run: no Gradle executable/wrapper or Kotlin compiler available |
| Physical Android, TalkBack and XREAL | Not run; no device interaction |

Node v24.24.0; reused the existing development dependency installation, not a fresh npm ci. Tests use simulated account/provider/native responses. No paid provider calls, real phone commands, production data changes, or service changes were performed.

## Reproduction

From the candidate's web directory:

```sh
node --test --test-concurrency=1 server/*.test.js src/password-recovery.test.js
npm run build
```

From the repository root:

```sh
node --test tests/*.test.mjs
node --test native/android/scripts/*.test.mjs
git diff --check
```

Source coverage includes session-recovery failure/retry and stale-account isolation, hiding ICARUS Core until identity is verified, memory status/focus behavior, native voice-state presentation and app-target acknowledgement checks. JSDOM assertions and CSS source checks do not establish actual screen-reader speech, visual contrast or hardware performance.

## Source recovery and scope

Direct Git fetch failed certificate-chain validation. The authorized GitHub connector supplied the current tree and 23 changed files. Each fetched blob was checked against its Git object ID; unchanged files came from the existing local repository. The resulting full local Git tree exactly matched the remote candidate tree above. PR #82's head was rechecked unchanged after validation. No open standalone issues were returned. The on-demand development task had no recorded last run, and the current candidate had no pull_request workflow runs.

The default Playwright browser was missing. A temporary local attempt to use /usr/bin/chromium also failed because its underlying /usr/lib/chromium/chromium binary was missing. That temporary script edit was reverted; no runtime or test-source edits are included in this report.

## Remaining gates

1. In an environment with Playwright Chromium installed, run the existing browser fixture after `npm run build -- --base=./`, then `node scripts/visual-smoke.mjs`. All fixture native responses remain simulated.
2. Use the authorized private Android build path for JUnit/lint/compile, retaining the existing private-artifact policy. This run did not trigger hosted workflows, publish APKs, merge branches or deploy.
3. On a disposable test account and stationary device, interrupt startup connectivity, recover with Retry, verify TalkBack announces the error/recovery and voice remains associated with the same account. Verify sign-out remains closed; test memory removal pending/completion focus and reviewed app target feedback.
4. Physical wake recovery and XREAL rendering remain separate hardware checks. This report does not resolve private hosting availability.

No new user decision is needed to review this report. Deployment and distribution remain outside this change.
