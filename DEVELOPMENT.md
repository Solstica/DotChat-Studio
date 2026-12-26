# 本地开发
要求 Node 24、Git。clone 后 npm test（无第三方包）。先在临时、已装 PR2 的用户有权使用的上游副本 node studio.cjs doctor <host>，install、verify、运行真实本地 HTTP 和桥接模拟测试。必要时 rollback。切勿执行真实 Dot 账号测试或包含登录配置的克隆。
修改扩展源后重新生成目标校验值并复验安装；保持被测源码与安装器一致。不要通过修改哈希跳过不兼容宿主。提交仅扩展变更，review 后合并。

## V9 CLI
运行 `node studio.cjs workspace init <root>` 初始化专用空目录；list、create <title> <project-id>、status <sid>、rename <sid> <title>、archive <sid>、checkpoint <sid>、search <sid> <query>、fork <sid> <revision> <title> 等操作中 root 都是 op 后第一个参数。
sync <root> <sid> <owner/repo> --confirm-private-sync 需要已登录且有权限的 gh 与 Git。enable-pointer <root> <sid> --confirm-agent-access 仅在已真实验证所选代理读私有 ref 后使用。disable-pointer 可撤销；pointer <root> <sid> <task-id> <text> 仅生成当前可用引用或回退状态，不发远端请求。
使用 PowerShell `scripts/verify-windows.ps1 -HostRoot D:\Dot-super` 执行离线模块与 doctor/verify；明确关闭客户端后加 -Install 才安装并运行隔离 HTTP 回归。

在本地 workspace init 后、任何会话创建前，`workspace adopt-private <root> <owner/repo> --confirm-private-sync` 可采用已确认私库 main 的相同模板树。已有会话时拒绝采用，不重写历史。
