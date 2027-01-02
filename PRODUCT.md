# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: network and peering engineers and infrastructure analysts. They come to piri to see where physical infrastructure sits and how it connects: where a subsea cable lands, which data centers an exchange is in, where an ASN or organization has presence, and what a country has. They arrive knowing the vocabulary (ASN, IXP, landing station, facility) and want answers fast. They often arrive through a shared link to one cable, network or country.

Secondary: researchers, journalists, students and curious visitors who want to understand how the internet is physically built. They should be able to explore without knowing the jargon, but the design is tuned for the expert first.

## Product Purpose

piri is a free, open map of the internet's physical layer: subsea cables, cable landing stations, data centers, internet exchange points and terrestrial fibre in Africa, built only from open data that refreshes every week. Reported faults on subsea cables are shown on the cables themselves. Each one says how exact its position is and when its record was last updated. Optional layers add earthquakes, natural hazards, satellite positions and population density. It exists so the physical internet can be looked up and explored in one place without a commercial subscription.

Success: a visitor finds the infrastructure, network or country they came for within seconds, understands what the data does and does not say, and can share an exact view by link.

## Positioning

- **Every layer on one map.** Cables and their current faults, landing stations, data centers, exchanges, African fibre, hazards, satellites and population sit together on one globe. ASN, organization and country views sit on top of them. Neighboring tools each cover one slice: TeleGeography covers cables, PeeringDB covers facilities and networks.
- **Free and open.** No account is needed for the map, the data is open and refreshed weekly, the code is MIT, and every selection, footprint, country view and filter has its own address.

## Operating Context

- Used on desktop at work beside other tools (PeeringDB, looking-glass and BGP tools, operator documentation), and on phones when a link is shared.
- Deep links are a core workflow: `?sel=cable:2africa`, `?asn=7195`, `?country=BR`.
- Day and night base maps, chosen by the visitor (new visitors start in Day), and several views: flat (default), globe, perspective, Earth imagery, terrain and 3D city.
- Keyboard use matters: `/` focuses search, Escape dismisses results or the menu, and `z`, `c`, `t` and `?` zoom, copy a link, switch theme and list the shortcuts.

## Capabilities and Constraints

- Static site (plain HTML, CSS and JavaScript with MapLibre, PMTiles vector tiles and a GeoJSON fallback). No front-end framework. Strict Content Security Policy: same-origin scripts and styles only, no inline styles or external assets.
- Search covers cables, exchanges, data centers, landing stations, ASNs, organizations and countries. The "On the map now" list gives a text equivalent of what the map shows.
- Optional layers stay off by default and load only when selected.
- **Data honesty is a hard constraint.** Locations and routes are often approximate. Cable ownership is shown with evidence type and date and is not a legal register. A listed exchange connection does not imply peering or a physical path. Nothing is inferred that the sources don't say. Missing, stale or partial data is labeled as such.
- **Licensing.** TeleGeography data is CC BY-NC-SA 3.0, so piri stays non-commercial. Every source must be credited in the README, on `web/credits.html` and in the map's attribution in the same change, and the attribution must stay reachable.
- **Accounts.** Optional sign-in (invite or approval only) exists, run by a separate small service in `accounts/`. Member-only features are planned but not decided yet. Design work should leave room for them, and the map itself must stay fully usable without signing in.
- Terminology: "data center" (not facility, in visitor copy), "internet exchange" / IXP, "landing station", "subsea cable", "terrestrial fibre".

## Brand Commitments

- Name: **piri**, lowercase, after Piri Reis, the Ottoman admiral whose 1513 world map combined many sources into one chart. Tagline: "The Heart of the Internet".
- Logo: the cable-core "p" app icon (`icon.svg`, plus the PNG and favicon variants). It is new as of December 2026; keep it as drawn.
- Voice: plain, factual, specific. It says what changed and what the limits are, without marketing claims (see `CHANGELOG.md` and the About section).
- Made by Mehmet Akcin. The project overview is at https://mehmet.akcin.net/tools/piri/ and the source is at https://github.com/mhmtkcn/piri.

## Evidence on Hand

- The live product at https://piri.akcin.net/ with real counts: 715 subsea cables, 1,930 landing stations, 5,305 data centers, 1,167 internet exchanges and 144 African fibre networks (current snapshot; counts change weekly, so read `data/meta.json` rather than hard-coding them).
- `llms.txt`, `README.md`, `CHANGELOG.md`, `web/credits.html`, the in-app About section, `og.png` and the story post at https://mehmet.akcin.net/blog/piri-internet-infrastructure-map/.
- None on hand: testimonials, usage numbers, press quotes or performance benchmarks. Do not invent any.

## Product Principles

1. **Map first.** The map is the product. Controls help you reach it and then get out of the way, on desktop and on phones.
2. **Truth over polish.** Show what the sources say, with their limits, dates and gaps, and never imply more certainty than the data has.
3. **Expert speed, newcomer welcome.** Optimize for someone who knows what an ASN is, and keep plain words and a text equivalent of the map for everyone else.
4. **Open by default.** No account to read the map, a link for every view, credits for every source.
5. **Light to load.** Optional layers stay off until asked for, and nothing loads from third parties in the visitor's browser beyond the base map.

## Accessibility & Inclusion

- WCAG 2.2 AA: text contrast at least 4.5:1 (3:1 for large text) in both Day and Night themes, and a visible focus ring on every control.
- Pointer targets at least 24px, 44px touch targets on phones, and 16px inputs on phones to avoid zoom.
- Full keyboard path with a skip link to search. The "On the map now" list is the text equivalent of the map. Map symbols differ by shape as well as color.
- Respect `prefers-reduced-motion`. New visitors start in Day whatever their system setting (chosen in v1.1.4); the browser bar colour follows the theme in use. English only today (`lang="en"`).
