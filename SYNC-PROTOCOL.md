# 同步协议
本地 SQLite 首先保存未来消息，event_id 幂等；checkpoint 生成分块 JSON 和 SHA256 index，写入专属 worktree。成功 Git 提交后事务标记 snapshotted。若崩溃后 Git 已提交而 SQLite 还未确认，可重复 checkpoint 收敛；未提交的工作树变化停止保护，不能强行覆盖。
手动 sync：1 显式确认；2 gh 核验 owner/repo + PRIVATE；3 可达历史逐提交查验允许路径/常见凭据格式（启发式）及普通 blobs；4 remote HEAD 核对；5 Git 非快进禁止，推送前再次核验 PRIVATE；6 ls-remote 精确 readback SHA，随后再核验 PRIVATE；7 记录 remote_revision。失败标 uncertain；人工检查远端，重复手动同步时先比较 HEAD，不盲重推。当前不自动拉取、多端冲突或恢复未知远端内容。
同步后若未新增待同步记录且用户确认代理确实有访问权限，可开启 pointer；每轮还会核对本地会话记录与 SQLite 是否一致，条件不满足走原上下文策略。原 routeKey/markers/附件流程保留，不改变认证或重派规则。跨设备/后台同步后续开发。

新工作区可在无任何会话时显式 adopt-private：仅接受已核验 PRIVATE、远端 main HEAD 稳定且树与本地纯模板完全相同的仓库；获取远端模板并令本地 main 共享 Git 祖先，原本地模板 ref 保留。不重写已有会话。已经绑定对话的本地工作区可保持独立根后显式推送其会话分支；不自动把它合并到远端 main。
