# Changelog

What changed in each piri release, newest first. Dates are UTC. Data credits for every source are in the [README](README.md#data-credits) and on the site at [/web/credits.html](https://piri.akcin.net/web/credits.html).

## v1.4.4 (2027-01-02)

Fixes from another design and accessibility review.

- **Tablets show the faults.** With the menu open on a tablet, "Show only these" left the map over Africa. It now moves to the open faults.
- **Broken links explain themselves.** When a link points to something that isn't on the map, the explanation is no longer hidden behind search results.
- **Filters stay.** Cable and data center filters are kept when you reload and are part of the link you share. A bar on the map says how much is being shown and clears them.
- **Clearer fault lists.** The count says when a cable is likely fixed, the key explains the grey marker, and a cable with several faults shows where each one is and which records haven't been updated lately.
- **A selected cable stands out in Day.** The other cables fade further back.
- **Keyboard and screen readers.** Picking a search result moves you to its card, and closing the card brings you back. Shortcuts keep working after you use a checkbox. Search results and the faults-only view are announced.
- **Phones and tablets.** Rows, buttons and links are easier to tap on tablets, and selected cables are framed below the faults button, which takes less room at very large text sizes.
- **Smaller fixes.** "3D city" asks which city to show. The Owner filter says how many cables have a known owner. Data center filters use plainer words. Get updates links straight to what's new.

## v1.4.3 (2027-01-02)

- **Get updates.** A new section at the end of the menu links to a feed of piri releases and to the page that explains what each one changed. An email list is planned.

## v1.4.2 (2027-01-02)

A design and accessibility pass, mostly over cable faults.

- **The right name on every fault.** Pointing at a fault marker could show the name of a different cable running underneath. It now names the cable with the fault and its state.
- **How fresh each record is.** A fault's card shows when its record was last updated, and both the card and the list say so when nobody has updated it for more than 30 days.
- **Honest positions.** Any marker that is only approximate now has a dashed edge, not just those with no published position. Nearby faults share one marker, and when two sit at the same place it asks which one you want.
- **Is my cable affected?** A cable without a fault now says so, with the date of the last check. Search results show faults, and country pages count the cables with one and can list them.
- **Red means a fault.** Cables whose own colour was red are now drawn in violet. Faults also follow the cable filters, and step back when you highlight a country or network they don't belong to.
- **The button on the map says more.** It shows how many faults have a repair booked, tells you when none are in view, and has a Copy link button in the faults-only view. Esc leaves that view.
- **Shorter lists and cards.** The menu lists three faulted cables first, with the rest one click away. A cable with several faults opens on one and folds the others. "Likely fixed" has its own wording and no longer shows a tick.
- **Keyboard, screen readers and large text.** Opening a fault moves you to its card, and closing it takes you back. Moving the map keeps your place. New skip links go to the faults and the map, opened cards are announced, and the menu no longer scrolls sideways at 200% text.
- **Smaller fixes.** The browser tab names what you're looking at. The globe fills the screen. Searching a cable's short name ("SJC2") lists the cable first. If faults can't be loaded there is a Try again button, and a shared faults link explains what happened.

## v1.4.1 (2027-01-02)

- **Cable faults refresh every 30 minutes.** The live site now fetches them together with earthquakes and natural events, instead of several times a day. If the source can't be reached, the last good list stays up and the menu shows when it was last checked.

## v1.4.0 (2027-01-02)

- **Cable faults on the map.** Subsea cables with a reported fault now stand out: solid red when no repair is booked, dashed amber once a repair is planned or under way. A pulsing marker shows where the fault is, and a shaded circle shows how approximate that position is. When the position was never published, the marker sits at the landing station the report names (or on the middle of the route), has a dashed edge, and the card says so.
- **See only the faults.** The button at the top of the map shows how many faults are open and fades everything else. The view has its own link: [piri.akcin.net/?outages=1](https://piri.akcin.net/?outages=1).
- **A Cable faults list** opens the menu, with how long each fault has been open, the expected repair date and what was fixed in the last 60 days. A faulted cable's card starts with the fault, its dates and a link to the sources.
- **Where it comes from.** Records are from [Submarine Cable Status](https://submarinecablestatus.com) (CC BY 4.0), where a person checks each one against its source. piri copies them several times a day and shows when it last checked. Only publicly reported faults are listed, so some will be missing.

## v1.3.1 (2027-01-02)

- **Country profiles read properly again.** Outside Africa, the stats table in 1.3.0 squeezed its labels until they overlapped the numbers. It now says "None mapped" for terrestrial routes, with the note that fibre is mapped in Africa only in the text below.
- **Esc closes only the dialog.** Pressing Esc in the shortcuts or sign-in dialog no longer also closes the card behind it.
- **The selected exchange stands out.** Its ring is now stronger than the light rings on its data centers.
- **Phones.** The menu bar shows the piri name and search only once the header has scrolled out of view. The button on first load reads "Search & explore". A shared network link keeps the profile right under the bar while data loads. The minimize and Sign in buttons are 44 pixels wide.
- **Satellites are visible in Day**, with a colour key for the constellations under the Constellation menu.
- **Smaller fixes.** Landslides have their own colour, apart from exchanges and other events. A link to a network or organization that isn't in the snapshot says so instead of showing zeros. The search box hint meets contrast guidelines in Night. The shortcuts dialog's close button sits beside its title. Satellite filters say "All countries" and "hardware type". Long names in search results break evenly. Menu sections sit on a soft tint instead of a second set of borders, and footer buttons are easier to click. The data credits tables have a little room inside their frame.

## v1.3.0 (2027-01-02)

- **Highlights no longer get in the way.** After looking at a country or network, picking something unrelated used to leave that highlight on and grey out what you just picked. Now the highlight clears when you pick something outside it. Markers outside a highlight keep their shapes, and a selected data center has a clearer ring.
- **Network links open on the profile.** On a phone, a shared link to a network now shows its profile at the top of the menu, with the country picker below. The menu's top bar shows the piri name, a handle and a search button. Zoom to keeps the whole footprint clear of the bar at the top.
- **Search puts companies first when the name matches.** Typing "Equinix" lists the company and its networks right after countries, instead of near the bottom. Results use the window's height, and the "all networks and companies" row only shows when there are some.
- **Fewer repeated buttons.** Zoom to and Clear now live in the footprint bar only, and the "Explore networks, companies & countries" button is gone (search does the same). Network profiles open on their data centers instead of a list of one network.
- **Tidier lists and tabs.** Lists in profiles are plain rows that scroll with the menu, with Previous and Next below them, shown only when there is more than one page. Tabs look like one control, and the chosen one is filled in.
- **Calmer map.** Turning on satellites no longer buries the map at world zoom: dots are smaller and fainter until you zoom in. Landing stations are smaller at world zoom. Picking a cable fades the others. The cable legend shows several colours, because each cable has its own.
- **Map controls fit the theme and the finger.** Zoom buttons and the attribution follow Night, and are 44 pixels on touch screens.
- **Keyboard shortcuts.** Press ? for the list: / search, z zoom to, c copy link, t switch Day and Night, Esc close. "Reset map" in the footer clears everything in one go.
- **Kinder dead ends.** The page-not-found page has the piri logo, a Search the map button and example links. A note about a broken link can be closed, and opens matching search results. The account form says which field needs attention in its own words.
- **Clearer words.** Country profiles say "Cables landing or listed here" and "Highlighted on the map", and say terrestrial fibre is mapped in Africa only instead of showing 0. Satellite filters say "Hardware type" and "Owner country". The search box drops its keyboard hint on touch screens, and the footer keeps the version and Changelog on one line.
- **Sign-in fix.** Visitors who aren't signed in no longer cause an error in the browser console.

## v1.2.1 (2027-01-02)

- **Buttons and boxes are easier to see.** The outlines of buttons, search boxes and menus were so faint they were hard to make out, in both Day and Night. They are now clearly visible, meeting the contrast accessibility guidelines ask for.
- **A calmer header.** Refresh has moved to the footer as "Reload data", next to the date of the data it reloads. Sign in has moved to the footer too, and now says that the map works without an account. The earthquake and satellite status line no longer makes the pinned header grow.
- **Clearer account form.** Asking for access says "Send request", and only says "Create account" once an invite code is entered.
- **Network and country profiles show which list is open.** Networks, Data centers, Exchanges and Cables now work as tabs, with the open one highlighted, set apart from Zoom.
- **Shorter cable cards.** The separate list of countries is gone when the landing stations below already list them by country.
- **Small fixes.** Hazard options are in order (last 24 hours, 3 days, 7 days; M2.5+, M4.5+, M6+). The phone's browser bar matches the theme in use. Short lines no longer leave a single word on a line of its own.

## v1.2.0 (2027-01-02)

- **Search finds countries.** Type "Brazil" or "BR" and the country comes first; Enter opens its data centers, exchanges and cables. Results are now grouped by type (countries, cables, data centers, exchanges, landing stations, fibre) with five per group and a "Show more" row. Rows with the same name, like several fibre routes from one operator, show the route or city that tells them apart.
- **One search box.** The separate ASN box under Networks & countries is gone; the main search covers AS numbers, companies and countries. "Networks and companies matching …" still opens the full list there. When nothing matches, search suggests what to try instead of a dead end, and the box clears once you pick something.
- **Broken links explain themselves.** A shared link to something that isn't in the current snapshot now says so, and starts a search for it, instead of quietly showing the world map.
- **Better on phones.** Picking something lowers the menu so more of the map stays in view, and a handle at the top raises or lowers it. The network name in the footprint bar is no longer cut off, and links inside cards are easier to tap.
- **Clearer words.** Visitor text says "data centers" and "internet exchanges" everywhere, instead of a mix of "facilities", "IXPs" and "exchanges". About piri has a short glossary (landing station, ASN, ready for service and more), and the layer list says its counts are for the whole snapshot.
- **No error for signed-out visitors.** The sign-in check answered "not signed in" with an error code that showed in the browser console. It now answers normally.

## v1.1.7 (2027-01-01)

- **Updates reach the map within minutes.** New code now goes live by itself shortly after its checks pass on GitHub, instead of waiting for one of two daily updates. If the new version doesn't work on the live site, the previous one is put back. Builds also run in a more restricted account on the server.
- **Corrected docs.** The machine-readable summary said earthquakes and natural events reach the map twice a day. It's every 30 minutes, as it has been since v1.0.9.

## v1.1.6 (2027-01-01)

- **The map views work with Population density on.** With that layer ticked, Globe, Perspective, Earth imagery, Terrain and 3D city could do nothing when clicked. The population data has no map tile where nobody lives, such as the Arctic, and the map kept waiting for those tiles. Empty areas now load as empty, and the view buttons no longer wait for every tile to arrive. Earthquakes, natural events and satellites used the same wait, so they are fixed too.

## v1.1.5 (2026-12-21)

- **piri keeps working when something it depends on fails.** If the base map can't load (offline, blocked or the provider is down), cables, sites and search now load on a plain background with a note, instead of waiting forever. If the browser has no WebGL, the menu says why the map can't start. A blocked or unreadable saved theme opens Day.
- **Cleaner shared links.** Link values that can't be used, like a country or network number that isn't valid, are dropped from the address. The search box accepts up to 200 characters.

## v1.1.4 (2026-12-20)

- **piri opens in Day and Flat.** New visitors now see the light theme and the flat map, sized so the whole world fits across the window. Your own choice of Day or Night, and of view, still wins once you have made one.

## v1.1.3 (2026-12-20)

- **A new logo.** piri has a new icon: a "p" whose ring is a cable core. It appears in the menu, the browser tab and when the site is shared or added to a home screen. At night the logo now has a thin outline so it doesn't vanish into the dark menu.
- **Selected buttons look the same everywhere.** Day and Night, the map views (Globe, Flat and the rest) and the "On the map now" tabs each showed the selected choice differently. They now share one look: teal outline, teal text and a light tint.
- **Small fixes.** On a phone the minimize button on the bottom sheet points down instead of left. Checkboxes, the text cursor and highlighted text use piri's teal instead of the browser's blue. With large text, the hidden "Skip to search" link no longer peeks out at the top of the screen.

## v1.1.2 (2026-12-19)

- **Nobody can lock you out of your account.** Eight wrong passwords for a username, sent from anywhere, used to block sign-in for that username for 15 minutes, even with the right password from your own browser. Now a browser you have signed in from before keeps its own limit, so attempts from elsewhere can't block it.
- **Sign-in stays responsive under a flood.** When many sign-ins arrive at once, the extra ones now get a quick "busy, try again" answer instead of waiting in line, and IPv6 addresses count by network for the sign-in limits, so one network can't get around them by changing addresses.
- **Tile checks run again.** Since v1.0.14 the automatic check of the map tiles failed, because it looked for an ID that the smaller catalog no longer carries. It now checks for the ID where it lives.

## v1.1.1 (2026-12-19)

- **The network profile stays in view.** If you had picked a site and the "On the map now" list was open, opening a network could push its profile out of sight. The list grows as the map moves to the network's footprint. The Networks section now moves to the top of the menu and stays there while the map settles.
- **Flat stays flat.** Picking Flat right after the page loaded could be undone a moment later by the opening globe view. Switching Day or Night while a view change was still settling could do the same. The view you pick now wins.

## v1.1.0 (2026-12-19)

- **No leftover selection.** Opening a network, organization or country used to keep the data center you had picked before: its ring stayed on the map and it stayed in the link, even after you pressed Clear. Now the new view replaces it, and Clear leaves a clean link and an empty search box.
- **The globe stays a globe.** The map used to open flat and turn into a globe a moment later, and switching between Day and Night could drop it back to a flat map. It now opens in your view and keeps it through theme switches. Flat stays flat too.
- **Clearer counts for a network.** A network's panel said "Mapped highlights 66" next to 50 facilities and 25 exchanges, which didn't add up. It now says "Sites on the map: 66 of 75" and explains that 9 reported sites have no map coordinates in this snapshot. The gold hexagon key only appears for organizations that list their own sites.
- **Population shading fades as you zoom in.** The 1 km population grid was as strong at street level as at country level, which hid streets and markers in big cities. It now fades from about country zoom to street zoom.
- **Scale bar.** The scale label no longer gets cut off at the edge of the screen ("1000 kr"). It is hidden while you look at the whole globe, where one bar can't give a true distance, and comes back as you zoom in.
- **Missing basemap icons.** The base map asked for two icons it doesn't include ("circle-11" and "wood-pattern"), which showed warnings in the browser console. piri now supplies simple stand-ins.
- **Lists come into view.** Choosing Facilities, Exchanges or Networks for a network now scrolls the list into view instead of opening it below the fold.
- **South American Crossing owner.** SAC now lists Cirion Technologies as its reported owner, from Cirion's November 2024 announcement.

## v1.0.16 (2026-12-19)

- **Back and Forward work again.** Opening a network, organization, country or selection now adds a step to your browser history, so the Back button returns to what you were looking at before, keeping the map where you left it.
- **Network search stays in sync.** Looking up a network no longer leaves an old result or an old country choice in the Networks panel. Typing an AS number with leading zeros, such as AS015169, now finds the network, and the arrow keys keep their place when a network suggestion appears in the search list.
- **Same accents everywhere.** Network names are matched with the same rules as the main search, so letters like ø and ł match their plain forms in both.
- **Project overview link.** The README and llms.txt now link to the project overview on the maintainer's site.

## v1.0.15 (2026-12-18)

- **Search, counts and filters are ready sooner.** They used to wait until the background map had finished loading, even when their data was already there. Now they start as soon as the records arrive. On a slow connection that is a few seconds earlier.

## v1.0.14 (2026-12-18)

- **Cables and sites appear much sooner.** They used to be drawn only after the background map had finished loading and a large catalog file had arrived. Now they are drawn as soon as the map style is ready, straight from the map tiles, while the catalog downloads alongside. Names, counts, search and filters fill in when the catalog arrives, as before.
- **A smaller catalog.** The catalog that feeds search, counts and filters no longer carries an internal ID for every record, which the browser never read. That makes the download about 40% smaller. The IDs are still in each record's detail file and in the canonical data files.
- **Slow connections get more time.** The catalog download now has 20 seconds instead of 10 before the map switches to the larger fallback files.

## v1.0.13 (2026-12-18)

- **Population density.** A new option in Map views shades the land by people per km², from the European Commission's GHSL 2025 estimate. It sits under the cables, data centers and exchanges, and city names stay readable on top. Night and Day each have their own colours, and a scale shows what they mean. The grid is built on the server from the 1 km GHSL data into map tiles, so nothing leaves piri.akcin.net. The option only appears once that build has run.
- **Optional sign-in.** piri now has accounts, for features that will need one later. Nothing on the map needs an account today. You get an account with an invite code, or by asking for access and waiting for approval. piri keeps only the username, a password hash and sign-in dates; there are no email addresses. The sign-in service is a small program in `accounts/`, written in Go with no outside libraries, and it runs on the same server. Setup and admin commands are in [docs/accounts.md](docs/accounts.md).
- **Security checks for the new code.** The weekly audit now also runs `govulncheck` on the sign-in service and `pip-audit` on the population build's Python packages.

## v1.0.12 (2026-12-17)

- **Security update: MapLibre GL JS 5.6.0 to 5.24.2.** Version 5.6.0 has a published critical advisory (CVE-2026-85061, GHSA-jrc7-96c5-q579): its HTML sanitizer could let a crafted map attribution run script. On piri the risk was low. Every attribution is our own fixed text plus the OpenFreeMap basemap's, and the site's Content Security Policy already blocks inline event handlers, which the attack needs. 5.24.2 is the patched release in the same major version, so no code changes were needed.
- **Weekly security audit.** A new workflow audits the bundled MapLibre and the pinned PMTiles version every Monday, and whenever either changes, plus the Python requirements. It fails on any high or critical advisory. These libraries are vendored, so Dependabot can't see them.

## v1.0.11 (2026-12-16)

- **Right counts from the first moment.** "On the map now" was sometimes counted while the map was still flat, just before it became a globe, and kept the wrong numbers until you moved the map. It is now counted again when the map changes shape.

## v1.0.10 (2026-12-16)

- **The list counts every cable on screen.** On the globe, "On the map now" missed most cables at some zoom levels: in one view of Africa it listed 58 of 351. It now checks each route against what is really on screen.
- **Selections always show.** Picking a cable, site or route from search draws it on the map even when its layer is switched off.
- **Cable filters apply to country highlights.** Choosing a country and then a year, owner or other cable filter now shows only the cables that match both.
- **Cards stay open.** Changing a cable filter used to close any open card. Now it closes only the card of a cable that no longer matches.
- **Country names in the data center filter.** It lists "Germany" instead of "DE", like the cable filter.
- **Satellite and hazard pop-ups.** The pointer now shows that these dots can be clicked. A pop-up closes when its dot is switched off or filtered out, and follows its satellite as it moves.
- **Earthquakes without a reported depth** say "depth not reported" instead of "null km".

## v1.0.9 (2026-12-16)

- **Fresher earthquakes and natural events.** piri's own server now fetches them from USGS and NASA EONET every 30 minutes. Before, they came through a scheduled GitHub job that often ran only once or twice a day, so they could be many hours old. If one source is down, the other still updates and the last good data stays on the map.

## v1.0.8 (2026-12-16)

- **Satellites show up again.** Satellites were hidden whenever the position file was more than three hours old, and the scheduled job that refreshes it often runs only once or twice a day, so the layer was empty most of the time. The file now carries each satellite's orbit, and your browser works out where it is, updating about once a minute. The estimate typically lands within about 10 km of SGP4, the standard model. Orbits older than three days are still hidden.
- **Galileo, GLONASS and newer NavIC satellites** now have their own entries in the constellation filter. They were counted under "Other catalogued satellites". Planet's Pelican satellites are now listed with Planet.
- **Accents don't matter in search.** "dusseldorf" and "Düsseldorf" now find the same places, as do "sao paulo" and "São Paulo".
- **Switching off Subsea cables hides all of them.** Cables highlighted by a country dashboard used to stay on the map.
- **Leaving a 3D city.** Choosing Globe or Earth imagery after a 3D city now zooms back out, instead of staying at street level. You can also pick the same metro twice in a row.
- **Clearer hazard counts.** "114 visible" counted events all over the world, so it now says "114 worldwide".
- **New tests** for satellite positions, constellation names, accents, layer switches and leaving a 3D city.

## v1.0.7 (2026-12-14)

- **Changelog link.** The menu footer now links to this changelog on GitHub, next to the version and build date. Search engines see it too, as the app's release notes.

## v1.0.6 (2026-12-14)

- **A clearer Day map.** On the light map, cables now have a thin dark outline, so pale cable colours stand out against both land and sea. Terrestrial fibre is a deeper orange, the default cable colour is a deeper teal, and a selected cable or site is drawn in dark ink instead of white, which disappeared over land. Night mode looks the same as before. The legend swatches change with the map.
- **Drawn icons.** Day, Night, Refresh, the menu button, minimize, the section arrows, Close and the external-link arrow are now small drawn icons. They look the same on every system. Before, they were text characters that changed size and weight between macOS, Windows and Android. Globe, Flat and Perspective are plain text buttons, like the other map views.
- **Quieter for screen readers.** Menu sections are read by their title alone (before, "›" was read first), the Perspective button no longer reads out its symbol, and the Explore button's name now starts with "Explore", so voice control can find it.
- **Detail card title first.** The type ("Subsea cable", "Data center") now sits under the name as a normal line, instead of a small uppercase label above it.
- **Text follows your browser's text size.** Type is set in rem, so a larger default font size in the browser makes piri's text larger too. Search result labels are now 12 px (they were 11).
- **Links show the same focus ring as buttons** when you move through the page with the keyboard.
- **New browser test** for control names, the Day and Night map colours, the 12 px minimum, text scaling and link focus.

## v1.0.5 (2026-12-14)

- **Better on phones.** Checked on an emulated iPhone with touch. A shared or selected item now opens with its card at the top of the bottom sheet (before, only its title showed under the menu header). The menu header scrolls away with the content instead of taking most of the sheet. Selections are framed in the part of the map above the sheet, not behind it. The map scale and attribution sit above the open sheet instead of on top of it, and the card's close button is a full 44 px target. Swiping the sheet scrolls it without moving the map, and the search box stays visible above the keyboard.
- **Steady menu.** When the "Infrastructure ready" note disappears, whatever you scrolled to stays where it is.
- **Readable in Night mode.** The "Skip to search" link (1.9:1) and the map attribution text (1.1:1) now meet WCAG AA contrast. The map scale uses 12 px text.
- **Credits and 404 pages match the site.** Both use piri's colours and type, follow your device's light or dark setting, keep lines to a comfortable length, and the credits tables scroll inside their own box on phones.
- **One set of colours.** The map, the markers and the legend swatches all read their colours from the same CSS tokens, and a test fails if the two ever drift apart.
- **Shorter search description** (156 characters), so search results show it whole.
- **New browser test** for the phone layout, gestures and contrast, run on every pull request.

## v1.0.4 (2026-12-14)

- **Accurate "On the map now" counts.** Cables and fibre routes are listed only when the map actually draws part of them in the current view. Before, a long cable counted whenever its bounding box covered the view, so a London view listed 34 cables when only about a dozen pass through. The list now recounts once the map has finished drawing.
- **No empty list tabs.** Types with nothing in view, such as "Fibre routes 0", are no longer shown. If the type you picked has nothing in view, the list shows the next one and goes back to your pick when it has results again.
- **Cleaner for screen readers.** The symbols on the Day, Night, Refresh, Globe, Flat and minimize buttons are no longer read aloud. Each menu section title is now a heading, so you can jump between sections.
- **Menu first.** Pressing Tab now reaches the menu before the map's zoom controls.
- **A real "page not found".** A mistyped address shows a short page with links back to the map, instead of a blank page.
- **Web app manifest** is now served with its proper type (`application/manifest+json`).

## v1.0.3 (2026-12-14)

- **The map as a list.** A new **On the map now** section lists the cables, landing stations, data centers, exchanges and fibre routes in the current view. It follows the layers you have on and your filters, pages through 25 at a time, and selects a feature when you click it. A one-line summary ("In this view: 312 cables, 120 landing stations…") is always kept up to date and is what screen readers hear for the map.
- **Network links open properly.** A link with `?asn=`, `?org=` or `?country=` now draws its highlights when the page opens. In v1.0.1 the bar appeared but the sites stayed hidden until you searched again.
- **Highlights keep their shape.** In network and country views, data centers stay squares, exchanges diamonds and organization-listed sites hexagons, so colour is never the only cue.
- **Search works with screen readers.** Suggestions are announced as a list, and moving through them with the arrow keys reads the current one.
- **Filter results are announced.** After a filter change, screen readers hear the new count, for example "312 of 715 cable systems shown."
- **Skip to search.** The first Tab on the page offers a **Skip to search** link that opens the menu and puts you in the search box.
- **Better on phones.** The search box and menus use 16 px text, so iPhones no longer zoom the page when you tap them. Buttons are at least 44 px tall on touch screens, and taps respond without the browser's short delay.

## v1.0.2 (2026-12-14)

- **No more filters that can't match.** Data center status, facility type and location precision, the cable status filter, and the Operating, Future sites, In service and Future cables buttons are hidden while no record in the data reports those values. Each comes back by itself once a source starts reporting it. "Needs review" stays, because some records qualify.
- **A clearer world view.** When zoomed out, data centers and exchanges that would overlap are hidden, with the busiest sites shown first, so cables and place names stay readable. Every site appears from zoom 4.
- **Easier to read.** Section notes, counts, tags, detail labels and the credits line are now at least 12 px (up from 10–11 px).
- **Hazard colours that match the map.** The natural-hazard filters use small colour swatches matching the map instead of emoji, which looked different on every system and were read aloud by screen readers.
- **Easier to tap on phones.** Layer rows are 44 px tall on small screens.
- **Add to home screen.** A web app manifest lets phones install piri with its name, icon and colours.

## v1.0.1 (2026-12-14)

- **Share what you find.** Selecting a cable, landing station, data center, exchange or fibre route now puts it in the address (for example `?sel=cable:2africa`). So do a network footprint (`?asn=7195`, `?org=…`) and a country view (`?country=BR`). Open the link and piri shows the same thing, from the sender's map position when the link includes one. Every detail card and the network/country bar have a **Copy link** button.
- **Detail cards that connect the map.**
  - Each card opens with **Zoom to**, **Copy link** and a link to the source record (TeleGeography or PeeringDB).
  - A cable's landing stations are links, grouped by country.
  - A landing station lists the data centers and exchanges within 50 km, with distances. A data center lists the nearest landing stations and exchanges. These are straight-line distances between mapped points, not confirmed connections.
  - Fields are stacked so values no longer wrap into narrow columns, long lists fold behind **Show all**, and a status the source doesn't report is left out instead of showing as "Unknown".
- **A calmer world view.** At world zoom, data centers and exchanges are fainter and smaller, so the cables are easier to see. They come into full view as you zoom in. The opening globe is sized to your screen.
- **Infrastructure first.** The menu now goes: infrastructure layers, networks and countries, cable filters, data center filters, then map views, satellites and hazards.
- **Networks while you type.** Typing an AS number shows the network straight away; typing a name offers up to three matching networks or organizations above the infrastructure results.
- **Network and country views.**
  - Highlights use the same colours as the legend: blue for data centers, violet for exchanges, gold for organization-listed sites.
  - A selected cable, landing or site stays bright while everything else is dimmed.
  - A country view lights up its cables and zooms to the country without pressing Fit.
- **Small fixes.** Escape closes an open card before it closes the menu. The search box shows the `/` shortcut. Lists say "1 result" instead of "1 results".
- **Plainer wording.** The menu sections are now "Networks & countries" and "Natural hazards". The About text, status messages and map notes use plain language in place of terms like "subpoints" and "retry after collection". `llms.txt` describes post-quantum TLS the same careful way the site does, instead of calling piri post-quantum ready.

## v1.0.0 (2026-12-13)

- **First stable release.** Explore subsea cables and landing stations, data centers, internet exchanges, and African terrestrial fibre. Search by ASN, organization or country to see how networks connect.
- **Satellite visibility.** Filter estimated satellite positions by constellation and inspect the catalog ID, operator and hardware of a selected satellite where available.
- **Production checks.** The read-only acceptance workflow checks the deployed build, country coverage, tile delivery, source freshness and browser interactions, including a click on a non-Starlink satellite.
- **Data freshness.** PeeringDB was manually verified for this release. Its automated freshness status remains unknown until a successful refresh records a timestamp.

## v0.15.0 (2026-12-13)

- **Countries you can trust.** Every data center, exchange, landing station and fibre route now carries a standard country code, matched from the source's own country label against a reviewed list, never guessed from a city name or position. A cable's countries come from the landing stations it actually connects. The cable country filter and the country dashboard show full country names, and searching a country name finds its cables. The detail panel shows both the countries the source reports and the countries of linked landings.
- **Pacific cables zoom properly.** Routes that cross the date line now zoom to the Pacific instead of to nearly the whole world.
- **Health check covers world data.** The external health check also inspects the live earthquake, event and satellite snapshots (age, geometry and how many satellites of each kind).
- **Clearer wording on licences and security.** The README and credits page now separate how often data is collected from how often it is published, say that each source keeps its own terms, and describe post-quantum TLS as something to verify rather than assume.

## v0.14.0 (2026-12-13)

- **Map views come first.** Globe, Flat, Perspective and the other views now sit at the top of the menu, open by default, in a compact three-column grid (larger buttons on phones). Fold them away and piri remembers.
- **Satellites keep their last good snapshot.** If a refresh fails or an older or smaller satellite snapshot arrives, the map keeps showing the newer one and says the refresh failed.
- **Safer detail panels.** Counts such as networks, exchanges and carriers are shown only when they are plain numbers.
- **Data-only updates keep the site readable.** A fix to the new data-only publisher keeps the site's folder permissions, so the web server can always read an update. The first data-only update on piri.akcin.net went live with it, bringing in newer earthquake and event data without rebuilding the site.
- The README now advises testing each release in a staging setup before production use, and checking data against the original sources and their terms.

## v0.13.0 (2026-12-13)

- **Fresher data without a rebuild.** piri can now publish fresh world events, the network catalogue or the core infrastructure data without rebuilding the site, check every file before it goes live, and swap back if the live check fails. A full deploy now also refuses to replace newer data with older data and keeps newer or broader satellite and event snapshots. On piri.akcin.net, world events and satellites are checked for new data every 2 hours, the network catalogue twice a day and the core infrastructure daily, alongside the twice-daily full deploy.

## v0.12.0 (2026-12-13)

- **Lighter and quicker.** Searching for a network now downloads a small name index (about 1 MB compressed) instead of the full 1.6 MB network catalogue, which loads only when you open a network profile or browse a country. Map search runs in a background worker so typing stays smooth. Phones and low-memory devices use a smaller map cache and a lower drawing resolution, and slow optional downloads give up after a few seconds instead of hanging.

## v0.11.0 (2026-12-13)

- **Stable IDs for everything.** Every cable, landing station, data center, exchange and fibre route gets a permanent piri ID that doesn't change when a name or position does. Each record also keeps where its information came from and when it was retrieved. Possible duplicate data centers are flagged for review, never merged automatically.
- **Data releases with checksums (groundwork).** A new, optional workflow can package the infrastructure data as a separate release with a SHA-256 checksum for every file, plus a record of what changed and coverage by country, without committing data snapshots to the repository. It is off until switched on. Unchanged map layers are no longer rebuilt, and unchanged data files are no longer rewritten.

## v0.10.0 (2026-12-13)

- **Safer releases.** A new publisher (`scripts/publish_release.py`) builds the complete site beside the live one and swaps the two in a single atomic step, then checks the live site and swaps back if anything is wrong. It keeps older tile releases for 48 hours, so a map that is already open keeps working. piri.akcin.net publishes this way: a trial beside the live site (including a forced rollback); the server runs a reviewed root-owned copy of the publisher, and a failed tile build now leaves the live site untouched instead of falling back.
- **Sturdier start-up.** If one infrastructure layer fails to load, the others still appear and the footer names the missing one. Ownership and other extra details are now merged once when the site is built, not in your browser, so the map starts sooner and the tiles, search, details and fallback all show the same data.
- **Checks on incoming data.** A new snapshot is refused if it has duplicate IDs, broken geometry or a sudden large loss of records, and the last good one stays in place.
- **Public health file.** [`/health.json`](https://piri.akcin.net/health.json) lists the record counts, the build, the tile release and how fresh each data source is, with nothing about the server itself. Source dates appear after the next weekly data refresh; until then they read "unknown".
- **Simpler credits.** The list of sources in the menu footer is replaced by a **Data credits** link. The map's own attribution box still names every source; it starts open and folds away after five seconds (the ⓘ button opens it again). The full list is on the credits page.

## v0.9.0 (2026-12-13)

- **A menu that puts infrastructure first.** Day, Night and a new **↻ Refresh** button sit at the top. Infrastructure layers and the cable and data center filters come next, then map views, satellites and natural hazards. The layer counter and the Collapse all / Expand all buttons are gone.
- **Landing stations are turquoise anchors** instead of gold dots, so they're easier to tell apart from data centers and exchanges.
- **Room for cloud, hyperscale and AI data centers.** Facilities explicitly recorded as cloud, hyperscale or AI get a gold hexagon and their own on/off switch. piri never guesses this from the operator's name or size. No facility in today's data carries such a type yet, so the switch stays hidden until one does.
- **Aircraft and shipping density removed**, together with the weekly job that collected it and its ADSB.lol and World Bank credits. piri sticks to the internet's own infrastructure.

## v0.8.1 (2026-12-13)

- **See a network's footprint at a glance.** Pick an AS number or a company and the map zooms to every data center and exchange where it reports a presence, lights them up and dims everything else. A bar at the top of the map keeps the name, a **Fit** button and **Clear**, even with the menu folded away. Hover a highlighted site to see what it is; click it for details.
- For a company you can switch between everything its networks report and only the sites the company itself lists.
- Typing a company name in the main search now offers **Search networks & companies** under the infrastructure results.


## v0.8.0 (2026-12-13)

- **Look up a network.** Type an AS number (like `AS7195`) or a company name such as Cloudflare or Google, in the main search or the new **Networks & country intelligence** section. You see where the network reports a presence: data centers and exchanges, highlighted on the map, in lists you can filter and page through, with a link to its organization.
- **Who's at this exchange?** Open any internet exchange and choose **Browse reported IXP members** to list its member networks, one entry per AS number.
- **Country profiles.** Pick a country to see its mapped data centers, exchanges, cables and African fibre routes, plus how many networks report a presence there. Cables are counted when one of their landing stations is in the country, since the cable records themselves list no countries.
- **Where the data comes from.** A weekly job collects public PeeringDB records (networks, organizations, facilities, exchanges and who connects where). It paces its requests and checks each download, so a broken one can't replace a good one. No contact details or IP addresses are collected, and the browser loads this catalogue only when you use it. It shows reported presence, not traffic routes or business relationships.
- A site with no map coordinates now shows a note in the menu instead of a pop-up alert.
- The live site now updates twice a day (06:05 and 18:05 UTC) instead of every 30 minutes. Earth events are still collected every 30 minutes and appear at the next update.
- Credits: PeeringDB is now credited for networks, organizations and exchange members too, on the credits page, in the README and in `llms.txt`.

## v0.7.1 (2026-12-13)

- **Deploys say so when the tiles aren't live.** After copying the site, the deploy now checks piri.akcin.net itself: the tile manifest, the catalogue, a byte-range request on each of the five tile files, and the PMTiles library. It also confirms the live tiles match the data that was just deployed. If anything is off, or the tile build failed, it prints a clear banner and exits with an error. Visitors still get the full data files, as before, so nothing breaks for them. Set `PIRI_TILES_STRICT=0` to only warn.
- **No more delivery jargon in the menu.** The "Vector tiles / GeoJSON compatibility mode" line is gone. Hover over the version number in the footer to see which mode the map is using.
- **More map on phones.** On a first visit from a phone, the menu starts folded away so you see the map, with **☰ Explore** to open it. After that, piri remembers what you chose. Selecting something, searching with `/`, or a loading error still opens the menu.

## v0.7.0 (2026-12-13)

- **Groundwork for loading the map in pieces.** piri can now cut each infrastructure layer into vector tiles (PMTiles, built with tippecanoe), so your browser fetches only the area you're looking at. Search and filters use a small catalogue, and the full record for something loads only when you click it. If the tiles are missing or the server can't serve them properly, piri quietly falls back to the full data files, and the menu says which mode it's in.
- **Switched on at piri.akcin.net the same day.** The server now rebuilds the tiles on every deploy where the data has changed (in about 8 seconds), keeps only the newest releases, and goes back to the full data files if a build ever fails. A first visit now downloads about 800 KB in all, including the base map, and no full GeoJSON files. Add `?tiles=0` to the address to force the old mode.
- **Satellites fixed.** The collector now fetches the whole active catalogue instead of Starlink alone, refuses a download that has lost most of its coverage, and keeps GCAT metadata it has already collected (10,518 of the 11,154 Starlink satellites now show operator and hardware). The full catalogue appears with the next scheduled refresh.
- Data bot pushes now rebase and retry instead of failing when main moves on.

## v0.6.7 (2026-12-13)

- **More room for the map.** Hide the menu with ‹ and the map fills the screen; bring it back with **☰ Explore**. On phones the menu is a compact drawer at the bottom.
- **A tidier menu.** Search sits at the top, and the controls are grouped into sections (map view, infrastructure, Earth events, satellites, air and sea traffic, filters) that you can fold away. piri remembers which ones you left open, and each shows how many layers or filters are on. Whatever you click opens at the top of the menu.
- **Keyboard shortcuts.** Press `/` to search; Escape closes search results or the menu.
- **Faster.** Search waits until you pause typing, the map draws from leaner copies of the data, and optional layers update separately, so nothing redraws that hasn't changed. The full data is still used for the details panel and downloads.
- No more pop-up alert if the data fails to load: the menu says so instead.
- Automated browser tests (desktop and mobile Chromium) check the menu on every change.

## v0.6.6 (2026-12-13)

- **Markers you can tell apart.** Data centers are blue squares, internet exchanges violet diamonds, earthquakes red seismic-wave icons, and landing stations stay gold circles. They're outlined for contrast, drawn locally, and the legend matches.
- **One satellite layer.** Pick a constellation (Starlink, OneWeb, Amazon Kuiper, Iridium, Globalstar and more), then filter by operator, hardware type, country, launch year, altitude or name. The whole active catalogue is now collected by default, still at most once every two hours.
- **Satellite metadata from GCAT** (Jonathan McDowell, CC BY 4.0), refreshed weekly and matched only by exact catalogue number; anything unmatched stays "Unknown".
- **Historical aircraft and shipping density**, imported automatically as one-degree grids, with no identities or individual positions. Aircraft come from the ADSB.lol archive (ODbL 1.0), shipping from the World Bank/IMF density data (CC BY 4.0).
- Credits for GCAT, ADSB.lol and the World Bank in the credits page table, the README and `llms.txt`; share image redrawn with the new marker colours.

## v0.6.5 (2026-12-13)

- **Owners for 40 cables, up from 12.** Nine more operator disclosures (21 in all), plus a weekly refresh of ownership from Wikidata (CC0), matched only by exact Submarine Cable Map ID.
- Where both exist, the dated operator disclosure wins over Wikidata, which fills the gaps (for example, Seabras-1 keeps both of its disclosed owners).
- Starlink position estimates are now collected by default, at most once every two hours (the cooldown survives failed requests). The layer itself stays off until you switch it on; set `PIRI_APPROVED_STARLINK=0` to stop collecting.
- Credits: Wikidata added to the credits page, README and `llms.txt`.
- Data files are revalidated on every visit, so returning visitors never see a mix of fresh and cached snapshots after a deploy.

## v0.6.4 (2026-12-13)

- **Clearer Earth & space status.** Each optional layer says whether its snapshot is missing, stale, empty or failed, and a Retry button reloads the selected layers.
- World overlay snapshots seed as soon as the workflow changes are merged, and the satellite collector enforces its own two-hour minimum instead of relying on the clock.
- Explicit public deployment allowlist, no symlink publication, and documented realistic anti-scraping policy (`docs/data-protection.md`).
- Build-time gzip sidecars for allowlisted static application and infrastructure assets, plus a startup payload budget enforced by CI.
- Manual deployed delivery check for actual compression, cache headers and transfer size. Vector-tile migration and browser performance measurements remain separate work.
- `robots.txt` asks crawlers to skip `/data/`; `/vendor/` stays crawlable so search engines can render the map.
- A test keeps the version in `index.html` structured data and `llms.txt` in step with `VERSION`.

## v0.6.3 (2026-12-13)

- Optional 3D city mode with 23 metropolitan shortcuts, using existing vector building footprints and rendered heights at zoom 15+.
- Building footprints and heights are © OpenStreetMap contributors (ODbL), served through OpenFreeMap like the base map.
- **Easier to find and to cite.** A clearer title and description, link previews with a share image drawn from piri's own data, structured data (WebApplication and Dataset), an About section readable without JavaScript, `llms.txt` for AI assistants, and the credits page in the sitemap.
- No new external browser host; buildings use the existing basemap and display in both day and night modes. Approximate rendered height inspection is separate from infrastructure markers.

## v0.6.2 (2026-12-13)

- **Who owns a cable.** Cable details now show reported owners, what kind of evidence that is and its date, plus a note when the disclosure is partial or historic. The sidebar shows how many of the 715 cables have reported ownership (12 so far).
- **Curated ownership evidence** for 12 cables, from public disclosures by Google Cloud, Meta Engineering, Telxius, Seaborn Networks and Global Cloud Xchange. These are reported observations, not a legal ownership register.
- A weekly ownership snapshot from the existing TeleGeography fetch, once enabled with `PIRI_APPROVED_CABLE_METADATA=1`.

## v0.6.1 (2026-12-13)

- **Weekly infrastructure snapshots you can trust.** Each source is checked before it replaces the last good copy. Empty feeds, invalid GeoJSON, or a drop of more than 30% of records are rejected, and the previous snapshot stays. Files are written atomically.
- **Per-source freshness.** The footer shows the oldest source date and says when a layer is being kept from an earlier snapshot.
- **Earth imagery and Terrain work on the live site.** Terrain tiles that Mapterhorn doesn't have (over the poles and open ocean) are now skipped instead of failing the whole terrain install.
- **Globe on first load.** The globe view now appears without a click, and survives switching between day and night.
- **Credits everywhere.** PeeringDB, TeleGeography and AfTerFibre are credited in the map's attribution as well as the footer. The credits page was rewritten to list what the live map actually shows, with sources that are only used when enabled kept separate.

## v0.6.0 (2026-12-13)

- Infrastructure first: every Earth event, satellite and traffic layer is off by default and loads only when you switch it on.
- Filters change what's drawn without re-uploading geometry, and polling pauses in background tabs.
- Deploy installs NASA Blue Marble imagery and Mapterhorn terrain to zoom 3, served from piri.akcin.net.
- Optional satellite catalogue from CelesTrak, and import tools for historical aviation and shipping density.

## v0.5.0 (2026-12-13)

- Globe, flat and tilted perspective views on MapLibre GL JS 5.6, served from piri.akcin.net.
- Earthquakes from USGS and storms, wildfires, floods and volcanoes from NASA EONET, refreshed every 30 minutes.
- Optional Starlink position estimates and extra subsea cable details from Tristan Hotham's *The Internet's Seabed*.
- The server redeploys every 30 minutes so new observations appear on the map.

## v0.4.0 (2026-12-13)

- Day and night base maps, remembered between visits.
- Release, build date and commit shown in the footer; feedback button.
- Subsea cable filters by owner, supplier and status; optional reconciled data center records.

## Africa fibre update (2026-12-13, before version numbers)

- Terrestrial fibre across Africa from AfTerFibre: 144 routes, live ones solid and planned ones dashed.
- Click an internet exchange to draw lines to every data center it is in.
- Post-quantum hardening: MapLibre served locally and a strict Content-Security-Policy, so every connection uses X25519MLKEM768.
- Each data source refreshes independently; a failing one keeps its previous data.

## First release (2026-12-12)

- First release: subsea cables and landing stations from TeleGeography, data centers and internet exchanges from PeeringDB, with search and detail panels.
