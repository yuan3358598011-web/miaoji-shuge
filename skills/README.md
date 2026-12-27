# 仓库技能索引（Skills Index）

本仓库包含两类彼此独立的 `SKILL.md` 资产：

1. **开发期 AI 编程助手设计技能**（位于 `.agents/skills/`，并同步创建 `.claude/skills/` 相对软链接，供 Antigravity / Claude Code / Codex / Cursor 等开发工具完整加载）。
2. **应用内学习整理技能归档**（位于 [`skills/github/`](./github/README.md)，供「妙记书阁」App 用户在阅读器中整理笔记、划重点与制卡）。

---

## 1. 开发期设计 & 图表技能（`.agents/skills/` & `.claude/skills/`）

以下 4 个上游开源项目均按完整 Skill 目录原样安装（保留全部 `SKILL.md`、`references/`、`assets/`、`scripts/`、`themes/`、`library/` 等资源，未做精简裁切）：

| Skill 目录 | 上游仓库 | 固定提交 | 文件数 / 体积 | 核心用途 |
| --- | --- | --- | --- | --- |
| [taste-skill](../.agents/skills/taste-skill/SKILL.md) | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | `033b4aa` | 3,531 / 122M | 注入美术指导、排版/配色体系、摄影与组件资产库以及桌面/移动端真实浏览器检查流程 |
| [taste-copywriting](../.agents/skills/taste-copywriting/SKILL.md) | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | `033b4aa` | 1 / 8.0K | 随 `taste-skill` 一并安装的界面文案与表达风格技能 |
| [impeccable](../.agents/skills/impeccable/SKILL.md) | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | `6e77654` | 68 / 2.4M | 前端设计词表与审查工具链（`polish`/`critique`/`audit`/`simplify` 等），系统性拦截 AI 味 UI |
| [diagram-design](../.agents/skills/diagram-design/SKILL.md) | [cathrynlavery/diagram-design](https://github.com/cathrynlavery/diagram-design) | `987b526` | 349 / 6.9M | 出版级编辑风格图表绘制技能（54 种图表类型、4px 栅格、无冗余阴影、单文件 HTML + SVG） |
| [hallmark](../.agents/skills/hallmark/SKILL.md) | [Nutlope/hallmark](https://github.com/Nutlope/hallmark) | `04977e1` | 187 / 7.2M | 新页面构建、旧页面重构与设计提取的反 AI 味协议（含主题库、真实素材规范与浏览器检查） |

> 提示：`.claude/skills/<name>` 为指向 `../../.agents/skills/<name>` 的相对软链接，避免在 Git 仓库中重复存放两份大体积资源。`vite.config.ts` 已在 `server.watch.ignored` 中忽略 `.agents/` 与 `.claude/`。

---

## 2. 应用内用户学习技能归档（`skills/github/`）

供妙记书阁 App 运行时参考与适配的 4 套学习整理 `SKILL.md`（`note-organizer`、`anki-flashcard-skill`、`smart-learn`、`obsidian-markdown`），详见 [skills/github/README.md](./github/README.md)。
