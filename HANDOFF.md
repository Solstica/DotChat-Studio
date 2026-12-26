# 继续开发 V9
先读取 PROJECT.md、AGENTS.md、ARCHITECTURE.md、DEVELOPMENT.md、MEMORY-SPEC.md、SYNC-PROTOCOL.md、CAPABILITY-REPORT.md、TEST-REPORT.md 与 KNOWN-ISSUES.md。稳定基线为已合并 PR3；当前分支 V9 P0 alpha。
代码入口 studio.cjs；核心 src/v9/workspace.cjs / git.cjs / host.cjs / install.cjs / patch.cjs / ui.js。既有 V7.1 资产留 src/workspace，旧接续路由根目录 route-state.cjs。若需要重新复验宿主，使用授权的本地上游 v1.0.0 + 旧补丁或现有 PR2/V7/V7.1，绝勿提交完整上游/账号数据。
下一轮优先：真实本地 gh 私库同步与通过客户端新 Dot 子代理能力核验；完善本地增量捕获/事务并补多设备 pull 队列和冲突提示；用户确认记忆候选 UI；Windows 真机及 Chromium。勿依赖用户再次提交长历史。若不能确认权限或数据范围，继续独立本地测试或请求确认，不提交私人资料。
