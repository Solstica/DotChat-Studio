# V9.0.0-alpha.1 test report
Environment: Linux cloud isolated temporary checkout, Node 24.24.0, Git 2.56.1. Real public upstream v1.0.0 4837163, reconstructed MMP→V5→V6→PR1→PR2→V7→V7.1. No real Dot account or confidential workspace chats were used.

| Suite | Status |
|---|---|
| Original Git snapshot/index/review/diff/metrics | PASS |
| Route strategy | 6 PASS |
| V7.1 workspace/Shell mock/Git tests | 29 PASS, 1 Windows SKIP |
| V9 workspace tests | 12 PASS |
| Real installed local HTTP | 6 PASS (5 children + parent) |
| Real host and bridge with mock outbound Dot | 12 PASS (including V9 binding, branch isolation, short reference, fallback and unchanged remote request count) |
| Unified V9 doctor/install/verify, rollback to stable, combined PR2→V9 | PASS on temporary host |
| Pristine private template adoption | PASS using real temporary bare Git |
| Fresh agent restore from pinned revision | PASS with independently instantiated simulation reading temporary bare remote: corrected memory, correct session, prior records, no unrelated session, new result saved |
| Actual GitHub connector | VERIFIED private repo visibility, template-only initializer, isolated fictitious test commit, exact SHA/branch readback and another agent independent readback; main absence check |
| Actual Node/gh PRIVATE sync | REQUIRES_AUTHORIZATION (cloud gh CLI read-only visibility query reported login required; connector ability ≠ Node ability) |
| Chromium optional UI test | FAIL (environment: configured chromium executable missing; actual HTTP/UI source routes passed). No new browser screenshot claimed |
| Windows PowerShell 5.1 / real Dot account | SKIP / NOT_TESTED |

Private fixture details stay in the private workspace and private user report, not this public repository. Current progress is P0 alpha; test scopes do not imply all P1/P2 functionality.
