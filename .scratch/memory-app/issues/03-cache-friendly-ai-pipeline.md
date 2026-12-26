# 03: High-Hit-Rate KV-Cache AI Pipeline, `[S01]` Anchoring & `SKILL.md` Engine

**What to build:** Implement `SKILL.md` frontmatter parser with 3 built-in skills, 3-protocol AI provider adapter (OpenAI-compatible / Anthropic Claude / Google Gemini across 9 presets), strictly frozen static system prefix for KV-cache hits, Chapter-1 warm-up queue, `[S01]` sentence-ID 3-tier anchor matching with standalone flashcard fallback, `SHA-256` content dedup cache, zero silent retries, and pre-call token/RMB estimate with hard wallet fuse.

**Blocked by:** 01: Local Storage, Pluggable Sync & Dual-Mode Plugin Seam

**Status:** ready-for-agent

- [ ] Static system prefix is byte-identical across distinct chapters for the same skill and output contract.
- [ ] Chapter 1 warms up provider cache before subsequent chapters proceed at concurrency 2.
- [ ] `[S01]` highlights resolve via exact, punctuation-normalized, and fuzzy matching; unanchored items convert cleanly to standalone flashcards.
- [ ] Unchanged chapters hit the `SHA-256` local cache at 0 tokens.
- [ ] Pre-call budget fuse halts execution immediately when estimated or accumulated tokens exceed task/daily limits; errors never silently retry.
