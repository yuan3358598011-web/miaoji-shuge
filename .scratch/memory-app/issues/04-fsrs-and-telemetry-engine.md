# 04: FSRS Spaced Repetition, 90s Anti-Idle Timer & Study Telemetry Engine

**What to build:** Build the FSRS v4/v5 scheduler (`again`/`hard`/`good`/`easy` with readable interval previews), due queue filtering, anti-idle heartbeat study timer (pausing on backgrounding and after 90 seconds of inactivity), real personal retention curve vs Ebbinghaus overlay, 6 widget data aggregators, and cached AI/offline study diagnostics.

**Blocked by:** 01: Local Storage, Pluggable Sync & Dual-Mode Plugin Seam

**Status:** ready-for-agent

- [ ] Rating intervals increase monotonically across `again < hard < good < easy`.
- [ ] Due queue returns only cards with `dueAt <= now`, optionally filtered by book.
- [ ] Study timer stops accumulating past 90s of inactivity or when hidden/backgrounded.
- [ ] Retention curve math overlays empirical stability/logs against the theoretical Ebbinghaus baseline.
- [ ] Study diagnostics cache results locally and fall back cleanly to offline analysis without an API key.
