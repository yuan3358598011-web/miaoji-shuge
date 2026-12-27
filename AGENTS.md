# AGENTS.md — 云端 AI 与多终端协作指南

> 你好，云端/新终端 AI。请按本文件快速建立完整认知：**这是什么 → 它能干什么 → 它该干什么**。  
> 在修改任何代码之前，务必先阅读本文件与 [DESIGN.md](./DESIGN.md)。

---

## 1. 这是什么（Project Identity）

- **项目名**：**妙记书阁** (`miaoji-shuge`)
- **定位**：一款**本地优先（Local-First）**的学习与主动记忆应用。用户上传 Word / PDF / PPT / EPUB / Markdown / 幕布 / Obsidian 等任意学习材料，App 在本地完成章节拆解、排版保留、规则或 AI 划重点、生成整理笔记与闪卡，并通过 FSRS 间隔重复与整书磨砂遮挡通背帮助长期记忆。
- **产品参照**：功能与学习闭环参考**荔枝妙记**；界面审美严格参考 **微信读书（WeRead）× 苹果地图（Apple Maps）× Google 地图（Google Maps）**。
- **技术栈**：`React 19` + `TypeScript` + `Vite 6` + `Tailwind CSS v4` + `Dexie (IndexedDB)` + `Phosphor Icons` + `KaTeX` + `pdfjs-dist` + `mammoth` + `jszip` + `@dnd-kit/sortable` + `Vitest`。
- **目标平台**：
  1. **Web / PWA**：直接由 Vite 构建输出至 `dist/`
  2. **Android**：`Capacitor v7`（[capacitor.config.ts](./capacitor.config.ts)，已开启 `CapacitorHttp`）
  3. **HarmonyOS NEXT**：ArkTS `ArkWeb` 壳（`harmonyos/`，通过 `scripts/sync-shells.mjs` 自动将 `dist/` 同步至 `harmonyos/entry/src/main/resources/rawfile/www/`）

---

## 2. 它能干什么（Implemented Capabilities & Module Map）

以下是**已经实现并通过构建/测试验证**的全部模块（请勿重复造轮子，修改前先读对应文件）：

| 能力域 | 核心文件 | 职责与公开接口 |
| --- | --- | --- |
| 领域类型与默认配置 | `src/core/domain/types.ts` | `Book`、`Chapter`、`RichBlock`、`Highlight`、`Flashcard`、`SkillPackage`（含 `sourceRepo`/`sourceUrl`）、`AiProviderConfig`、`AppSettings`、`BentoWidgetConfig` |
| 跨端原生桥接 | `src/core/platform/nativeBridge.ts` | 统一封装 Web / Capacitor / HarmonyOS `ArkWeb`（`httpRequest`、`saveFile`、`readFile`、`deleteFile`、`getPlatform`） |
| 本地存储与沙箱 | `src/core/storage/db.ts` | `MemoryBookDatabase` (Dexie v1)、`saveBinaryBlob`/`readBinaryBlob`（二进制文件与元数据分离）、`deleteBookCascade`、`refreshBookCounts` |
| 8 格式离线解析 | `src/core/parsers/documentParser.ts` | 解析 `docx`/`pdf`/`pptx`/`epub`/`md`/`txt`/`opml`/`html`，识别扫描 PDF，提取表格、图片 blob 与公式 |
| 离线规则整理引擎 | `src/core/highlighters/ruleHighlighter.ts` | 无需 API Key，按 `low`/`medium`/`high` 密度自动生成整理笔记、考纲型重点与基础闪卡 |
| SKILL.md 技能引擎 | `src/core/skills/skillEngine.ts` | YAML Frontmatter 解析（含 `source`/`repo`）、`normalizeGitHubSkillUrl`、7 套内置技能（含 4 套来自 `skills/github/` 的开源改编） |
| AI 引擎与钱包护栏 | `src/core/ai/providers.ts`、`src/core/ai/aiPipeline.ts` | 9 家服务商三协议（`openai`/`anthropic`/`gemini`）、冻结静态系统前缀 KV-Cache、首章预热 + 并发 2 队列、`[S01]` 句号 ID 三层锚定、`SHA-256` 去重缓存、Token/费用预估与硬熔断 |
| 幕布 & Obsidian 连接器 | `src/core/connectors/mubuConnector.ts`、`obsidianConnector.ts` | 幕布 `.html`/`.opml` 与分享链接导入；Obsidian `.md`/Vault 导入（`==高亮==`）、双向 Markdown 导出与 `Local REST API` |
| FSRS 间隔重复 | `src/core/memory/fsrs.ts` | FSRS v4/v5 卡片评分调度、到期队列筛选、4 档复习间隔预览 |
| 计时与学情分析 | `src/core/analytics/studyTelemetry.ts` | `AntiIdleStudyTimer`（90 秒无操作暂停 + `visibilitychange`）、热力图/留存曲线/熟练度分布/离线学情诊断 |
| 同步备份与云契约 | `src/core/sync/syncTransport.ts` | `.rembook.zip` 导入导出（默认剥离 API Key）、`WebDavTransport`、预留 `CloudServerSyncAdapter` REST 契约 |
| 插件扩展底座 | `src/core/plugins/pluginHost.ts` | 双模预留接口：`sandbox-js`（隔离 Web Worker，不可读取 API Key）+ `mcp-http`（JSON-RPC 2.0） |
| 首次数据补种 | `src/core/seed.ts` | 幂等补齐缺失的内置 `SKILL.md`（升级安全），仅在书架为空时植入可删除示例书与 14 天学习数据 |
| 通用 UI 与动效组件 | `src/components/ui/` | `LiquidGlassNav.tsx`（3-Tab Split-Pill + 变形动作球）、`BottomSheet.tsx`（Portal 渲染 + 进退场动画 + 双档高度）、`SegmentedControl.tsx`（物理滑动胶囊） |
| 书架与 3D 滚筒 | `src/components/bookshelf/` | `BookshelfPage.tsx`（列表无小封面，仅保留标题+掌握度）、`WheelPickerSheet.tsx`（真 3D 圆柱物理惯性双列滚筒）、`ImportSheet.tsx` |
| 阅读器与通背 | `src/components/reader/` | `ReaderView.tsx`（原文/整理笔记/双栏滑动切换、同步遮罩、Booktabs 表格、Obsidian `[[双链]]` 与 `[!callout]` 渲染）、`PdfPageSheet.tsx` |
| 背书看板与闪卡 | `src/components/study/` | `StudyPage.tsx`（开放画布总时长）、`StudyRecordSheet.tsx`（拖拽排序 6 图看板）、`StudyCharts.tsx`（纯 SVG 动效图表）、`FlashcardSession.tsx` |
| 我的与设置抽屉 | `src/components/settings/` | `SettingsPage.tsx`、`SettingsRows.tsx`、`AiProviderSheet.tsx`、`SkillWorkshopSheet.tsx`（含 GitHub 一键拉取 `SKILL.md`）、`ConnectorSheets.tsx`、`SyncAndPluginSheets.tsx` |
| 鸿蒙原生壳 | `harmonyos/` | `EntryAbility.ets`、`Index.ets`（`ArkWeb`、`asyncMethodList` 异步桥接、`@kit.RemoteCommunicationKit` 处理 WebDAV `PROPFIND`） |

**上游 GitHub 技能归档**：`skills/github/` 下保存了 4 份原始 `SKILL.md`（见 [skills/github/README.md](./skills/github/README.md)）。

**开发期设计 & 图表技能**：`.agents/skills/`（及 `.claude/skills/` 相对软链接）完整安装了 `taste-skill`、`taste-copywriting`、`impeccable`、`diagram-design`、`hallmark`（未做精简裁切，见 [skills/README.md](./skills/README.md)）。

---

## 3. 它该干什么（Rules, Verification & Next Steps）

### 3.0 协作工作流：先问后做（`grill-with-docs`）

接到新功能、交互改版、架构调整或边界不明确的需求时，**严禁直接动手写代码**：

1. **优先调用 Skill**：若当前环境已安装 `mattpocock/skills`（含 `grill-with-docs`），请先调用该 skill 与用户对齐。
2. **无 Skill 时按同款流程执行**：
   - 先读相关现有代码与文档（`CONTEXT.md`、`DESIGN.md`、`docs/spec.md`、`docs/adr/`），梳理尚未敲定的决策点与权衡（技术方案、数据结构、UI 细节）。
   - 用简短的多选题**一轮一轮**向用户提问，每题标注 `(推荐)` 选项并一句话说明理由，避免一次性抛出冗长问题列表。
   - 达成一致后，如有新决策先同步更新 `CONTEXT.md`、`DESIGN.md` 或新增 `docs/adr/00xx-*.md`，确认方案后再开始编码。
3. **例外**：用户指令已完全明确的小改动（如修错别字、单行 bug、按确认后的清单执行）可直接推进。
4. **收尾传承**：每完成一个阶段性能力，同步更新本文件的模块表与 `docs/spec.md` 并提醒提交推送，确保下一个新对话能无缝接续。

### 3.1 每次改动必须遵守的硬约束

1. **严禁“AI 味” UI（详见 [DESIGN.md](./DESIGN.md)）**
   - 保持 `>= 92%` 安静中性留白，强调色 `--accent` 使用面积 `< 4%`。
   - **禁止**：全宽彩色提示横幅（alert banner）、`rounded-3xl` 臃肿玩具卡片、滥用 `Sparkle` 星星图标、`< 13px` 微小字号、等宽字体徽章、多余居中弹窗（二级面板一律用 `BottomSheet`）、外部 CDN 字体/脚本、多重嵌套边框盒子。
   - **必须**：阅读模式荧光笔无 `mx-0.5` 断字缝隙；表格用 booktabs 横线；`BottomSheet` 必须通过 `createPortal(..., document.body)` 渲染（防止父容器动画 `transform` 裁切 `position: fixed`）。
2. **全量动效 + 字号调整绝对无动画（用户硬指令）**
   - 页面切换、抽屉进退场、打开/关闭书本、分段控件、开关拨动、闪卡发牌/翻面/滑出、图表生长、按钮按压均应保持顺滑弹簧动效。
   - **唯一例外**：阅读器内调整字号（`settings.readerFontSize`）**必须 0ms 瞬时生效**，严禁给 `font-size` 加任何 `transition` 或 `animation`（见 `src/index.css` 中的 `.reader-prose` 保护规则）。
3. **AI 省钱与高命中率铁律**
   - `buildFrozenSystemPrefix(skill)` **严禁**混入时间戳、书名、章节号等动态内容，确保服务端 KV-Cache 命中率。
   - **严禁**静默重试 API；所有批处理必须经过本地 `SHA-256` 去重缓存与预算熔断检查。
   - 导出的 `.rembook.zip` 默认必须剥离 `apiKey`、`mubuToken`、`webdavPassword`、`obsidianRestKey`、`cloudServerToken`。
4. **工程规范**
   - 核心逻辑改动（`src/core/**`）遵循先测后改 / 同步更新 `src/core/__tests__/*.test.ts`。
   - 绝不要把真实 API Key、`.env`、`node_modules/`、`dist/`、`*.tsbuildinfo` 提交到 Git。

### 3.2 验证命令（交付前必跑）

```bash
npx vitest run      # 运行全量单元测试（要求 0 失败）
npm run build       # tsc -b && vite build && node scripts/sync-shells.mjs（要求 exit 0）
```

> 说明：`vite.config.ts` 已配置 `server.watch.ignored` 忽略 `harmonyos/`、`dist/` 和 `*.tsbuildinfo`，防止构建时触发 dev server 页面重刷风暴。

### 3.3 后续可推进的演进方向（Roadmap Seams）

- **官方云同步后端**：按 `src/core/sync/syncTransport.ts` 中的 `CloudServerSyncAdapter` 契约实现服务端（鉴权 + 增量拉取/推送）。
- **扫描版 PDF OCR 插件**：基于 `src/core/plugins/pluginHost.ts` 的 `sandbox-js` 或 `mcp-http` 钩子接入端侧/云端 OCR。
- **Android 打包**：基于现有 `capacitor.config.ts` 执行 `npx cap add android && npx cap sync android`（或维护已有 `android/` 工程）输出 APK/AAB。
- **HarmonyOS NEXT 真机签名**：在 DevEco Studio 26.0 中打开 `harmonyos/` 完成签名与 HAP 构建。
- **UI 持续精修**：根据真实手机端与桌面端截图反馈，继续打磨暗黑模式层次感、手势阻尼与列表性能。
