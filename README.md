# DotChat Studio

为 [yunwuee/Dot-super](https://github.com/yunwuee/Dot-super) 开发的非官方工作区扩展。用本地 Git 快照管理资料，在聊天旁边查看代码差异、复习笔记和请求耗时。

## 来源与范围

原客户端、会话机制及 Dot 通信由 [yunwuee/Dot-super](https://github.com/yunwuee/Dot-super) 提供。感谢原作者 yunwuee。本项目基于其 v1.0.0 的本地 Studio 改版开发，与 OpenAI 及原项目没有官方关联。

上游 [README](https://github.com/yunwuee/Dot-super#开发与贡献) 标明输入框样式参考并改编自 [DeepSeek chat-demo](https://github.com/deepseek-ai/chat-demo)，相关部分见 [DeepSeek MIT 许可](https://github.com/yunwuee/Dot-super/blob/main/DeepSeek-LICENSE)。此处仅说明来源，不将该许可扩展到整个客户端。本仓库不含原客户端、输入框样式或整合安装器。

## 离线试用

需要 Node.js 24 和 Git。以下测试创建临时 Git 仓库，使用虚构数据，无需 Dot 登录。

```powershell
git clone https://github.com/Solstica/DotChat-Studio.git
cd DotChat-Studio
node test.cjs
```

- `studio-repo.cjs` 可独立运行。例如 `node studio-repo.cjs index Course "D:\CourseNotes"` 读取本地 Git 已提交的文本，之后用 `node studio-repo.cjs refresh Course` 更新。索引保存在脚本旁的 data 目录。
- `workspace.js` 是嵌入客户端工作区的源码片段，依赖宿主提供的界面和本地接口。支持目录筛选、行范围引用、逐行差异和耗时 JSON 导出。
- `sync.cjs` 只适用于已经安装 Studio V6 的客户端。关闭服务，在客户端根目录执行 `node D:\DotChat-Studio\sync.cjs`，路径按实际克隆位置调整。脚本先测试并核对本地文件，再同步 ZIP 附件、工作区和索引器。原版 Dot-super 不能直接运行此同步脚本。

## 在 Studio V6 中使用 ZIP 附件

关闭客户端服务。在扩展仓库更新代码后，**切换到已装 Studio V6 的客户端根目录**运行（把示例路径换成扩展仓库实际位置）：

```powershell
node "D:\DotChat-Studio\sync.cjs" --check
node "D:\DotChat-Studio\sync.cjs"
```

重新启动服务并刷新页面，点回形针选择 ZIP，或将 ZIP 拖到输入框；看到带文件名的 ZIP 标签后按发送。**选择不会上传**；发送时传整个原始 ZIP，保留文件名和字节，不解包、不转成图片，也不提取为聊天文本。请先自行检查包内是否有凭据、私人资料或无关文件。本地会像图片一样将附件和记录保存在客户端运行目录。

- 每个 ZIP 最多 8 MiB；图片和 ZIP 合计每条最多 8 个。整条消息仍受客户端 39 MiB 的编码后大小检查和原服务请求大小限制。
- 支持以普通文件头或空包结束记录开头的 `.zip`；自解压包和分卷包不在此范围。只检查文件头，不检验包内每个条目。文件名最长 120 个字符。
- TXT、PDF、Office 文档等仍走原有的本地预览流程；从 ZIP 打包发送与把一段预览文字加入草稿是两件不同的事。
- 若远端拒绝文件类型、未返回文件 ID 或旧桥接不支持 ZIP，客户端不会把包伪装成图片或自动重试。先检查原生 Dot，尤其是一次发送中选了多个附件时；已成功的上传无法撤销。即使取得文件 ID，远端是否能打开具体压缩包也要以实际回复为准。
- 同步前会核对本地文件，发现改动即停止，不会覆盖。要撤销此次同步，先关闭服务，再在同一客户端目录执行 `node "D:\DotChat-Studio\sync.cjs" --undo`。它不会删除会话或附件。随后重启并刷新即可。

需要复验时，在同步后的 V6 客户端目录执行 `node "D:\DotChat-Studio\zip-test.cjs" .`。测试使用临时目录、虚构 ZIP 和只监听本机的服务，所有发往远端的传输均由内存模拟。

## 公开仓库注意事项

请将扩展仓库与客户端运行目录、课程仓库分开。不要提交账号配置、会话、附件、索引、备份或原始网络日志。索引过滤不能识别所有敏感内容，加入草稿后请核对再发送。报告问题请使用虚构示例。

## 代理接续及名称冲突恢复（V6 扩展）

若原生 Dot 的代理列表中找不到旧代理，创建同名代理却明确返回 `already exists`，原会话无需删除。本扩展将本地会话与远程代理名称分开管理。每个槽位有一个首选名称和当轮独有的备用名称；只有确认首选创建因名称冲突被拒绝、没有提交任务时，才允许在同一轮尝试一次备用名称。超时、派发不明、远端已开始执行或其他错误不触发重派。一次本地消息仍只提交一次，附件不会因名称恢复再次上传。

**安装**：关闭 Studio 服务，在现有已安装 V6 的客户端根目录运行（替换路径）。若已同步之前的 ZIP 修复，直接执行下面两行；若尚未同步 ZIP 修复，先执行本仓库的 `sync.cjs`。

```powershell
node "D:\DotChat-Studio\route-sync.cjs" --check
node "D:\DotChat-Studio\route-sync.cjs"
```

重启服务、刷新页面，仍然选择原会话；此前明确未派发的消息可手动恢复到输入框再发送。已提交或未知的任务应先到原生 Dot 核对，避免重复执行。界面会区分报告复用、新建、名称冲突已恢复、未派发和接续未确认。只有收到符合本轮唯一标记并且报告了预期名称的结果才保存该槽位的名称。所有代理失败时，不将错误文字保存为正常助手回复；部分成功时保留已完成的答案，提示其他槽位未完成，不重发整个任务。现有会话记录、ZIP 附件以及其他设置不变。

- 精简历史模式（需先通过续聊校验）只允许复用，不允许重建：若代理消失，停止而不使用不完整历史。恢复到输入框后，下一次按完整历史发送。
- 直接子代理模式支持本协议；原嵌套代理模式无法提供相同的逐槽位验证，使用此功能时须选择直接子代理模式。
- 路由协议通过 Dot 消息请求和工具报告实现，不是远端代理管理接口。验证逻辑不能修复远端的名称登记状态，不能确认真假无法独立查证的工具报告。真实账户的恢复和名称长度兼容性需实际试用。
- 撤销：停止服务，执行 `node "D:\DotChat-Studio\route-sync.cjs" --undo`，重启。它独立恢复此次修改前的文件；ZIP 修复、会话记录和附件保留。若需撤销 ZIP 修复，先撤销接续修复再执行旧的 `sync.cjs --undo`。重复安装不覆盖首次备份。
- 离线回归：在扩展目录运行 `node route-test.cjs`；在同步后的客户端目录运行 `node "D:\DotChat-Studio\zip-test.cjs" .`。后者执行真实本地服务和桥接，模拟远端回报，检查恢复后的映射、再次复用、明确拒绝、未知、部分成功、一次提交及原 ZIP 流程。不会读取账户或向 Dot 发送真实请求。
