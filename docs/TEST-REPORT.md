# V7.1.1 复验
环境：Linux，Node 24.24.0、Git 2.56.1；临时公开上游 v1.0.0 (4837163) 工作树。
- 原安装链 MMP→V5→V6→PR1→PR2→V7→V7.1：PASS
- npm test：原 Git/复习/差异断言 PASS；路由 6 PASS；工作区模块 29 PASS、Windows PowerShell 1 SKIP。
- 合并层升级：PR2、V7 各自 doctor/install/verify/rollback PASS；现有 V7.1 识别 PASS。
- 合并后的真实 HTTP 入口：6 PASS（父用例包含 5 子用例）。
- 模拟远端的真实本地桥接与 ZIP：11 PASS（包含父用例）；确认未用真实账号。
- Linux 真实 Chromium 截图为原 V7.1 交付中已有；本轮未重跑 Chromium。
- Windows 真机、真实 Dot 远端、真实私库同步：NOT_TESTED。
