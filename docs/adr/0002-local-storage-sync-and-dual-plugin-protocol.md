# 本地索引与大文件分离存储、可插拔同步抽象及双模插件协议底座

底层采用 `Dexie.js`（IndexedDB 结构化索引存储章节富文本块、重点、FSRS 闪卡与有效背书切片）与大文件沙盒（网页端 OPFS / 安卓与鸿蒙原生 `filesDir` 存储原始文档及提取图片）分离的存储架构；同步层统一抽象为 `SyncTransport` 接口（首版实现 `.rembook.zip` 离线备份包与 WebDAV 同步，预留 `CloudServerSyncAdapter` 增量云同步契约）；插件层定死 `PluginManifest` 双模协议底座（兼容 `sandbox-js` Web Worker 隔离沙盒与 `mcp-http` 外部工具服务，物理隔绝本地 AI API Key）。

## Consequences

- 导入百兆级 PDF/PPTX 与富文本表格、图片不会拖慢日常闪卡到期查询和启动速度，后期接入自建服务器或开放插件市场无需重构内核存储与安全边界。
