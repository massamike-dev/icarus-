# ICARUS combined test candidate — 2026-12-18

This follow-up source candidate targets the existing private test preparation
branch (#77, commit `7039a9facdec67773c3f77c09788a0cb878f4533`). It combines
previously separate work into one reviewable delta. It changes neither the app
version nor any service configuration, account, deployment, release or updater.

| Source PR | Behavior carried forward |
|---|---|
| #66 | Recover wake capture when microphone samples stop, even if silencing was reported. |
| #78 | Preserve the current authenticated session on temporary lookup failures; retry only account verification and avoid stale replies. |
| #79 | Announce pending memory removal and restore focus only when appropriate. |
| #80 | Validate Android app-launch acknowledgement against the reviewed target; never auto-retry uncertain launches. |
| #81 | ICARUS Core: blue diamond presence around full-helmet Lil Icarus, compact brand/notifications and static peripheral HUD mark. |

All of #78–80 are based on the exact #77 head. All #81 paths were unchanged
between its main base and #77 except the extracted auth and app shell.
Reconciled the three overlapping files: the app shell and extracted Auth retain
#78 verification and acquire #81 brand marks; the wake service retains #81's
notification mark and #66's recovery ordering. Other supplied files reuse the original Git blobs, except the session regression
suite, which adds a check that the Core stays hidden until account recovery is
verified.

## Validation status

The source branches have independent prior validation, including the five
successful #81 GitHub workflows. These results are NOT a full test run of this
combined tree. The source-level integration checked matching parent revisions,
overlapping paths, source blob reuse, token verification, the companion mark,
and wake recovery ordering.

Hosted CI is intentionally skipped here, following #77's private-test policy:
the default push/PR workflows upload ordinary debug APK artifacts. Run the
combined web and native contract tests in the authorized development environment
and Android JUnit/lint/compile through the private build path before release.
Validate real phone/TalkBack and stationary XREAL behavior and restore Render
access to the existing private service before deployment. No live customer
data or production systems are modified by this source change.

This candidate does not include unrelated older branches, private release
workflow changes (#67), or the older Google sign-in branch (#59). Those require
distinct review and account/provider configuration.
