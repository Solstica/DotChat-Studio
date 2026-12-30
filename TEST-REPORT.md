# V10 Alpha.2 actual test report
Environment Linux x64, Node 24.24.0, Git 2.56.1; public upstream 4837163, authorized older local installers and existing PR2 patches reconstruct temporary compatible host. No account data, private workspace, live Dot call, or private GitHub push.

| Suite | Actual result |
|---|---|
| Original snapshots / Git index / diff / metrics | PASS |
| Route | 6 PASS |
| V7.1 + V9 workspace / shell simulation / Git | 41 PASS, 1 Windows SKIPPED |
| V10 modules including project registry, memory, queue, resolver, simulated DOM and migration | 38 PASS with V10_TEST_HOST |
| actual installed host HTTP | 6 PASS |
| actual installed host + bridge (only remote transport mocked, includes V10 recovery & ZIP) | 13 PASS |
| Alpha.1 → Alpha.2 update and verify | PASS on separate temporary host |
| Real private adapter using temporary bare Git; exact branch/SHA readback | PASS (local fixture, NOT actual GitHub) |

## Acceptance 01–12
| # | Scope | Result |
|---|---|---|
| 01 | auto branch, first turn project binding, user/assistant SQLite, checkpoint, sync | PASS installed host + temporary Git adapter |
| 02 | 2.7 → 3.6 μm correction, effective CURRENT/CONTEXT, superseded original | PASS |
| 03 | same-name facts separate; explicit same-project sharing and authorization-domain isolation | PASS |
| 04 | 8.4 μm assumption candidate; temporary chat excluded | PASS |
| 05 | new-agent pin, readback exact Git object, no raw history in bridge | PASS mock/new host; real Dot NOT_TESTED |
| 06 | original message ID/sequence, exact history and correction source | PASS |
| 07 | 1,000/10,000 synthetic messages and bounded context | PASS, PERFORMANCE-REPORT |
| 08 | malformed/missing/duplicate/large/disagreeing deltas, visible answer | PASS |
| 09 | 429/cooldown, auth/offline failure, retry budget, crash/restart, unknown task | PASS simulations |
| 10 | private visibility/remote binding/conflict and reachable history audit | PASS simulations |
| 11 | V9 and previous alpha upgrade, CRLF and original data/attachment/index/branch rollback | PASS temporary Linux host |
| 12 | Git DAG/Diff, ZIP, images, Markdown export, original routes, workspace, shell lifecycle | PASS scoped automated assertions; actual Windows PowerShell SKIPPED; full real Chromium, PDF/KaTeX render and manual study workflow NOT_TESTED |

No failures in listed completed suites. Before this revision, base alpha.1 was also run (34 PASS, migration skipped without fixture). Do not interpret partial verification of #12 or mock remote of #05 as live certification. Actual Windows 11, real private GitHub and new Dot end-to-end NOT_TESTED. No screenshot or E2E real provider latency claims.

## Trace V2 installer compatibility regression (Alpha.2 patch)
Actual reproducible case: reconstruct V9 from upstream 4837163; base doctor returned ready; original 4,832-byte generated dot-bridge-check-v2 script added tracing to both source files; unchanged original V10 doctor failed exactly `V9 source drift: server.mjs`. New doctor reports exact-known overlay; update verifies original source-only temporary copy with unchanged baseline validator, archives exact before/original diagnostic source snapshots, detaches two files, installs V10, verify returns v10-installed. Rollback preserves prior data and archive.
Five new tests: exact LF/CRLF recognition; forged hashes and modified wrapper/body rejection; incomplete/extra backup refusal; actual V9 migration + data and logs/archive preservation + rollback; actual V9 rejection if unrelated source drift or modified diagnostic original. Real Windows/user host still NOT_TESTED. No credentials, actual logs, or user data included.

## Narrow Git binding / short-reference patch
- Actual Alpha.2 b404642 source host rebuilt from 4837163 + existing upgrade chain, new doctor/update/verify PASS. No account, private project data, or real remote Dot request.
- Targeted existing Git UI and resolver tests: 10 PASS. Simulated renderer switches chat to the correct workspace and permits explicit ordinary repository. Old pinned AGENTS retains the inline schema; exact new pinned AGENTS enables the short form; bounded local fallback and complete raw delta behavior preserved.
- Actual installed host/bridge, remote transport mocked: 13 PASS, including actual scoped Git read history, same-branch commit tree/preview, refusal of foreign SHA, workspace UI write and temporary session, correction, mock private push/readback, and recovery.
- Equivalent short-reference mock fixture: actual full envelope 2,906 -> 2,072 UTF-16 characters (-834, 28.7%); no exact real-provider timing or token implication.
- No broad benchmark rerun, UI redesign, queue changes, candidate extraction changes or live-account test. Actual Windows installation of this patch and real Dot recovery not tested here.

## Empty-session and automatic prompt follow-up
- Isolated installed host from 6ba4578: doctor reports upgrade required; update and verify PASS. Actual host POST /api/sessions/:id/messages, actual bridge packet construction/route matching, fake room transport and private adapter backed by a disposable real bare Git repository; no live Dot or private account calls.
- Same first input “你好”: 2,410 → 1,028 UTF-16 characters in complete posted envelope (-57.3%), task text 1,392 → 10; unchanged bridge routing 1,018; zero history/return protocol/legacy handoff, visible reply and both original messages saved, no erroneous missing-footer issue.
- First substantive input “正式样品厚度为47 μm”: full M1 retained, 2,077 chars, parsed 47 μm active via valid synthetic delta. Automatic background sync after one authorized configuration, actual local Git push and readback of fixed SHA; next prompt “当前正式厚度是多少” uses GitHub pointer and exact pinned AGENTS, mock reads CURRENT at SHA, 1,757 chars, no prior raw statement/full M1/legacy cumulative summary. Pause -> bounded local fallback with fact. Unknown result posts once (4 total for 4 user turns). Not a latency or actual Windows/real Dot recovery claim.
- No real service pressure test; no broad rerun. Proof expires after 5 min by design; next eligible background sync re-verifies rather than blocking sends. Latest Windows upgrade and actual connector read NOT_TESTED.
