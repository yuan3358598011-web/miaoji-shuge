# 妙记书阁 (miaoji-shuge)

> 本地优先的多格式教材阅读、GitHub `SKILL.md` 智能笔记整理与 FSRS 主动记忆应用  
> 跨三端目标：**Web / PWA** · **Android (Capacitor 7)** · **HarmonyOS NEXT (ArkWeb)**

> **给云端 AI / 新终端开发者的第一眼入口**：请先阅读 [AGENTS.md](./AGENTS.md) 与 [CLAUDE.md](./CLAUDE.md)，再查阅 [CONTEXT.md](./CONTEXT.md)、[DESIGN.md](./DESIGN.md) 与 [docs/spec.md](./docs/spec.md)。

---

## 核心特性

- **微信读书 × 苹果地图 × Google 地图 融合界面**
  - 克制纸感书架（书封网格 / 纯标题+掌握度列表视图）、真 3D 圆柱物理滚筒筛选器（`来源与状态` × `学科与标签`）。
  - 底部悬浮液态玻璃 **Split-Pill 3 Tab 导航**（`书架` · `背书` · `我的`）+ 独立动作球（`+` 导入 / `▶` 复习 / `↻` 备份），进入阅读器与闪卡自测自动隐藏。
  - **四套克制主题**：`素白黛青`、`雾银钴蓝`、`暗夜翡翠`、`荔枝绯印`，默认跟随系统深色模式。
- **全本地 8 格式文档解析**：支持 `.docx`、`.pdf`（含扫描件识别与原页画布对照）、`.pptx`、`.epub`、`.md`、`.txt`、`.opml`、`.html`，完整保留二维表格、离线内嵌图片（通背可点击模糊遮挡）与 KaTeX 公式。
- **幕布 & Obsidian 双连接器**：
  - **幕布 (Mubu)**：导入 `.html` / `.opml`（彩色高亮自动转为「重点」）及公开分享链接/Token 拉取。
  - **Obsidian**：支持 `.md` 单文件与整个 Vault 文件夹导入（`==高亮==`、`#tags`、表格、公式）、双向 `.md` 导出、`[[双链]]` 与 `> [!callout]` 渲染，以及 `Local REST API (127.0.0.1:27123)` 同步配置。
- **零 API 规则引擎 + 省钱高命中 AI 流水线**：
  - **离线规则模式 (`ruleHighlighter.ts`)**：不填 API Key 也能自动分章、整理笔记、按 `精简 / 适中 / 详尽` 三档划重点并生成闪卡。
  - **AI 引擎 (`aiPipeline.ts`)**：内置 9 家服务商预设（OpenAI / Anthropic `cache_control: ephemeral` / Gemini 三协议）、**100% 冻结静态系统前缀**提升 KV-Cache 命中率、首章预热 + 并发 2 队列、**`[S01]` 句号 ID 零抄写三层锚定**、本地 `SHA-256` 去重缓存（0 Token 复跑）、零静默重试、调用前 Token/费用预估与**单次/每日硬熔断钱包护栏**。
- **已导入 7 套内置技能包（含 4 套 GitHub 开源改编）**：
  - 归档在 [skills/github/](./skills/github/README.md)：`Renakoni/note-organizer`、`Psykt47/anki-flashcard-skill`、`HYH926/smart-learn`、`obsidianmd/obsidian-skills`。
  - 支持在 **我的 → 技能包工坊** 内直接粘贴 `owner/repo` 或 GitHub URL 一键拉取更多 `SKILL.md`。
- **双轨主动记忆（FSRS + 整书通背）与自定义看板**：
  - **今日待复习**：FSRS v4/v5 间隔重复 + 3D 翻面/左右滑动评分闪卡 + 原文一键回溯。
  - **整书通背**：支持 `原文`、`整理笔记`、`双栏` 三视图滑动切换，以及段落/表格/笔记同步磨砂遮罩背诵。
  - **防挂机计时器 (`AntiIdleStudyTimer`)** + **可拖拽 `背书记录` 看板**（6 张纯 SVG 图表，`@dnd-kit/sortable` 排序/显隐/全半宽/固定最多 2 张到背书首页）。
- **零服务器同步与插件底座**：支持 `.rembook.zip` 离线备份（默认剥离 API Key）、WebDAV（坚果云/Nextcloud，鸿蒙端经 `RemoteCommunicationKit` 处理 `PROPFIND`）、预留 `CloudServerSyncAdapter` 云同步 REST 契约与双模 `PluginHost`（`sandbox-js` Web Worker + `mcp-http` JSON-RPC 2.0）。

---

## 快速开始

```bash
npm install
npm run dev          # 启动本地开发预览 (http://127.0.0.1:5173)
npx vitest run       # 运行核心单元测试
npm run build        # 类型检查 + Vite 打包 + 同步 HarmonyOS rawfile/www
```

若需复现本项目固定预览端口：

```bash
npx vite --host 127.0.0.1 --port 4173 --strictPort
```

---

## 目录结构

```text
├── AGENTS.md                  # 云端 AI / 多终端协作总纲（必读）
├── CLAUDE.md                  # Claude Code 快速入口
├── CONTEXT.md                 # 领域术语表与架构上下文
├── DESIGN.md                  # 视觉与交互规范（微信读书 × 苹果地图 × Google 地图）
├── docs/
│   ├── spec.md                # 完整产品与技术规格说明
│   └── adr/                   # 架构决策记录 (0001–0004)
├── skills/github/             # 归档的 4 份上游 GitHub 学习与笔记 SKILL.md 原文
├── scripts/sync-shells.mjs    # 构建产物同步至 HarmonyOS rawfile/www
├── harmonyos/                 # HarmonyOS NEXT ArkTS / ArkWeb 工程壳
├── capacitor.config.ts        # Android Capacitor 7 配置
└── src/
    ├── App.tsx                # 顶层状态编排、主题同步与三栏主路由
    ├── index.css              # 四套主题 Token、液态玻璃样式与全局弹簧动效系统
    ├── core/                  # 与 UI 解耦的纯 TypeScript 核心层
    │   ├── domain/types.ts    # 全量领域模型与默认配置
    │   ├── platform/          # NativeBridge（Web / Capacitor / HarmonyOS ArkWeb）
    │   ├── storage/db.ts      # Dexie (IndexedDB) + 分离式二进制文件沙箱
    │   ├── parsers/           # 8 格式离线文档解析器
    │   ├── highlighters/      # 离线规则整理与划重点引擎
    │   ├── skills/            # SKILL.md Frontmatter 解析、GitHub URL 归一化与 7 套内置技能
    │   ├── ai/                # 9 家服务商三协议适配 + 高命中率批处理流水线
    │   ├── connectors/        # 幕布 & Obsidian 导入导出连接器
    │   ├── memory/fsrs.ts     # FSRS 间隔重复调度算法
    │   ├── analytics/         # 防挂机计时器、留存曲线与离线学情诊断
    │   ├── sync/              # .rembook.zip、WebDAV 与云同步预留适配器
    │   ├── plugins/           # sandbox-js / mcp-http 插件宿主底座
    │   ├── seed.ts            # 首次启动示例书架与内置技能幂等补种
    │   └── __tests__/         # Vitest 核心模块测试
    └── components/
        ├── ui/                # LiquidGlassNav、Portal BottomSheet、Sliding SegmentedControl
        ├── bookshelf/         # BookshelfPage、BookCover、真 3D WheelPickerSheet、ImportSheet
        ├── reader/            # ReaderView（双栏/通背/Booktabs/Obsidian 渲染）、PdfPageSheet
        ├── study/             # StudyPage、StudyRecordSheet、StudyCharts、FlashcardSession
        └── settings/          # SettingsPage、SettingsRows、AiProviderSheet、SkillWorkshopSheet 等
```

---

## 关联文档

- [AGENTS.md](./AGENTS.md) — **这是什么 / 它能干什么 / 它该干什么**
- [DESIGN.md](./DESIGN.md) — 色彩、字体、圆角、液态玻璃与**去 AI 味**硬约束
- [CONTEXT.md](./CONTEXT.md) — 领域名词定义与数据模型边界
- [docs/spec.md](./docs/spec.md) — 功能规格书与验收标准
- [skills/github/README.md](./skills/github/README.md) — 上游 GitHub 技能包来源与署名说明
