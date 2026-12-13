# Combined validation of PRs 68–73

Validated December 13, 2026. This report is documentation only; it does not merge
or ship the six changes. All six PRs remained open at inspection, and issue search
returned no open issues. Main remained at the base below.

## Exact inputs

Base main: `167eb10f09f5475003b2d8ea761ac58f7098a44e`.

| PR | Purpose | Head used | Delta base |
| --- | --- | --- | --- |
| #68 | Privacy and deletion pages | `6ce114861abcd00625f0b243c9a4321e4f6b0c9b` | main above |
| #69 | Registration and accessible auth | `c1da226efe6fffbe85595ffc93b0b48b3c2aae11` | #68 head |
| #70 | Deletion session guard | `b9551ac02a84f015454568dbf8fe4b4c0cce3bf4` | #68 head |
| #71 | Memory removal feedback and focus | `45efa27fe26b86bf32a655fb63a4cfc16b98997a` | main above |
| #72 | Call acknowledgement target validation | `cf67b0df2bbdbdd9eb462d90f5523254c499f9ed` | main above |
| #73 | Reject oversized transcripts | `5183f1cd196fa9b91f6879002ef15769e78499be` | main above |

In a new isolated worktree at main, each delta was checked with `git apply --check`
and applied with `git apply` in table order. No conflicts or manual resolutions.
No merges or cherry-picks were performed. The resulting 19-file change was staged
only to fingerprint its complete source tree:
`6e387144223d17d02c76e7acadfab755b7ac26ac` (`git write-tree`).

## Results from the combined source

| Check | Observed result |
| --- | --- |
| `cd web && npm test` | 392 passed; 0 failed, skipped, or cancelled |
| Native source contracts, command below | 12 passed; 0 failed |
| `cd web && npm run build` | Passed; 1,617 modules transformed |
| `git diff --cached --check` | Passed |

Native contract command:

```sh
node --test tests/native-contract.test.mjs tests/private-hud-contract.test.mjs native/android/scripts/local-runtime-contract.test.mjs
```

Runtime: Node v24.24.0, using the existing installed web dependency tree, not a fresh
npm ci. Repository CI specifies Node 22, so this does not establish that runtime's
results. Build retains the large-chunk warning (main JS 998.99 kB, gzip 275.26 kB).

The full suite includes the added DOM checks for auth labels, validation focus,
status/error roles, deletion session changes, and post-removal memory focus. It
also includes mocked call-result and cloud transcription regressions. Passing them
together checks coexistence; it is not an end-to-end browser sign-in/deletion test,
audible TalkBack verification, Android compilation, or physical XREAL testing.

## Reproduce safely

Use a fresh isolated worktree at the base SHA. Fetch the listed PR branches first
if the commits are not present. For each table row, run the following with its exact
base and head, stopping on any error:

```sh
git diff --binary BASE_SHA HEAD_SHA > /tmp/icarus-review-delta.patch
git apply --check /tmp/icarus-review-delta.patch && git apply /tmp/icarus-review-delta.patch
```

After all six deltas, provide web dependencies and run the checks above. Remove any
local dependency symlink before staging; stage only web/src, web/server, and docs,
then compare `git write-tree` with the fingerprint above. New source or dependency
changes require new validation; do not generalize this result to future PR heads.

## Remaining review and device gates

- #69 and #70 depend on #68. Review that base first; #71–73 are independent changes.
  All merges and deployments still require Michael's explicit approval.
- Verify real-browser registration and sign-in return to account deletion with
  disposable accounts on a non-production host, including a cross-tab account switch.
- Use TalkBack to verify auth errors, deletion progress/session-change feedback,
  and memory-removal completion/focus. DOM semantics alone do not establish speech.
- With native actions/provider responses stubbed, verify mismatched call targets
  report uncertainty and oversized transcripts never reach interpretation. A specific
  spoken command-too-long message remains unimplemented.
- Prior runs reported unavailable Chromium and an HTTP 403 installing it. No browser
  installation was retried here. Production domain routing, live services, wake-word
  reliability, and XREAL hardware remain unverified by this run.

No application code was newly changed in this run, and no original branch was
modified. No live accounts/memories were deleted, calls placed, paid AI used, APK
published, permissions changed, or production service touched.
