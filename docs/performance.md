# v0.12 performance (roadmap #18)

## Changes
- Shared search ranking module with a lazily created dedicated same-origin worker for debounced infrastructure queries. Immediate Enter and unavailable workers use the same synchronous scoring. Stale replies cannot overwrite new input. The worker is terminated on pagehide.
- Generated name/ASN-only network lookup is fetched on first network search. Full topology remains lazy until a profile, exact ASN result, membership or country relationships are requested. Fallback to the full catalog if the index is unavailable.
- Mobile/low-memory policy caps device pixel ratio, MapLibre tile cache and detail LRU; reduced-motion preference reduces tile fade. Facility viewport filtering reads bounds once and handles wrapped longitude. Unfiltered searches avoid creating redundant visibility sets. MapLibre continues native geographic tile loading; no arbitrary marker removal.
- Optional world-data requests have a deadline. Detail cache eviction is least-recently-used.

## Benchmark
The vector tile CI workflow runs actual Chromium with MapLibre and PMTiles against a local HTTP range server. It reports cold/warm desktop and mobile, plus mobile GeoJSON fallback. The mobile case uses a small viewport, DPR 3 and 2x CPU throttling; renderer uses SwiftShader, not a real mobile GPU. Local text assets are gzip-compressed and versioned assets can be cached. The synthetic basemap removes external-provider variability. Startup measurements use a fresh page for each cold/warm case in the same browser context, retaining HTTP cache for the warm case but resetting the page renderer and camera. The suite asserts matching viewport, canvas size, menu state and camera hash before measuring interactions on the warm desktop/mobile and fallback pages. Report schema 2 separates startup results from search and drag interactions. Measurements include readiness and first idle marks, local transfer/encoded bytes, canvas pixel count, Chromium heap estimate, search response and requestAnimationFrame delivery. FPS is a proxy, not actual GPU frame rate. CI asserts functional completion and correct delivery mode, not an arbitrary latency target.

Download the piri-performance-report Actions artifact. Compare on similar runners; real production transfer, latency and physical-device measurements remain separate. No claim of meeting the 2 s / 100 ms / 1 MB / 60 FPS goals until measured appropriately. No CDN, backend or UI changes.

## v1.0.14 startup order
- With vector tiles, infrastructure sources and layers are added when the map style is ready and the tile archive headers have been checked. They no longer wait for the base map's `load` event or for the compact catalog. The catalog downloads in parallel and feeds counts, search, filters and the cloud/AI data center marker when it arrives; interactions are wired at `load`, as before. If the catalog fails, records fall back to the GeoJSON files while the map keeps drawing from tiles.
- The compact catalog no longer carries `entity_id` (unused by the browser; still in detail shards and canonical files). On the 2026-12-18 data this took the catalog from 613 KB to about 372 KB with zstd.
- Measured on the live site in headless Chromium at 10 Mbps and 60 ms latency before the change: style ready at 0.8 s, catalog at 3.9 s, base map `load` at 5.9 s, infrastructure layers added at 6.0 s.

## v1.0.15 startup order
- Counts, search, filters, interactions and link restore now start when the style is ready and the records have arrived, instead of at the base map's `load` event. View changes that need a fully loaded style (globe, terrain) still wait for it in `js/world.js`.
