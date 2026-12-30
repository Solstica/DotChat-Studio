# V10 开发
Node 24/Git，`npm test`。使用独立宿主副本，只从授权的旧安装器和公开上游重建，不公开分发原版。设置 V10_TEST_HOST 为兼容已装源文件目录测试迁移。运行 `node tests/workspace/v71-host-test.cjs <host>`、`node tests/workspace/v71-zip-regression.cjs <host>`、`npm run bench:v10`。上述测试复制必要宿主源码，创建虚构数据、模拟远端、不加载实际账号。Windows 脚本见 README。
保持单一扩展维护源码；不要通过改写校验值跳过未知版本；真实环境不启用自动重复请求。V9 CLI 维护命令仍可用（workspace init/list/status/create/checkpoint/search/fork/sync/pointer...），见 studio.cjs。优先使用 V10 UI 正常操作。
