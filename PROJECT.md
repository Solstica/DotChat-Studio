# 当前项目状态
版本 V9.0.0-alpha.1（P0 可运行，非完整九代最终版）。稳定基线 main 的 V7.1.1 整合 PR #3：b802903386d82f263c436100345349d1524fdd48；其完整树与 release/v7.1-consolidated 相同，继承 PR #1/#2。旧 V6 兼容源保留；独立 src/workspace 对应最新 Git、Shell、进度。没有公开完整上游程序。

## 已完成
- src/v9/git.cjs: 受限 Git 调用、路径约束、私库可见性核验、显式非快进禁止。
- src/v9/workspace.cjs: 本地 bare repo 与每会话 worktree、SQLite 事件队列/FTS、隔离/重命名/归档/历史分叉、记忆来源及用户更正、任务状态、Git 快照、手动同步。
- src/v9/host.cjs + patch.cjs + ui.js: 实际宿主关闭默认同步、显式绑定未来消息、对话页状态、手动本地检查点、符合条件的短引用派发保留既有路由协议。
- studio.cjs + src/v9/install.cjs: 校验、安装/回滚、workspace CLI。合并层保留旧 V7.1 功能。
- tests/v9 和 tests/workspace: 本地/mock 验收，详见 TEST-REPORT.md。
## 未完成/后续
通过主/子代理连接器分别验证私库模板与精确分支/SHA 读取；实际本地 gh 未授权，真实 Windows、真实 Dot 经客户端的代理恢复仍待确认；指针模式默认关闭。未实现自动后台 push、多端拉取自动恢复、全局/跨项目记忆管理、选择性成果合并、完整性能 T0–T10、自动搬迁旧对话。当前远端只允许显式同步到确认 PRIVATE 的目标；不自动导入历史/附件二进制。
