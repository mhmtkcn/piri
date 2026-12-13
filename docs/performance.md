# v0.12 performance (roadmap #18)

## Changes
- Shared search ranking module with a lazily created dedicated same-origin worker for debounced infrastructure queries. Immediate Enter and unavailable workers use the same synchronous scoring. Stale replies cannot overwrite new input. The worker is terminated on pagehide.
- Generated name/ASN-only network lookup is fetched on first network search. Full topology remains lazy until a profile, exact ASN result, membership or country relationships are requested. Fallback to the full catalog if the index is unavailable.
- Mobile/low-memory policy caps device pixel ratio, MapLibre tile cache and detail LRU; reduced-motion preference reduces tile fade. Facility viewport filtering reads bounds once and handles wrapped longitude. Unfiltered searches avoid creating redundant visibility sets. MapLibre continues native geographic tile loading; no arbitrary marker removal.
- Optional world-data requests have a deadline. Detail cache eviction is least-recently-used.

## Benchmark
The vector tile CI workflow runs actual Chromium with MapLibre and PMTiles against a local HTTP range server. It reports cold/warm desktop and mobile, plus mobile GeoJSON fallback. The mobile case uses a small viewport, DPR 3 and 2x CPU throttling; renderer uses SwiftShader, not a real mobile GPU. Local text assets are gzip-compressed and versioned assets can be cached. The synthetic basemap removes external-provider variability. Measurements include readiness and first idle marks, local transfer/encoded bytes, search response, canvas pixel count, Chromium heap estimate and requestAnimationFrame delivery during map interaction. FPS is a proxy, not actual GPU frame rate. CI asserts functional completion and correct delivery mode, not an arbitrary latency target.

Download the piri-performance-report Actions artifact. Compare on similar runners; real production transfer, latency and physical-device measurements remain separate. No claim of meeting the 2 s / 100 ms / 1 MB / 60 FPS goals until measured appropriately. No CDN, backend or UI changes.
