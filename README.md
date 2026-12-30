# DotChat Studio · V10 Autonomous Memory & Workspace
**10.0.0-alpha.2（离线验收版）**。在 V9 P0 工作区及 V7.1.1 稳定扩展上升级。已复建独立宿主，通过本地端到端和模拟 Dot 回归；未在用户真实 Windows、真实 GitHub 私库或真实 Dot 账号上完成端到端验收，不标为正式稳定版。

非官方本地扩展，原客户端来自 [yunwuee/Dot-super](https://github.com/yunwuee/Dot-super) v1.0.0。输入框原参考 DeepSeek chat-demo（上游 DeepSeek-LICENSE）。未发现覆盖整个上游的明确许可证，本仓库及 ZIP 仅分发新增扩展源码和适配锚点，不提供完整原版、旧私有安装器或账户资料。

## 更新：Windows + Node 24 + Git

保留现有客户端。**先关闭正在运行的宿主和桥接**，在 Fork/Git Bash 中进入公开扩展目录：
```bash
git fetch origin
git switch feature/v10-autonomous-memory
git pull --ff-only
node studio.cjs doctor "/c/Users/admin/Dot-super"
node studio.cjs update "/c/Users/admin/Dot-super"
node studio.cjs verify "/c/Users/admin/Dot-super"
```

若本地尚不存在分支，用 `git switch --track origin/feature/v10-autonomous-memory`。如果扩展尚未克隆：
`git clone -b feature/v10-autonomous-memory https://github.com/Solstica/DotChat-Studio.git`。
目录按机器实际情况替换，不要把开发仓库放入运行目录。支持已装 PR2、V7、V7.1、V9 和 V10 alpha.1 的已知完整宿主。未知版本/源文件漂移停止；原版须使用本人已有旧安装器，参见 [旧版安装](docs/LEGACY-V6.md)。

`doctor` 返回 `ready` 或 `v10-upgrade-required` 意味着可以按说明升级；`verify` 完成后应是 `v10-installed`。升级前已有工作区数据库会本机一致性备份；回滚只还原应用文件，不覆盖或删除当前聊天、SQLite、附件、索引和 Git 分支。
```bash
node studio.cjs rollback "/c/Users/admin/Dot-super"
```
这是恢复 V9 层；需要继续还原时明确执行 `rollback-v9`、`rollback-stable`。停止所有服务后操作。

## 如果更新报 V9 source drift: server.mjs
可能是曾运行过 `dot-bridge-check-v2.cjs --install` 的临时诊断插桩，也可能是其它本地修改。已有修复只识别该诊断的两种精确指纹（LF/Windows CRLF），不放宽任何原安装器源文件哈希。
关闭客户端和 bridge 后，在开发仓库执行：
```bash
git pull --ff-only
node studio.cjs doctor /c/Users/admin/Dot-super
node studio.cjs update /c/Users/admin/Dot-super
node studio.cjs verify /c/Users/admin/Dot-super
```
如 doctor 返回 `known-trace-v2-detach-required`，且 underlying 为 ready 或 v10-installed，update 会先在独立源码副本验证原有完整基线，再只解除已知诊断并正常更新。两份源文件、诊断备份保存在宿主 `data/studio-v6-backup/bridge-check-v2-detached-*`，日志、聊天、SQLite 和私库不动。更新后如还需要诊断，可用此前本机脚本重新 --install；不要尝试把旧源码直接覆盖到 V10。
如果仍报 drift，不要删备份、不要强制恢复，运行 `node studio.cjs trace-status /c/Users/admin/Dot-super`，仅返回脱敏布尔值及长度，不会输出原始源码、凭据或日志。若早已执行旧脚本 --undo，直接按普通更新无需再解除。

## 日常使用
1. 用原来的方式启动客户端。右侧工作区 → 对话 → V10 设置；第一次选择**仅本地**或自己的已授权 PRIVATE 仓库。默认本地。只有授权后台同步后，新收录会话才同步；旧会话须单独同意。真实私库同步须本机 Git/gh 登陆有权访问。
2. 自动识别模式下登记你常用的项目（每行 `项目ID: 别名1, 别名2`，如 `materials: BaTiO3, 铁电储能`）。空对话立即建立独立分支；第一条人类消息唯一命中别名时固定项目。没命中/多项目冲突时独立隔离，也可发送前选登记好的项目。不会拿助手文本或附件重新绑定。
3. 正常聊天即可。可见问答存 SQLite；后台合并检查点、根据设定同步。右侧看实际队列与 Git 提交。开新临时会话可在发送前选“设为临时对话”，不进入长期记忆。
4. 记忆显示当前值、旧值、待确认候选及来源；例如 2.7 → 3.6 μm，只有明确且来源匹配的纠正能自动替代。临时假设不自动入正式记忆。项目范围候选须先确认再点“共享到本项目”，且原文支持；只分享该事实、来源标识和引文，不分享其他聊天。不同项目/不同私库授权范围隔离，冲突不自动选赢家。
5. 代理恢复：仅当真实验证其私库读取能力且最新证明有效，才使用精确 Git 提交和完整小增量；否则本地有界检索，界面不把发送引用说成已读取。不另起摘要代理、不重派未知任务。跨会话共享事实由本机 SQLite 提供，尚无多设备共享目录/自动拉取。

## 验收与边界
`npm test` 是独立测试；有已安装宿主时 `V10_TEST_HOST` 环境变量开启迁移回滚测试。Windows 可运行：
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verify-windows.ps1 -HostRoot 'C:\Users\admin\Dot-super'
```
脚本默认不安装，-Install 必须先关闭宿主；真实账号验收见 [CURRENT](CURRENT.md)，只使用虚构数据。详见 [TEST-REPORT](TEST-REPORT.md)、[PERFORMANCE-REPORT](PERFORMANCE-REPORT.md)、[KNOWN-ISSUES](KNOWN-ISSUES.md)、[HANDOFF](HANDOFF.md)。

### 当前聊天 Git 视图与短引用补丁
Git 面板默认打开当前会话实际分支（当前会话未绑定/临时则明确显示不可用），仍可显式选择原登记工程仓库。工作区 Git 视图只读，由后台队列自动提交与同步。经核验的 Git 固定提交可用短引用交接；只有该提交中的生成版 AGENTS.md 精确包含稳定协议时才省略行内长协议。旧指导文件、未授权、同步异常等安全保留原有必要上下文。同一远端引用不等于代理实际已读。
