# CLAUDE.md

本仓库是 **妙记书阁 (`miaoji-shuge`)** — 本地优先的多格式教材阅读、GitHub `SKILL.md` 智能笔记整理与 FSRS 主动记忆应用（Web / Android / HarmonyOS NEXT）。

## 必读上下文（按优先级）

1. **[AGENTS.md](./AGENTS.md)**：项目定位（这是什么）、完整已实现模块表（它能干什么）、硬约束与演进路线（它该干什么）。
2. **[DESIGN.md](./DESIGN.md)**：微信读书 × 苹果地图 × Google 地图 融合设计规范与去 AI 味准则。
3. **[CONTEXT.md](./CONTEXT.md)** 与 **[docs/spec.md](./docs/spec.md)**：领域术语表与详细规格书。

## 常用命令

```bash
npm run dev          # 启动开发服务器
npx vitest run       # 运行核心层单元测试（必须全过）
npm run build        # tsc -b && vite build && 同步至 HarmonyOS rawfile/www
```

## 工作流与红线

- **先问后做（`grill-with-docs`）**：遇到新功能、UI 改版或有未定决策的需求时，**先提问对齐再写代码**（优先调用本机 `mattpocock/skills` 的 `grill-with-docs`；未安装则按 [AGENTS.md](./AGENTS.md) `§3.0` 用分轮选择题对齐并先更新文档/ADR）。
- **UI 去 AI 味**：无全宽彩色提醒条、无 `rounded-3xl` 臃肿卡片、无 `Sparkle` 滥用、二级弹窗一律使用 Portal `BottomSheet`。
- **动效规则**：全应用顺滑弹簧动效，**但阅读器字号调整 (`readerFontSize`) 严禁任何过渡动画**。
- **AI 钱包保护**：绝不破坏 `buildFrozenSystemPrefix` 的静态前缀纯洁性，绝不添加静默重试，备份导出默认剥离密钥。
