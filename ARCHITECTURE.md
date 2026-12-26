# 架构
- 原客户端负责已有对话、Dot 通信及真实路由关联。新增 workspace 本地保存，与原会话并行，不替换原记录。
- src/workspace：唯一维护的 V7.1 Git/Shell/进度等资产；src/host 负责 V7.1 稳定层安装/校验。
- src/v9：Git & SQLite 工作区、任务日志、host adapter、UI、单独可逆安装层与 CLI。
- 本地工作区默认 data/studio-v9-workspace：repo.git（bare）、trees/<session>（独立 worktree）、workspace.sqlite（消息/事件、FTS、绑定/记忆/任务资源），不存在时不初始化。main 为无用户数据的模板；chat/<稳定随机 ID> 独立分支。分叉复制所选历史快照至新分支，不含其他会话。
- 会话目录包含 SESSION.json，CURRENT/CONTEXT/TASKS.md，tasks.json，memory，resources，progress，conversations 分块及校验索引。remote revision 同步前必须核验可见性，实际上传要用户明确命令。
- 逻辑 agent ID 与 Dot 实例名分离。原 route-state.cjs 保证当轮标记、错误未知不重派；V9 task 记录只是本地诊断。workspace 引用可选，短引用包含 repo、branch、revision、session、task id；当前输入和附件要求依原协议。绝不把引用称为实际读取。
