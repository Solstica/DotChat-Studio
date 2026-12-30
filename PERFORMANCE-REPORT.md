# V10 P0 local performance report (Alpha.1 historic baseline; Alpha.2 rerun below)

**Measured**, Node v24.24.0, Linux x64, Git local repository, temporary SQLite WAL database. Run `node scripts/bench-v10.cjs`. All messages and repository names are synthetic. No actual Dot request, remote GitHub push/read, API usage, credentials or user project was involved. Five local lookup executions per sample; reported search/resolver latency is median; other operations measured once. UTF-16 `String.length` is used for direct character lengths, not token count, bytes or actual network payload length.

## Measured local latency (ms)

| Messages | Append total | Full-history materialization | FTS + substring search median | Context resolver median | Git local checkpoint | Pinned reference (mock proof) | Reference + delta |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 4.42 | 0.11 | 1.69 | 3.55 | 37.37 | 10.49 | 8.96 |
| 100 | 32.23 | 0.23 | 0.85 | 1.97 | 67.96 | 7.09 | 17.85 |
| 1,000 | 211.68 | 20.39 | 3.20 | 10.02 | 101.21 | 4.39 | 3.77 |
| 10,000 | 2,060.03 | 65.38 | 24.52 | 48.20 | 438.85 | 5.06 | 3.98 |

Checkpoint uses actual temporary Git worktree and generated files; remote proof in this benchmark is injected as an explicitly simulated, pinned SHA verification. No statement that network verification or real agent access takes 5 ms is implied.

## Context-only character lengths

| Messages | Materialize all history (synthetic naive comparison) | Local project retrieval C | Local fallback D | Verified same-instance A | Pinned reference B | B + 1 local message |
|---:|---:|---:|---:|---:|---:|---:|
| 10 | 2,336 | 2,214 | 3,069 | 1,468 | 601 | 719 |
| 100 | 24,791 | 2,226 | 3,247 | 1,480 | 603 | 722 |
| 1,000 | 250,241 | 2,238 | 3,277 | 1,492 | 605 | 725 |
| 10,000 | 2,513,741 | 2,250 | 3,307 | 1,504 | 607 | 728 |

Small sessions can exceed naive history length due to explicit IDs/provenance and record labeling. At 10,000 messages the project retrieval body is about 0.09% of the naive full-history materialization length (99.91% reduction); this is **not** a measured reduction relative to the capped existing V9 prompt path. The existing V9 bridge may already truncate history and wraps every request. These numbers are context bodies only (do not include user input, routing instructions, return protocol, attachments or bridge wrappers). Actual full transmission length requires host/bridge instrumentation and cannot be inferred from this table.

Process heap/RSS at end of each iteration: 9.1/48.2, 10.0/53.3, 10.0/71.4, 25.1/133.6 MiB respectively. This is whole benchmark process, including all previous datasets and temporary Git/SQLite activity; not isolated resolver memory or maximum RSS.

## Resolver behavior and bounded work

- A: proven continuous execution instance, caller explicitly forbids replacement; no remote access assumed. Default ordinary unverified turns use bounded D. User-selected manual delta/probe retains legacy protection.
- B: explicit verified-agent access, manual pointer or explicit auto-pointer permission, exact cached private remote revision, ≤5-minute freshness, matching repository, and matching current local checkpoint. Reads local fixed-SHA `SESSION.json` to verify the message boundary. Only complete, bounded unsnapshotted raw-message delta can accompany the reference. Non-message changes or unavailable proof degrade locally rather than send stale memory. No added per-turn network check; cache expiry avoids stale evidence being asserted indefinitely. A provided reference is not proof an agent read it.
- C: session-scoped effective memory and local FTS5 retrieval + fallback substring query for Chinese; no external linked-repository read. Project-wide cross-session sharing is not implemented in this module.
- D: bounded recent messages and relevant same-session history, confirmed memory, task journal and clearly labeled agent-reported work. No full-history materialization.
- E: query-based exact history lookup with sequence IDs, original message IDs and neighbor window; superseded source marked as historical. Exact retrieval remains bounded; large individual messages can be clipped and budget ambiguity should trigger explicit source lookup.

Search budgets (default): context 12,000 chars, history 5,200, memory 3,600, complete delta 5,000, up to 8 results, ±1 neighbor, 6 reference files. Full content remains in SQLite/Git; there is no claim of unlimited recall. Model-reported task state and memory provenance are distinguished from verified local journal events.

## Verification status

- PASS: `node --test tests/v10/resolver.test.cjs` (7/7); Chinese + numeric retrieval, source/neighbor IDs, same-term project isolation, same-agent gate, new automatic pointer authorization and exact queue-proof nonce/SHA, stale/offline/unverified/dirty-memory fallback, 1,000-message budget, injection-resistant SQL filter, mock new agent recovering an actual local pinned Git revision containing a 2.7 → 3.6 μm explicit correction and original source message.
- PASS: synthetic 10/100/1,000/10,000-message benchmark above, no full-history context for the latter.
- NOT_TESTED here: real Dot latency T4–T7, remote first activity, Windows process memory, renderer/page-open timing T9, actual user machine, private real GitHub branch, cold clone/recovery over network, linked-repository content indexing and cross-session project sharing. T0–T11 end-to-end and full-envelope lengths must use host/bridge diagnostics and real entry tests, not fabricated values.

## Alpha.2 rerun (Linux, synthetic, actual temporary Git/SQLite)
| Messages | FTS median ms | Resolver median ms | Checkpoint ms | Full history chars | C retrieved chars | B reference chars |
|---:|---:|---:|---:|---:|---:|---:|
| 10 | 1.32 | 5.49 | 58.60 | 2,336 | 2,214 | 601 |
| 100 | 2.44 | 3.87 | 53.39 | 24,791 | 2,226 | 603 |
| 1,000 | 4.92 | 12.41 | 91.53 | 250,241 | 2,238 | 605 |
| 10,000 | 37.87 | 67.96 | 808.79 | 2,513,741 | 2,250 | 607 |

A tested actual patched host/bridge request (mock remote with actual Git adapter fixture) emitted 2,906 total UTF-16 characters, including context 595 characters, routing/return/bridge wrappers. This is a measured example, not a live provider round-trip or the 10,000-message full transmission. 10,000-message B + one raw delta = 728 context chars. C now may also include explicitly approved same-project facts under the same bound; cross-session raw history remains unavailable. End-to-end real provider, Windows and browser timings are NOT_TESTED.
