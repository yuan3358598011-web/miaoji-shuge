# 01: Local Storage, Pluggable Sync & Dual-Mode Plugin Seam

**What to build:** Establish the local-first domain types, IndexedDB (`Dexie`) + separated binary file sandbox (OPFS / fallback / native bridge), unified `SyncTransport` (`.rembook.zip` backup stripping API keys by default, WebDAV client, reserved `CloudServerSyncAdapter`), and dual-mode `PluginHost` (`sandbox-js` Web Worker RPC isolated from API keys + `mcp-http` JSON-RPC 2.0).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Books, chapters, rich blocks, highlights, FSRS flashcards, study slices, skills, and AI cache are persisted in IndexedDB with compound indexes.
- [ ] Large binary files/images live in the separated file sandbox outside frequent index queries.
- [ ] `.rembook.zip` export/import round-trips all data intact and strips `apiKey` fields by default.
- [ ] `WebDavTransport` and reserved `CloudServerSyncAdapter` satisfy the shared `SyncTransport` contract.
- [ ] `PluginHost` registers both `sandbox-js` and `mcp-http` manifests without exposing AI API keys to workers.
