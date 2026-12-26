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
- `sync.cjs` 只适用于已经安装 Studio V6 的客户端。关闭服务，在客户端根目录执行 `node D:\DotChat-Studio\sync.cjs`，路径按实际克隆位置调整。脚本先测试并核对本地文件，再同步工作区和索引器。原版 Dot-super 不能直接运行此同步脚本。

## 公开仓库注意事项

请将扩展仓库与客户端运行目录、课程仓库分开。不要提交账号配置、会话、附件、索引、备份或原始网络日志。索引过滤不能识别所有敏感内容，加入草稿后请核对再发送。报告问题请使用虚构示例。
