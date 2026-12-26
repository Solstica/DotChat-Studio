# V9 能力核验
| 项目 | 状态 | 证据 |
|---|---|---|
| 主代理 GitHub | VERIFIED | 前轮查验公开仓库 PR 与 main |
| 当前子代理 GitHub | VERIFIED | 读取实际仓库、PR2 SHA、main 分支；连接器报告 pull/push/admin；已创建 V7.1.1 分支、提交、PR3、从远端重新 fetch 并比对树 |
| 指定非默认分支、具体 commit SHA | VERIFIED | PR2 与稳定发布分支、commit 读取；本地仓库真实 git |
| 创建分支、文件提交、独立检查点 | VERIFIED | V7.1.1 公开扩展提交及 PR3，树 SHA 与本地完全一致 |
| 私库访问/可见性 | VERIFIED (connector) | 用户新建 PRIVATE 仓库，主/子代理分别核验访问；仅初始化 14 个空模板文件，独立虚构测试分支不污染 main |
| 私库 branch/SHA、跨代理提交可见性 | VERIFIED (connector) | 子代理创建虚构测试提交，按 branch 与 SHA 分别读回，main 同路径缺失；主代理独立按 SHA 读回一致 |
| 通过客户端真实新代理恢复 | NOT_TESTED | 新模拟代理使用临时 bare remote 与 pinned SHA；实际客户端代理未验 |
| 本地 SQLite/Git/API/路由 | VERIFIED | Node 24.24.0、Git 2.56.1 临时副本，本地 HTTP 和 mock Dot |
| 代理访问用户 Windows 本机文件 | UNAVAILABLE | 本轮无连接的 Windows 环境；只用云工作区 |
| 本地 gh 工具安装 | VERIFIED | 有 gh 可执行文件，但一次只读 repo view 返回需登录，未读账户配置；真实 Node/gh PRIVATE sync REQUIRES_AUTHORIZATION |
| 不同子代理共享文件系统 | NOT_TESTED | 无独立跨代理文件共享实测，不作推断 |
| GitHub 授权 | VERIFIED (public repo) | 此次用户授权公开扩展写入且连接器报告权限；私库连接器核验成功，Node/gh 权限独立 |
| Windows PowerShell 5.1 | NOT_TESTED | 在 Linux 标 SKIP；提供真机脚本 |
| 浏览器 | FAIL (环境) | chromium 启动时目标二进制不存在，未验证真实页面渲染；保留测试脚本 |
