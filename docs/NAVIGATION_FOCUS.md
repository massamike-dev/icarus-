# Navigation focus — December 20, 2026

## Behavior

Switching workspace pages previously left keyboard focus on the navigation control or lost it when the initiating content disappeared. The destination heading now receives focus after the new page commits, making the new location available to assistive technology without adding a Tab stop.

The handoff runs only for page changes initiated through the existing navigation handler. Startup, same-page selection and asynchronous content refresh do not move focus. A newer focus choice made before the commit is preserved. Draft handoffs still populate Chat without submitting a message. The existing document-title and scroll behavior are unchanged.

## Validation

Based on main commit `1e19749c1801f86e32e20b61439cacd16376cec5`; the recovered source tree matched `7356c66bfea694df89fe9ec582ca1521c08531ca` before edits. Existing worktrees and production were preserved.

- Two new focus regressions failed on the original source.
- All 10 dashboard tests passed after the fix, including three new cases covering six destinations, initial/same-page focus, draft handoff, newer focus selection and later refresh.
- Full sequential web suite: 445 passed, zero failures/skips/cancellations.
- Native/source contracts: 57 passed.
- Web production build and diff checks passed. Existing large-bundle warning remains.
- Node v24.24.0; reused the existing dependency installation rather than running npm ci.

Commands:
```sh
cd web
node --test server/dashboard.test.js
node --test --test-concurrency=1 server/*.test.js src/password-recovery.test.js
npm run build
cd ..
node --test tests/*.test.mjs native/android/scripts/*.test.mjs
git diff --check
```

JSDOM verifies DOM focus, tab index and navigation state. It does not prove spoken output or real-browser keyboard behavior. Playwright Chromium and the system Chromium binary are unavailable in this environment; browser, physical TalkBack and Android/XREAL runtime checks were not run. No Android source changed. Hosted CI intentionally skipped to avoid publishing an unrelated debug APK.

## Device acceptance checklist

1. With TalkBack or a desktop screen reader enabled, activate each primary destination. Confirm the new heading is announced once and subsequent traversal begins in the new page.
2. Move between Home and Chat through a suggestion. Confirm the draft appears without sending; navigate back with keyboard and confirm usable focus.
3. Select the current page again, and refresh Memory while using an input. Confirm there is no unexpected focus jump.
4. Check initial sign-in, narrow-screen navigation and companion navigation for focus regressions.

No merge, deployment, release, expense, permission change or real phone action is part of this change.
