# 记忆结构
L0 workspace main 的 MEMORY.md/profile（模板，未自动推断）；L1 project 的 PROJECT.md（当前最小占位，未实现双向项目管理）；L2 session CONTEXT.md 和 memory；L3 CURRENT/TASKS/任务状态；L4 SQLite 原始可见消息和 Git conversations chunks。每会话独立。
每条记忆 id、kind、body、source_type、source_turn、source_commit、status、supersedes、created。用户/验证事实方可确认为长期记忆；模型推断/假设仅候选。用户确认纠正将旧记忆标 inactive，历史仍留。默认记忆查询只含 confirmed；历史可查。
目前该记忆 API 在源码模块中可用，完整 UI 审核、跨项目记忆候选策略仍待实现；未自动把助手总结当成用户事实。附件不自动同步二进制。
