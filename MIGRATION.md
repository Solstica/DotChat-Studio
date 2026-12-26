# 迁移
支持已安装 PR #2、V7、V7.1：studio.cjs doctor/ install / verify。若尚未升级 PR#1/#2，先按 docs/LEGACY-V6.md 同步必要兼容修复。旧 MMP/V5/V6 手工取得本人已有本地安装器；完整上游不公开复制。
现有 V7.1.1 只需新 V9 层；rollback 仅还原 V9 代码和新增资产，保留所有新增 SQLite/Git 工作区、原会话/附件及原版本备份。rollback-stable 可再撤销合并层。源文件漂移、未知底版或链接路径均停止。
不默认导入旧会话。绑定时记录 start_after，未来消息追加到 SQLite，旧消息仍由原客户端管理；不把历史或附件批量上传。
