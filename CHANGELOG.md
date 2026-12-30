# Changelog
## 7.1.1
- Consolidate V7/V7.1 canonical files and verified PR2/V7 upgrade path; retain legacy V6 compatibility.
- Include Git graph, rich commit/detail/tree, terminal safety and existing regression tests.

## 9.0.0-alpha.1
- Actual Git + SQLite isolated local conversation workspace and event/route journal.
- Explicit per-conversation capture and checkpoints, correction provenance, historical fork.
- Private-only manually confirmed sync with historical secret scan, no force, remote SHA readback.
- Opt-in short Git reference with conservative fallback and existing routing. No extra remote Dot calls.
- Unified reversible V9 install and workspace CLI; local/workspace status in single existing desk.

## 10.0.0-alpha.2
- 安全首轮项目自动归属与人工首轮选择；未知/歧义隔离。
- 清晰授权的同项目/同同步域事实共享、来源及冲突保护。
- V9 已绑定会话显式采用、既有 V10 可逆更新、Git 祖先固定 SHA + 纯消息增量。
- 实际宿主 HTTP/桥接测试、模拟私库真实临时 Git 推送读回、迁移及合成大历史。
- 未认证真实 Windows、GitHub 私库及真实 Dot；保留草稿 PR。

### Alpha.2 安装兼容补丁
- 精确识别已知 trace-v2 插桩及其原始备份；先完整原基线预检，再解除诊断并保留备份与日志，未知修改或伪造哈希拒绝。
- 新增 trace-status 脱敏定位命令和五项离线回归。

### Alpha.2 Git binding + short reference patch
- Existing Fork-style Git view defaults to the selected ordinary chat's actual V10 worktree/branch. Changing chat resets to that branch; explicit ordinary repository selection remains available. Workspace is read-only in the viewer; background worker owns checkout/commit/sync. No fallback to main or unrelated project on missing/temporary binding.
- On verified Git pointer turns only, task includes the fixed repo/branch/SHA/session and current request + bounded complete raw delta. No mandatory cumulative legacy summary. Legacy MEM/DONE remains parse-compatible; routing, user settings, queue, and UI layout unchanged.
- Write the stable memory exchange schema to the known generated branch AGENTS template. Only its exact fixed-SHA contents permit short dynamic memory instructions; old/custom guides keep inline schema. No private workspace main change or historical rewrite.

### Alpha.2 empty-session prompt patch
- 首轮无历史、无附件、默认自动上下文的严格短问候（如“你好”）只传当前消息，不传空资料、M1 或旧累计摘要；原消息和回复仍进入正常本地及已授权后台工作区。无需返回 M1，不标缺失异常。
- 首轮有事实/任务的输入仍保留完整 M1；普通自动本地回退不再重复请求旧累计摘要。有明确旧上下文、验证 probe 或 delta 的兼容路径保持原样。
- 已授权新会话首次持久化用户消息自动加入同步队列，补救首次写入后、加入队列前中断的边界；空/临时和未授权旧会话不自动上传。固定 SHA 的 GitHub 引用缩短为仓库、分支、SHA、会话目录和必要完整增量；只在该 SHA 存在确切规范时使用短 M1 指令。
- 5 分钟私库证明过期仍严格本地降级；普通消息的已授权后台同步会重新核验，不为发送问候或普通任务阻塞等待 GitHub。未更改路由、回执、未知状态防重派、轮询、UI 或候选规则。
