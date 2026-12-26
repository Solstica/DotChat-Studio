# 本地开发
要求 Node 24、Git。clone 后 npm test（无第三方包）。先在临时、已装 PR2 的用户有权使用的上游副本 node studio.cjs doctor <host>，install、verify、运行真实本地 HTTP 和桥接模拟测试。必要时 rollback。切勿执行真实 Dot 账号测试或包含登录配置的克隆。
修改扩展源后重新生成目标校验值并复验安装；保持被测源码与安装器一致。不要通过修改哈希跳过不兼容宿主。提交仅扩展变更，review 后合并。
