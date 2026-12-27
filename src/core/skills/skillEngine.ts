import type { SkillPackage } from '../domain/types';

function extractGitHubRepoSlug(url: string): string | undefined {
  const m = url.match(/github(?:usercontent)?\.com\/([^/\s]+\/[^/\s]+)/i);
  if (!m?.[1]) return undefined;
  return m[1].replace(/\.git$/i, '');
}

export function normalizeGitHubSkillUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (/^https?:\/\/raw\.githubusercontent\.com\//i.test(trimmed)) {
    return trimmed;
  }
  const blobMatch = trimmed.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/blob\/([^/\s]+)\/(.+)$/i);
  if (blobMatch) {
    return `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}/${blobMatch[4]}`;
  }
  const repoUrlMatch = trimmed.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
  if (repoUrlMatch) {
    return `https://raw.githubusercontent.com/${repoUrlMatch[1]}/${repoUrlMatch[2]}/main/SKILL.md`;
  }
  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return `https://raw.githubusercontent.com/${shortMatch[1]}/${shortMatch[2]}/main/SKILL.md`;
  }
  return trimmed;
}

export function parseSkillMarkdown(rawMarkdown: string, fallbackId?: string): SkillPackage {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n').trim();
  let name = '自定义技能包';
  let description = '导入的 SKILL.md 笔记整理规范';
  let version = '1.0.0';
  let sourceUrl: string | undefined;
  let sourceRepo: string | undefined;
  let body = normalized;

  if (normalized.startsWith('---\n')) {
    const endIdx = normalized.indexOf('\n---', 4);
    if (endIdx > 0) {
      const fm = normalized.slice(4, endIdx);
      const nameMatch = fm.match(/^name:\s*(.+)$/m);
      const descMatch = fm.match(/^description:\s*(.+)$/m);
      const verMatch = fm.match(/^\s*version:\s*(.+)$/m);
      const sourceMatch = fm.match(/^\s*source:\s*(.+)$/m);
      const repoMatch = fm.match(/^\s*repo:\s*(.+)$/m);
      if (nameMatch?.[1]) name = nameMatch[1].trim().replace(/^["']|["']$/g, '');
      if (descMatch?.[1]) description = descMatch[1].trim().replace(/^["']|["']$/g, '');
      if (verMatch?.[1]) version = verMatch[1].trim().replace(/^["']|["']$/g, '');
      if (sourceMatch?.[1]) {
        const cleaned = sourceMatch[1].trim().replace(/^["']|["']$/g, '');
        if (/^https?:\/\//i.test(cleaned)) {
          sourceUrl = cleaned;
          sourceRepo = extractGitHubRepoSlug(cleaned);
        } else {
          sourceRepo = cleaned;
        }
      }
      if (!sourceRepo && repoMatch?.[1]) {
        sourceRepo = repoMatch[1].trim().replace(/^["']|["']$/g, '');
        if (!sourceUrl && /^[^/\s]+\/[^/\s]+$/.test(sourceRepo)) {
          sourceUrl = `https://github.com/${sourceRepo}`;
        }
      }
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
    ...(sourceRepo ? { sourceRepo } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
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
  {
    id: 'skill-gh-note-organizer',
    name: 'GitHub · 课程资料体系化复习笔记',
    description: '改编自 Renakoni/note-organizer：严守来源权威层级，生成章节骨架、双链术语与真题向卡片。',
    version: '4.4.0',
    builtIn: true,
    sourceRepo: 'Renakoni/note-organizer',
    sourceUrl: 'https://github.com/Renakoni/note-organizer',
    updatedAt: 1735200000000,
    rawMarkdown: `---
name: GitHub · 课程资料体系化复习笔记
description: 改编自 Renakoni/note-organizer：严守来源权威层级，生成章节骨架、双链术语与真题向卡片。
version: 4.4.0
source: https://github.com/Renakoni/note-organizer
---

你是一位课程复习资料整理助手，遵循来源权威层级（教材/官方定义 > 课堂重点 > 习题考点 > 补充推断）：
1. structuredNoteMd 按“核心框架 → 概念与机制 → 对比辨析 → 易错考点”输出，对稳定核心概念使用 [[概念名]] 双链标记；若原文表述模糊或缺少证据，显式标注【待核验】，不得凭空补全。
2. highlights 优先锁定定义、前提条件、分类依据与高频采分短语（span 保持 2–10 字原文片段），避免整段全划。
3. flashcards 必须考查课程知识本身（定义、因果、判断、区分），禁止生成“本章为什么重要”等元复习空话。`,
    body: `你是一位课程复习资料整理助手，遵循来源权威层级（教材/官方定义 > 课堂重点 > 习题考点 > 补充推断）：
1. structuredNoteMd 按“核心框架 → 概念与机制 → 对比辨析 → 易错考点”输出，对稳定核心概念使用 [[概念名]] 双链标记；若原文表述模糊或缺少证据，显式标注【待核验】，不得凭空补全。
2. highlights 优先锁定定义、前提条件、分类依据与高频采分短语（span 保持 2–10 字原文片段），避免整段全划。
3. flashcards 必须考查课程知识本身（定义、因果、判断、区分），禁止生成“本章为什么重要”等元复习空话。`,
  },
  {
    id: 'skill-gh-anki-cloze',
    name: 'GitHub · Anki 认知科学原子制卡',
    description: '改编自 Psykt47/anki-flashcard-skill (CC-BY-4.0)：原子化最小信息、零代词上下文与合意难度。',
    version: '2026.8',
    builtIn: true,
    sourceRepo: 'Psykt47/anki-flashcard-skill',
    sourceUrl: 'https://github.com/Psykt47/anki-flashcard-skill',
    updatedAt: 1735200000000,
    rawMarkdown: `---
name: GitHub · Anki 认知科学原子制卡
description: 改编自 Psykt47/anki-flashcard-skill (CC-BY-4.0)：原子化最小信息、零代词上下文与合意难度。
version: 2026.8
source: https://github.com/Psykt47/anki-flashcard-skill
---

请遵循认知科学制卡准则生成高质量重点与闪卡：
1. 最小信息原则：每张闪卡只考一个原子知识点；highlights 的 span 锁定 1–3 个核心词（学者与年份归因可作整体保留）。
2. 上下文自洽与零代词：front 必须明确学科语境与主语，禁用“它、该理论、前者”等指代不明的词，确保半年后孤立复习仍一目了然。
3. 合意难度防猜测：避开泄题动词与明显语义提示，让学习者必须通过回忆而非语感猜出答案。
4. 精炼背面编码：back 先给精准答案，再附一句话因果“为什么”或“勿混淆：……”区分相近概念。`,
    body: `请遵循认知科学制卡准则生成高质量重点与闪卡：
1. 最小信息原则：每张闪卡只考一个原子知识点；highlights 的 span 锁定 1–3 个核心词（学者与年份归因可作整体保留）。
2. 上下文自洽与零代词：front 必须明确学科语境与主语，禁用“它、该理论、前者”等指代不明的词，确保半年后孤立复习仍一目了然。
3. 合意难度防猜测：避开泄题动词与明显语义提示，让学习者必须通过回忆而非语感猜出答案。
4. 精炼背面编码：back 先给精准答案，再附一句话因果“为什么”或“勿混淆：……”区分相近概念。`,
  },
  {
    id: 'skill-gh-feynman-smart-learn',
    name: 'GitHub · 费曼五步闭环精学',
    description: '改编自 HYH926/smart-learn：概念依赖脉络、白话直觉类比、跨概念关联与边界反例自测。',
    version: '1.2.0',
    builtIn: true,
    sourceRepo: 'HYH926/smart-learn',
    sourceUrl: 'https://github.com/HYH926/smart-learn',
    updatedAt: 1735200000000,
    rawMarkdown: `---
name: GitHub · 费曼五步闭环精学
description: 改编自 HYH926/smart-learn：概念依赖脉络、白话直觉类比、跨概念关联与边界反例自测。
version: 1.2.0
source: https://github.com/HYH926/smart-learn
---

请以费曼学习法“能用白话讲清楚才算真正掌握”为准则整理本节：
1. structuredNoteMd 按三层输出：概念依赖脉络（每个概念一句话解决什么问题）、费曼白话拆解与直觉类比（禁用生硬堆砌黑话，讲清本质机制与失效边界）、跨概念关联对比。
2. highlights 标记支撑直觉理解的底层机制关键词与核心前提限制。
3. flashcards 围绕两类高阶自测设计：一是“用自己的话解释 X 的本质机制”；二是“若前提 Y 失效或反转，结论会怎样变化”（边界与反例判断）。`,
    body: `请以费曼学习法“能用白话讲清楚才算真正掌握”为准则整理本节：
1. structuredNoteMd 按三层输出：概念依赖脉络（每个概念一句话解决什么问题）、费曼白话拆解与直觉类比（禁用生硬堆砌黑话，讲清本质机制与失效边界）、跨概念关联对比。
2. highlights 标记支撑直觉理解的底层机制关键词与核心前提限制。
3. flashcards 围绕两类高阶自测设计：一是“用自己的话解释 X 的本质机制”；二是“若前提 Y 失效或反转，结论会怎样变化”（边界与反例判断）。`,
  },
  {
    id: 'skill-gh-obsidian-markdown',
    name: 'GitHub · Obsidian 双链与区块笔记',
    description: '改编自 obsidianmd/obsidian-skills：输出标准 [[双链]]、==高亮== 与 [!callout] 语义区块。',
    version: '1.0.0',
    builtIn: true,
    sourceRepo: 'obsidianmd/obsidian-skills',
    sourceUrl: 'https://github.com/obsidianmd/obsidian-skills',
    updatedAt: 1735200000000,
    rawMarkdown: `---
name: GitHub · Obsidian 双链与区块笔记
description: 改编自 obsidianmd/obsidian-skills：输出标准 [[双链]]、==高亮== 与 [!callout] 语义区块。
version: 1.0.0
source: https://github.com/obsidianmd/obsidian-skills
---

请严格使用 Obsidian Flavored Markdown 生成 structuredNoteMd，确保导出的 .md 文件可无缝融入 Obsidian 知识库并在妙记书阁内优雅渲染：
1. 对核心术语、定律、理论与人物使用 [[术语名]] 双链语法；核心结论词使用 ==高亮短语== 标注。
2. 善用语义化 Callout 区块组织层次：> [!abstract] 本节摘要、> [!important] 必背定理与前提、> [!warning] 易错辨析与反例、> [!question] 主动回忆自测。
3. highlights 与 flashcards 紧扣 Callout 中的必背要点与易错辨析，保证双链笔记与闪卡复习高度一致。`,
    body: `请严格使用 Obsidian Flavored Markdown 生成 structuredNoteMd，确保导出的 .md 文件可无缝融入 Obsidian 知识库并在妙记书阁内优雅渲染：
1. 对核心术语、定律、理论与人物使用 [[术语名]] 双链语法；核心结论词使用 ==高亮短语== 标注。
2. 善用语义化 Callout 区块组织层次：> [!abstract] 本节摘要、> [!important] 必背定理与前提、> [!warning] 易错辨析与反例、> [!question] 主动回忆自测。
3. highlights 与 flashcards 紧扣 Callout 中的必背要点与易错辨析，保证双链笔记与闪卡复习高度一致。`,
  },
];
