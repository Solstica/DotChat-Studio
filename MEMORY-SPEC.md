# V10 分层记忆
L0 个人 profile 候选，默认不自动跨会话使用；L1 用户明确共享且来源支持的项目事实；L2 有效会话记忆和历史；L3 本地任务日志与单独标识的代理报告；L4 SQLite 原文、Git 按会话分块及索引。L0 全局管理及多设备同步尚未实现。
同轮机器 footer 包含 schema_version/turn_id、memory_delta、task_delta、decisions、open_questions、artifacts；大小、字段、来源消息、证据、身份和重复校验。不得把模型推断、临时假设、无依据条目自动升级为正式事实。active→superseded 保留来源和旧值；候选与原始历史仍可回查。
项目级事实先人工确认，再明确点击共享；只接受当前用户原文可验证的事实且保留 source_session/message_id/seq/evidence。同项目且相同披露域才可检索；默认/未分类会话不共享；授权域变化不复用旧授权；冲突组不被自动继承。停用来源即停止共享。跨项目/跨会话原始消息始终隔离。项目共享 ledger 是本机专用，不混入其它会话的远端 Git 历史。
