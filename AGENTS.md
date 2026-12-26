# 开发接续
1. 读取 PROJECT.md、ARCHITECTURE.md、DEVELOPMENT.md、HANDOFF.md 和 KNOWN-ISSUES.md。以真实源码、测试及最新 Git 提交为准。
2. 此公开库只保存新增扩展源码和有限结构适配；上游完整源码、原始聊天、私有记忆、登录配置、附件、生成索引、真实日志、个人项目资料不可提交。
3. 使用独立工作目录和分支；无需 force push，不删除旧分支或 PR。提交前检查 staged 文件及许可。不得改动现有鉴权方案、自动重试未知状态的远端任务、增加不必要的轮询请求或展示虚构进度。
4. 先跑 npm test。真实客户端仅使用临时源码副本和模拟 Dot，未经用户批准不得访问真实账号。Windows 未执行的测试标记 SKIPPED/NOT_TESTED。
5. 变更后更新 PROJECT.md、HANDOFF.md、CHANGELOG.md 及测试结果。保持单一维护源码。
