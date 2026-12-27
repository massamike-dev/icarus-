# Combined accessibility and action reliability candidate — December 27, 2026

## Scope

Combines the three recent development drafts on an isolated review branch based on main 1e19749c1801f86e32e20b61439cacd16376cec5:

| Source | Exact source commit | Included behavior |
| --- | --- | --- |
| #90 | d8775f443b41bc5b20f977f8c62d6fec9f5595b4 | Focus destination headings after navigation, preserving newer focus choices. |
| #91 | 433d03bc4d1a4885086efc8bc4d4529ebbdfb4a6 | Require a confirmed Android connection before reviewed actions and native voice-context restoration. |
| #93 | d89137f5d1c43c0bd87a910ad3442629c643066f | Wait for account focus effects; cover 0/100/200 ms mock HTTP response latency. |

Each local source tree was compared with its GitHub commit tree before integration. All three apply without conflicts. No additional runtime behavior was introduced beyond those reviewed changes. Existing branches and worktrees were preserved.

This report describes the combined candidate. Validation results in the three source documents describe their historical, separate snapshots; in particular, the earlier account-focus test failures recorded for #91 are addressed by #93.

## Validation

Full sequential web suite: 451 passed, zero failed/skipped/cancelled.

Node v24.24.0, reused existing dependencies. All 57 native/source-contract checks passed. Production web build and diff checks passed; the existing large-chunk warning remains.

Commands from the repository root:
```sh
node --test --test-concurrency=1 web/server/*.test.js web/src/password-recovery.test.js
node --test tests/*.test.mjs native/android/scripts/*.test.mjs
cd web && npm run build
```

Tests use simulated native/provider replies and isolated data, not live phones or production accounts. Doubled mock latency is not bandwidth throttling or physical-network validation.

## Remaining gates

- Real-browser keyboard and TalkBack: switch sections, enter verification/linking codes and confirm destination focus is announced without unexpected jumps.
- Simulated native connection loss: review an app action, confirm no dispatch on unconfirmed status, reconnect and confirm no automatic retry.
- Physical Android behavior and signed build validation remain unperformed for this candidate. XREAL runtime is unchanged and untested here.
- Build 60 draft #92 contains separate Android manifest/version/signing work and is not included. This integration does not supersede that release candidate.

No main merge, production deployment, hosted build, artifact publication, expense or permission change. The branch is a source candidate for review, not an installed update. CI is skipped to avoid an unrelated generic debug artifact.
