# DotChat Studio · V9.0 P0 alpha
非官方本地工作区扩展。上游 [yunwuee/Dot-super](https://github.com/yunwuee/Dot-super) v1.0.0；不属于 OpenAI、Fork 或上游官方发行。上游没有完整项目许可证；这里仅维护新增的扩展源码、有限的适配锚点和测试，不分发完整上游程序。输入框样式原参考 DeepSeek chat-demo，见上游 DeepSeek-LICENSE；该许可不延伸至全部客户端。

## 当前版本
V9.0 P0 alpha 在已合并 V7.1.1 基线上增加独立 Git 会话工作区、SQLite 消息/事件、来源记忆、会话分叉、手动私库同步及条件性的短引用派发（默认关闭）。已通过实际本地客户端和模拟远端验收。私人测试仓库已核验 PRIVATE 并发布纯模板；真实客户端通过 gh 同步与真实远端 agent 自行读取尚未验证；未实现项目/全局记忆完整管理界面，不等于全部需求完工。

V7.1.1 将 V7 和 V7.1 统一到唯一维护的扩展资源。原 V6 Git 索引、复习、ZIP 附件、安全代理接续保留；新工作区支持真实本地 Git DAG、提交详细信息、文件树、Diff、浅克隆增量历史、默认关闭的 Windows PowerShell，及实际本地活动。

### 更新（Windows，Node 24，Git）
关闭客户端后，在**现有客户端目录**操作，命令中的扩展目录可按实情替换。
```powershell
node D:\DotChat-Studio\studio.cjs doctor .
node D:\DotChat-Studio\studio.cjs install .
node D:\DotChat-Studio\studio.cjs verify .
```
支持已装 PR #2 的 V6、V7；现有 V7.1 会验证并保持原状。若 V6 尚未装 PR #1/#2，两项旧兼容工具仍保留，见 [旧版升级说明](docs/LEGACY-V6.md)。原版及更老 MMP/V5/V6 的安装器未公开复制（许可未确认），先在本地使用你已获授权的旧安装器。不要把开发仓库放进运行目录。确认后重启原服务。

V9 层撤销命令（保留 V7.1.1、所有本地工作区/SQLite/会话）：
```powershell
node D:\DotChat-Studio\studio.cjs rollback .
```
先还原 V9 层；如需撤销合并层再运行 `node studio.cjs rollback-stable <host>`；现有旧版 V7.1 须用当初的安装器撤销。源文件有手动修改时拒绝写入，不删除会话、附件、索引或 Git 仓库。

## V9 使用（本地优先）
1. 现有聊天右上角工作区 → 对话 → V9 Git 工作空间 → 绑定此对话。明确同意后仅捕获**此后**普通用户/助手消息；旧对话和附件二进制不搬运。默认原安全接续、无额外远端请求。
2. 点击本地检查点，将 SQLite 已保存消息写入该会话独立 Git worktree/分支，仍不推送。刷新状态查看分支、检查点、同步状态及上下文来源。
3. 使用命令行检查该工作区：

```powershell
node D:\DotChat-Studio\studio.cjs workspace list D:\Dot-super\data\studio-v9-workspace
node D:\DotChat-Studio\studio.cjs workspace status D:\Dot-super\data\studio-v9-workspace <session-id>
node D:\DotChat-Studio\studio.cjs workspace checkpoint D:\Dot-super\data\studio-v9-workspace <session-id>
```

4. 只有自行确认想同步这一会话到自己的私库时，才在已授权 GitHub CLI 环境运行：

```powershell
# 若尚未创建自己的私人工作空间，可明确执行 gh repo create OWNER/PRIVATE-REPO --private
# 在任何对话绑定前，可先初始化并采用已核验的同模板私库 main
node D:\DotChat-Studio\studio.cjs workspace init D:\Dot-super\data\studio-v9-workspace
node D:\DotChat-Studio\studio.cjs workspace adopt-private D:\Dot-super\data\studio-v9-workspace OWNER/PRIVATE-REPO --confirm-private-sync
node D:\DotChat-Studio\studio.cjs workspace sync D:\Dot-super\data\studio-v9-workspace <session-id> OWNER/PRIVATE-REPO --confirm-private-sync
```

客户端须通过 `gh repo view` 实时核验 PRIVATE，扫描全部可达 Git 历史、拒绝非快进/不确定状态、确认远端 revision。该验证不读取认证文件或显示密码；不自动调用推送。
5. **先在真实远端代理用虚构资料验证它可读取指定私库、分支和提交，才启用引用模式：**

```powershell
node D:\DotChat-Studio\studio.cjs workspace enable-pointer D:\Dot-super\data\studio-v9-workspace <session-id> --confirm-agent-access
```

只有在当前本地历史与 SQLite 记录一致、无待同步事件且远端 revision 确认时，下一轮使用简短 Git 引用 + 当前任务，并保留原路由标记。若条件不满足，自动降级原本安全上下文，不重新派发已提交任务。UI 也可关闭引用模式。新增本地状态不会自动上传。

独立工作区 CLI 另有 init/create/rename/archive/search/fork/pointer/disable-pointer（参见 DEVELOPMENT.md）。

## 验证
```powershell
npm test
node tests/workspace/v71-host-test.cjs D:\Dot-super
node tests/workspace/v71-zip-regression.cjs D:\Dot-super
```
通过本地临时 Git、真实 HTTP 入口和模拟远端/新代理恢复测试；Windows PowerShell 真机测试待运行。真实 Shell 默认关闭，需要从用户自己的本机 PowerShell 启动设置 DOT_STUDIO_SHELL=1、在 Studio 终端勾选并输入本机显示的随机启用码。不得让代理自动执行，控制台不是 OS 沙箱。

## 开发
先读 PROJECT.md 和 AGENTS.md；查看 DEVELOPMENT.md、ARCHITECTURE.md、KNOWN-ISSUES.md。只提交公开扩展，绝不提交用户数据或凭据。
