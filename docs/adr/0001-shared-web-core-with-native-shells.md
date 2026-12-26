# 采用离线 Web 内核搭配 Capacitor 安卓与鸿蒙 ArkWeb 原生宿主壳

为同时覆盖网页端、安卓与鸿蒙（HarmonyOS NEXT）并满足应用市场上架、纯本地多格式文档解析及高阶液态玻璃光学渲染需求，我们决定采用统一的离线 Web 内核（React + TypeScript + Vite，静态资源 100% 内置打包、离线存储于本地）搭配 Capacitor 安卓原生工程与 DevEco Studio 鸿蒙 ArkTS（`ArkWeb` + 原生 Bridge）工程，而非 Uni-app。

## Consequences

- 安装包内含完整离线前端资源与原生文件/网络桥接能力（与 Obsidian Mobile 同类架构），可签名打包 `.apk`/`.aab` 与 `.hap`/`.app` 上架安卓及华为鸿蒙应用市场，但首版不直接编译为微信小程序。
- 可无损使用现代 CSS/SVG 折射滤镜、弹簧物理动画库、`@dnd-kit` 拖拽看板及成熟的纯前端文档解析库（PDF/DOCX/PPTX/EPUB/OPML）。
