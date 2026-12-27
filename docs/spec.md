# 「妙记书阁」产品与技术规格书 (Spec)

**Status:** ready-for-agent

## Problem Statement

大学生、备考人与终身学习者手中散落着大量 Word、PDF、PPT、EPUB、幕布大纲与 Obsidian 笔记。传统笔记软件和阅读器难以同时完成“统一书架归档 + 自动结构化整理笔记 + 零幻觉精确挖空背诵 + 科学记忆排期 + 可控成本接入自有 AI 技能包”，且直接调用大模型 API 往往面临前缀缓存未命中、原文回填错位以及重复计费导致费用失控的风险。

## Solution

打造一款本地优先、跨三端（网页 + 安卓 Capacitor + 鸿蒙 ArkWeb）的阅读整理与主动记忆应用「妙记书阁」。以微信读书式素白书架管理 **书 (Book)**，以苹果地图式液态玻璃底栏与多级抽屉串联 `书架`、`背书`、`我的` 三大空间；离线解析 8 种常见文档并无损接入 **幕布** 与 **Obsidian**；无 API 时通过本地启发式规则整理笔记并划重点，配置自有 **AI 接口** 与 **技能包 (`SKILL.md`)** 后通过冻结静态前缀 KV-Cache、`[S01]` 句子编号锚定与钱包熔断锁实现高命中率低成本智能整理与制卡；在 `背书` 页融合 FSRS **今日待复习**、**整书通背**、防挂机计时与可拖拽定制的 **背书记录** Bento 看板。

## User Stories

1. As a learner, I want to browse my uploaded materials as minimalist paper books on a spacious WeRead-style bookshelf with search pills and filter chips, so that studying feels calm and inviting rather than like a messy file explorer.
2. As a learner, I want to toggle between grid covers and a compact progress list, so that I can quickly scan large libraries.
3. As a learner, I want to upload `.docx`, text `.pdf`, `.pptx`, `.epub`, `.md`, `.txt`, `.opml`, and `.html` files completely offline, so that I can turn any lecture slide, textbook, or note into a **书 (Book)** without a backend server.
4. As a learner, I want single uploads to create a book automatically and also be able to append extra **原始材料** into an existing book as new chapters, so that one subject stays in one place.
5. As a learner, I want 2D tables, embedded images, and LaTeX math formulas preserved as rich blocks inside the reader, and a one-tap PDF original-page preview sheet for PDFs, so that exam tables and diagrams are never lost.
6. As a learner, I want scanned image-only PDFs detected gracefully (showing a hint offline, or offering Vision AI extraction when a multimodal **AI 接口** is set), so that I know why text is missing.
7. As a learner, I want to import Mubu (幕布) `.html`/`.opml` exports with inline color/highlight spans automatically converted into **重点**, and optionally pull via share-link/token using the native bridge or proxy, so that my existing outlines stay intact.
8. As a learner, I want to import Obsidian `.md` files/folders (converting `==highlights==` into **重点**, tables, math, and `#tags`), export structured notes and flashcards back to Obsidian `.md`, and optionally sync with Obsidian Local REST API, so that my knowledge base stays bidirectional.
9. As a learner, I want a zero-API offline organizer that splits chapters, builds **整理笔记**, highlights key Chinese exam patterns at configurable density (`low`/`medium`/`high`), and creates cloze/Q&A **闪卡**, so that the app works immediately without any API key.
10. As a learner, I want to switch seamlessly between `原文` and `整理笔记` (and side-by-side split view on wide screens) inside a distraction-free reader where top/bottom bars auto-hide on tap.
11. As a learner, I want to select any text to mark/unmark a **重点** or create a **闪卡**, tap table cells or diagram images to mask them, and toggle `整书通背` mode where highlights smoothly become frosted glass **挖空遮挡** capsules.
12. As a learner, I want to import, create, edit, and switch standard `SKILL.md` (YAML Frontmatter + Markdown body) **技能包** files without modifying them, so that my own AI prompts govern how notes and highlights are produced.
13. As a learner, I want to configure any of 9 **AI 接口** presets (DeepSeek, OpenAI, 通义千问, Kimi, 硅基流动, 智谱 GLM, Anthropic Claude, Google Gemini, local Ollama) across 3 native protocols, fetch `/models`, and test connectivity.
14. As a learner, I want the AI pipeline to freeze the static system prefix, warm up Chapter 1 before concurrent chapters, use `[S01]` sentence IDs to anchor highlights with ~99% match rate, deduplicate unchanged chapters by `SHA-256`, forbid silent auto-retries, estimate token & RMB cost before running, and hard-stop at my configured per-task / daily token budget fuse, so that I get maximum cache hit rate and never burn through my wallet.
15. As a learner, I want the `背书` tab to keep a clean top pulse card showing total active study time and 1–2 pinned mini charts alongside the **今日待复习** FSRS queue and **整书通背** book list.
16. As a learner, I want a tactile 3D flip **闪卡** session with damped spring motion supporting swipe gestures, 4 FSRS rating buttons (`忘记`/`模糊`/`记住`/`简单`) with predicted interval previews, ergonomic desktop keyboard shortcuts (`Space` flip, `Enter` flip/good, `1–4` or `A/S/D/F` or Arrow keys with flip-first anti-misclick, `Esc` exit), and a jump-back link to the source sentence.
17. As a learner, I want an anti-idle heartbeat timer that pauses on backgrounding and after 90 seconds of inactivity, so that my study duration is accurate.
18. As a learner, I want to open **背书记录** to read cached AI study diagnostics (with offline deterministic fallback) and drag-and-drop reorder, toggle visibility, resize, and pin up to 2 of 6 modular analytics charts (heatmap, real vs Ebbinghaus retention curve, daily duration bars, mastery ring, per-book share, top lapsed highlights).
19. As a learner, I want to export/import `.rembook.zip` archives (with API keys stripped by default), sync via WebDAV (坚果云 / Nextcloud / Alist), and see a reserved `CloudServerSyncAdapter` entry for future official cloud sync.
20. As a learner, I want to switch among 4 restrained visual themes (defaulting to WeRead Ivory & Slate-Teal, auto-switching to Obsidian Dark when system dark mode is enabled).
21. As a developer/power user, I want a dual-mode **插件 (Plugin)** host seam (`sandbox-js` Web Worker RPC physically isolated from API keys + `mcp-http` JSON-RPC 2.0) ready for future executable extensions, plus ready-to-build Capacitor Android and DevEco Studio HarmonyOS NEXT ArkWeb shells.

## Implementation Decisions

- **Architecture & Seams**:
  - **Seam 1 (`Storage & Sync & Plugin Host`)**: `Dexie` IndexedDB with compound indexes + OPFS/IndexedDB blob separation + `SyncTransport` (`LocalArchiveTransport`, `WebDavTransport`, reserved `CloudServerSyncAdapter`) + dual-mode `PluginHost` (`sandbox-js` Worker RPC & `mcp-http`).
  - **Seam 2 (`Document Ingestion & Offline Heuristic Engine`)**: Unified 8-format offline parser returning normalized `Chapter[]` + `RichBlock[]` + pre-extracted `Highlight[]`, Mubu/Obsidian connectors, and Chinese heuristic organizer/highlighter.
  - **Seam 3 (`Cache-Friendly AI Pipeline & Skill Engine`)**: `SKILL.md` frontmatter parser + frozen static prefix builder + Chapter-1 warm-up queue + `[S01]` 3-tier anchor resolver + `SHA-256` cache + pre-call cost estimator + hard budget fuse + 3-protocol provider adapter using `NativeBridge` HTTP.
  - **Seam 4 (`FSRS Memory & Telemetry Engine`)**: FSRS v4/v5 scheduler + 90-second anti-idle heartbeat timer + real retention curve vs Ebbinghaus overlay + cached AI/offline study diagnostics.
- **Cross-Platform Bridge**: `window.__NATIVE_BRIDGE__` unifies Web (`fetch`/OPFS), Capacitor Android (`CapacitorHttp`/Filesystem), and HarmonyOS NEXT ArkWeb (`@kit.NetworkKit`/`@kit.CoreFileKit`).
- **UI Architecture**: Strict adherence to `DESIGN.md` (WeRead × Apple Maps × Google Maps, 4 restrained themes, Split-Pill Liquid Glass bottom nav with Action Orb, Multi-Detent Bottom Sheets, `@phosphor-icons/react`, `@dnd-kit/sortable` Bento charts, zero CDN dependencies).

## Testing Decisions

- Tests verify external behavior at the 4 core seams using `vitest`, `jsdom`, and `fake-indexeddb/auto`.
- Core test suites:
  1. `storageAndSync.test.ts` (round-trip `.rembook.zip` backup integrity, API-key stripping, plugin isolation contract)
  2. `parsersAndHeuristics.test.ts` (Obsidian `.md` highlights/tables/math, Mubu `.html`/`.opml` colors, `.pptx`/`.epub` zip fixtures, Chinese heuristic densities)
  3. `aiPipeline.test.ts` (byte-identical frozen system prefix across chapters, `[S01]` 3-tier anchoring + fallback, `SHA-256` zero-call dedup, hard wallet fuse stop)
  4. `fsrsAndTelemetry.test.ts` (FSRS monotonicity, due queue filtering, 90s idle cutoff, retention curve calculation)
- Visual & E2E audit runs on the live Vite dev server via browser automation confirming all 3 tabs, reader modes, cloze toggling, flashcard flipping, draggable study record charts, settings sheets, theme switching, and zero console errors.

## Out of Scope

- Hosting or operating a backend cloud server (only `CloudServerSyncAdapter` contract is reserved).
- Bundling heavy offline WASM OCR models for scanned PDFs (detected and optionally routed to multimodal Vision AI).
- WeChat Mini Program target compilation.
- Marketplace UI for installing arbitrary untrusted third-party JS plugins (dual-mode host protocol seam is built and inspectable in Settings).

## Further Notes

- All domain terms follow `CONTEXT.md`. Architectural trade-offs are recorded in `docs/adr/0001` through `0004`.
