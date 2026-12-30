# 开发接续
阅读 PROJECT、CURRENT、TEST-REPORT、KNOWN-ISSUES、MEMORY-SPEC、CONTEXT-PROTOCOL、SYNC-PROTOCOL。V10 PR #5 依赖 V9 PR #4，未合并 main。不能将模拟远端当真实账号测验。
本轮从 616cca8 继续，补项目注册/识别、授权共享、V9 采用、旧 V10 更新与完整入口测试。独立临时宿主通过精确旧安装链复建；无私人聊天/仓库内容。以后直接在现有分支推进，先真实 Windows 及虚构新私库→真实新 Dot 恢复一次（CURRENT 的步骤），不要重做旧项目、重派未知任务或绕过平台。

补丁：用户安装时遇到 V9 source drift: server.mjs；真实复现了已知 trace-v2 插桩，加入窄兼容解除逻辑与复测。先确认 `doctor` 状态，未知漂移用 `trace-status`，不得关闭哈希验证或删除个人数据。
