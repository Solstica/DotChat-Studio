# 架构
原客户端继续负责会话、原有 Dot 通信与身份。公开扩展：
- 根目录 V6/PR1/PR2 兼容脚本和原 Git 索引器。
- src/workspace: 单一版本的工作区前端、Git 子进程和真实 Shell 代码。
- src/host: 目标哈希固定的宿主适配、版本检查与原子文件替换；不保存整份上游。
- tests/workspace: 离线单元、真实 Git、HTTP 和模拟桥接测试。
V9 的私人 workspace 计划与公开开发分离，默认仅本地；逻辑代理与实例解耦。
