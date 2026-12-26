# DotChat Studio · V7.1.1
非官方本地工作区扩展。上游 [yunwuee/Dot-super](https://github.com/yunwuee/Dot-super) v1.0.0；不属于 OpenAI、Fork 或上游官方发行。上游没有完整项目许可证；这里仅维护新增的扩展源码、有限的适配锚点和测试，不分发完整上游程序。输入框样式原参考 DeepSeek chat-demo，见上游 DeepSeek-LICENSE；该许可不延伸至全部客户端。

## 当前版本
V7.1.1 将 V7 和 V7.1 统一到唯一维护的扩展资源。原 V6 Git 索引、复习、ZIP 附件、安全代理接续保留；新工作区支持真实本地 Git DAG、提交详细信息、文件树、Diff、浅克隆增量历史、默认关闭的 Windows PowerShell，及实际本地活动。

### 更新（Windows，Node 24，Git）
关闭客户端后，在**现有客户端目录**操作，命令中的扩展目录可按实情替换。
```powershell
node D:\DotChat-Studio\studio.cjs doctor .
node D:\DotChat-Studio\studio.cjs install .
node D:\DotChat-Studio\studio.cjs verify .
```
支持已装 PR #2 的 V6、V7；现有 V7.1 会验证并保持原状。若 V6 尚未装 PR #1/#2，两项旧兼容工具仍保留，见 [旧版升级说明](docs/LEGACY-V6.md)。原版及更老 MMP/V5/V6 的安装器未公开复制（许可未确认），先在本地使用你已获授权的旧安装器。不要把开发仓库放进运行目录。确认后重启原服务。

当前合并层撤销命令：
```powershell
node D:\DotChat-Studio\studio.cjs rollback .
```
仅还原合并层；现有旧版 V7.1 须用当初的安装器撤销。源文件有手动修改时拒绝写入，不删除会话、附件、索引或 Git 仓库。

## 验证
```powershell
npm test
node tests/workspace/v71-host-test.cjs D:\Dot-super
node tests/workspace/v71-zip-regression.cjs D:\Dot-super
```
通过本地临时 Git、真实 HTTP 入口和模拟远端的测试；Windows PowerShell 真机测试待运行。真实 Shell 默认关闭，需要从用户自己的本机 PowerShell 启动设置 DOT_STUDIO_SHELL=1、在 Studio 终端勾选并输入本机显示的随机启用码。不得让代理自动执行，控制台不是 OS 沙箱。

## 开发
先读 PROJECT.md 和 AGENTS.md；查看 DEVELOPMENT.md、ARCHITECTURE.md、KNOWN-ISSUES.md。只提交公开扩展，绝不提交用户数据或凭据。
