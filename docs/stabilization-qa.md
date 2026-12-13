# Stabilization QA (2026-12-13)

Baseline: main 3ddc811de0e042d81e09017dfcf715926347d27c. This review covers root map controls, persisted desktop/mobile menu, search/detail display, satellite refresh retention, raw geometry bounds, publication permissions and existing CI failures. It does not certify external datasets, production behavior or all browser/device combinations.

- Map views are first among expandable sections, opened by default, with compact three-column controls; the user can collapse them. Search remains in the sticky top controls and selected details retain priority.
- Fix issue #25: warm runs explicitly reopen a remembered closed menu on either device layout. Retain the same functional checks, cold/warm profiles and measurement instrumentation.
- Retain last-good satellite data if an HTTP refresh fails or an older/narrower snapshot arrives. Do not use legacy Starlink fallback over an already loaded active catalog. Expiry stays unchanged.
- Detail count rows accept finite nonnegative numbers, not arbitrary provider HTML. Preserve public root permissions during data-only publication.
- Baseline data: 35 cable geometries have naive longitude extent over 180 degrees, which can create misleading fit-to-route views. Track a dedicated antimeridian fix; do not change actual cable geometry.
- Existing issues #26 (missing active catalog), #27 (coverage normalization) and #28 (outdated docs) remain open until independently resolved.

Tests: Python unit/discovery and compilation, JS syntax and unit checks, menu browser, vector tile integrity and browser integration, cold/warm performance suite. The new tests cover menu ordering and default view section, satellite fallback retention, and preservation of public directory traversal mode. No artificial live satellite data, provider requests or deployment changes are made by this PR.
