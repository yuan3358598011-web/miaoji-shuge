# 07: Android Capacitor & HarmonyOS NEXT ArkWeb Shells + QA

**What to build:** Add `capacitor.config.ts` and DevEco Studio 26.0-ready `harmonyos/` ArkTS `ArkWeb` project with `javaScriptProxy` (`__NATIVE_BRIDGE__` using `@kit.NetworkKit` and `@kit.CoreFileKit`), `scripts/sync-shells.mjs` build sync script, run full Vitest + TypeScript strict build verification, execute two-axis `code-review`, and audit the running app in a headless/live browser.

**Blocked by:** 06: `背书` Pulse Home, 3D Flashcards, Draggable `背书记录` Bento & `我的` Studio

**Status:** ready-for-agent

- [ ] `npm run build` outputs self-contained `dist/` with relative asset paths (`base: './'`) and syncs cleanly into `harmonyos/entry/src/main/resources/rawfile/www/`.
- [ ] `npx vitest run` passes 100% of core seam tests.
- [ ] Two-axis `code-review` (Standards/DESIGN.md + Spec) issues are resolved.
- [ ] Live browser audit confirms all 3 tabs, reader, cloze, flashcards, draggable study records, settings sheets, and theme switching work with zero console errors.
