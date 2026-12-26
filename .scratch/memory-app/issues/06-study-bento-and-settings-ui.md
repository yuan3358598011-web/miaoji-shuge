# 06: `背书` Pulse Home, 3D Flashcards, Draggable `背书记录` Bento & `我的` Studio

**What to build:** Build the clean `背书` home screen (total study duration pulse card + 1–2 pinned mini charts + `今日待复习` queue + `整书通背` list), tactile 3D flip/swipe `FlashcardSession` with source jump-back, `StudyRecordSheet` with cached AI diagnostics and 6 `@dnd-kit/sortable` draggable/hideable/resizable/pinnable SVG charts, and `SettingsPage` with bottom sheets for AI providers & cache-hit/wallet fuse, `SKILL.md` workshop, Mubu/Obsidian connectors, `.rembook.zip` / WebDAV / reserved cloud sync, 4 themes, and dual-mode Plugin inspector.

**Blocked by:** 05: Bookshelf, Multi-Format Import Sheet & WeRead Immersive Reader

**Status:** ready-for-agent

- [ ] `背书` home shows total effective study hours in `tabular-nums` sans plus pinned mini charts from `背书记录`.
- [ ] Flashcard session flips smoothly, supports swipe and 4 FSRS rating buttons with interval previews, updates schedules, and links back to the source chapter.
- [ ] `背书记录` allows drag-and-drop reordering, hiding, resizing, and pinning up to 2 charts persisted locally.
- [ ] `我的` exposes AI wallet fuse & cache hit %, `SKILL.md` import/edit, Mubu/Obsidian connectors, backup/WebDAV/reserved server sync, 4 themes, and PluginHost inspector.
