# 02: 8-Format Rich Parser, Mubu/Obsidian Connectors & Offline Chinese Heuristic Engine

**What to build:** Parse `.docx`, text `.pdf`, `.pptx`, `.epub`, `.md`, `.txt`, `.opml`, and `.html` completely offline into normalized chapters and rich blocks (2D tables, embedded images, KaTeX math), detect scanned image-only PDFs, implement Mubu & Obsidian connectors (color/highlight import, bidirectional `.md` export, Local REST API / share-link hooks), and deliver the zero-API deterministic organizer and Chinese exam-pattern highlighter with 3 density levels.

**Blocked by:** 01: Local Storage, Pluggable Sync & Dual-Mode Plugin Seam

**Status:** ready-for-agent

- [ ] All 8 local formats parse offline without crashing, preserving tables, embedded images, and LaTeX math where present.
- [ ] Mubu `.html`/`.opml` inline color/highlight spans become `Highlight` items; share-link/token pull uses native bridge/proxy.
- [ ] Obsidian `.md` preserves `==highlights==`, `#tags`, tables, and math; exports notes/flashcards back to `.md`; supports Local REST API config.
- [ ] Scanned PDFs with no text layer set `isScannedNoTextLayer: true`.
- [ ] Zero-API rule highlighter produces structured notes, density-adjusted highlights, and cloze/Q&A flashcards.
