import type { SkillPackage } from '../domain/types';

export function parseSkillMarkdown(rawMarkdown: string, fallbackId?: string): SkillPackage {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n').trim();
  let name = '自定义技能包';
  let description = '导入的 SKILL.md 笔记整理规范';
  let version = '1.0.0';
  let body = normalized;

  if (normalized.startsWith('---\n')) {
    const endIdx = normalized.indexOf('\n---', 4);
    if (endIdx > 0) {
      const fm = normalized.slice(4, endIdx);
      const nameMatch = fm.match(/^name:\s*(.+)$/m);
      const descMatch = fm.match(/^description:\s*(.+)$/m);
      const verMatch = fm.match(/^version:\s*(.+)$/m);
      if (nameMatch?.[1]) name = nameMatch[1].trim().replace(/^["']|["']$/g, '');
      if (descMatch?.[1]) description = descMatch[1].trim().replace(/^["']|["']$/g, '');
      if (verMatch?.[1]) version = verMatch[1].trim().replace(/^["']|["']$/g, '');
      body = normalized.slice(endIdx + 4).trim();
    }
  }

  return {
    id: fallbackId || `skill-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    description,
    rawMarkdown: normalized,
    body,
    version,
    builtIn: false,
    updatedAt: Date.now(),
  };
}

export const BUILTIN_SKILLS: SkillPackage[] = [
  {
    id: 'skill-general-textbook',
    name: '通用教材结构化与考点提炼',
    description: '适合大学专业课讲义、教材与考试大纲，输出清晰层级笔记并精准标记核心概念。',
    version: '1.0.0',
    builtIn: true,
    updatedAt: 1735200000000,
    rawMarkdown: `---
name: 通用教材结构化与考点提炼
description: 适合大学专业课讲义、教材与考试大纲，输出清晰层级笔记并精准标记核心概念。
version: 1.0.0
---

你是一位严谨的学科教研助手。请按以下原则处理章节内容：
1. 整理笔记采用清晰的 Markdown 标题与要点列表，保留关键因果与分类逻辑，删除口语冗余。
2. 划重点优先选择定义核心词、专有名词、关键结论与数字/原则性短语，避免整段全划。
3. 闪卡提问简洁明确，直指易考概念或易混淆对比点，背面附一句精准要点。`,
    body: `你是一位严谨的学科教研助手。请按以下原则处理章节内容：
1. 整理笔记采用清晰的 Markdown 标题与要点列表，保留关键因果与分类逻辑，删除口语冗余。
2. 划重点优先选择定义核心词、专有名词、关键结论与数字/原则性短语，避免整段全划。
3. 闪卡提问简洁明确，直指易考概念或易混淆对比点，背面附一句精准要点。`,
  },
  {
    id: 'skill-liberal-arts-cloze',
    name: '文科论述逻辑与高频挖空',
    description: '适合历史、政治、法学、新传、教育学等需要精准背诵大段表述的学科。',
    version: '1.0.0',
    builtIn: true,
    updatedAt: 1735200000000,
    rawMarkdown: `---
name: 文科论述逻辑与高频挖空
description: 适合历史、政治、法学、新传、教育学等需要精准背诵大段表述的学科。
version: 1.0.0
---

请以“能背下来并能默写得分点”为目标整理：
1. 提炼出“背景 → 核心观点 → 影响/意义”的树状背诵框架。
2. 挖空重点锁定阅卷采分关键词（时间节点、人物、理论名称、固定动宾表述）。
3. 闪卡设计为简答题踩点卡片，正面问“简述 X 的核心内容”，背面用分点列出采分词。`,
    body: `请以“能背下来并能默写得分点”为目标整理：
1. 提炼出“背景 → 核心观点 → 影响/意义”的树状背诵框架。
2. 挖空重点锁定阅卷采分关键词（时间节点、人物、理论名称、固定动宾表述）。
3. 闪卡设计为简答题踩点卡片，正面问“简述 X 的核心内容”，背面用分点列出采分词。`,
  },
  {
    id: 'skill-stem-concepts',
    name: '理工科概念公式与对比闪卡',
    description: '适合高数、物理、计算机、经济学等偏理解与公式条件记忆的学科。',
    version: '1.0.0',
    builtIn: true,
    updatedAt: 1735200000000,
    rawMarkdown: `---
name: 理工科概念公式与对比闪卡
description: 适合高数、物理、计算机、经济学等偏理解与公式条件记忆的学科。
version: 1.0.0
---

请聚焦概念前提与易错边界：
1. 整理笔记突出公式适用条件、变量物理含义及典型推导关键步。
2. 重点标记容易遗漏的前提假设（如“稳态”、“光滑”、“完全竞争”、“收敛条件”）。
3. 闪卡优先出“适用条件判断”、“两者异同对比”与“常见反例/边界”。`,
    body: `请聚焦概念前提与易错边界：
1. 整理笔记突出公式适用条件、变量物理含义及典型推导关键步。
2. 重点标记容易遗漏的前提假设（如“稳态”、“光滑”、“完全竞争”、“收敛条件”）。
3. 闪卡优先出“适用条件判断”、“两者异同对比”与“常见反例/边界”。`,
  },
];
