# GitHub 开源学习与笔记 SKILL.md 合集

本目录保存了从 GitHub 检索并归档的 4 份高质量上游 `SKILL.md` 原文，供研究、审计与后续扩展。应用运行时使用的精简适配版位于 [src/core/skills/skillEngine.ts](../../src/core/skills/skillEngine.ts) 的 `BUILTIN_SKILLS` 中，所有提示词均已压缩至约 220–380 tokens，并严格兼容妙记书阁的 `[S01]` 句号锚定 JSON 输出契约与 KV-Cache 静态前缀冻结机制。

| 本地归档文件 | 上游仓库 | 方法论核心 | 应用内映射技能 |
| --- | --- | --- | --- |
| [note-organizer.SKILL.md](./note-organizer.SKILL.md) | [Renakoni/note-organizer](https://github.com/Renakoni/note-organizer) | 教材/课件/真题来源权威层级、章节骨架、`[[双链]]` 术语与 `【待核验】` 审计分离 | `skill-gh-note-organizer` · `GitHub · 课程资料体系化复习笔记` |
| [anki-flashcard-skill.SKILL.md](./anki-flashcard-skill.SKILL.md) | [Psykt47/anki-flashcard-skill](https://github.com/Psykt47/anki-flashcard-skill) (CC-BY-4.0, Magnus Ingebrigtsen) | 最小信息原子化、零代词上下文锚定、合意难度防猜测与简短因果 elaborative 背面 | `skill-gh-anki-cloze` · `GitHub · Anki 认知科学原子制卡` |
| [smart-learn.SKILL.md](./smart-learn.SKILL.md) | [HYH926/smart-learn](https://github.com/HYH926/smart-learn) | 费曼五步闭环：概念依赖脉络、白话直觉拆解、跨概念关联与边界反例自测 | `skill-gh-feynman-smart-learn` · `GitHub · 费曼五步闭环精学` |
| [obsidian-markdown.SKILL.md](./obsidian-markdown.SKILL.md) | [obsidianmd/obsidian-skills](https://github.com/obsidianmd/obsidian-skills) | Obsidian Flavored Markdown：`[[双链]]`、`==高亮==` 与 `> [!callout]` 语义区块 | `skill-gh-obsidian-markdown` · `GitHub · Obsidian 双链与区块笔记` |

## 在应用内继续导入更多 GitHub Skill

打开 **我的 → 技能包工坊 (SKILL.md) → 从 GitHub 导入**，输入以下任一格式即可直接拉取并解析为本地技能包：

- 简写仓库名：`owner/repo`（默认拉取 `main/SKILL.md`）
- GitHub 文件链接：`https://github.com/owner/repo/blob/branch/path/to/SKILL.md`
- Raw 直链：`https://raw.githubusercontent.com/...`
