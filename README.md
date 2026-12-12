# Hack 9300 – Team project

Our project for **Hack 9300**, the Dobrich hackathon (11–12 December, Регионална библиотека „Дора Габе“).

## Твоят Добрич / Your Dobrich

Your Dobrich pairs a civic reporting tool with a city management game and a detailed 3D map. Residents can report and support local issues and look up real places. In **Mayor mode**, you manage the budget, choose repairs and respond to events over a 12-week term.

- **Main menu**: start a 12-week Mayor term or explore as a resident. Aim for 80% approval to earn the top grade. The map opens when you enter the city and can be closed from the toolbar. `Esc` or the 9300 logo opens the pause menu.
- **Jukebox**: Play all 16 soundtrack tracks from the main or pause menu, including the rock versions and three training montages. Select **Follow game music** to return to the music for the current scene. **Soundtrack: Normal / Rock** (Settings, also in the pause menu, and the jukebox) switches the game to the rock versions of Mayor mode, City under pressure and the election victory. Mayor mode turns to *City Under Pressure* when approval drops under 30 % or a scandal builds; the shared city plays *Shared City*. Soundtrack created by Viktor Dimitrov.
- **Building details**: click any building for a card with its type, address, height, floors, footprint, what is inside, open reports and places within 100 m, a *Report a problem here* button and a link to OpenStreetMap. Details for ~6 800 buildings come from OpenStreetMap (`src/data/buildings.json`, loaded only on the first click; refresh with `npm run fetch-buildings`).
- **3D city**: all ~13 400 buildings of Dobrich from OpenStreetMap with their exact outlines, drawn with WebGL: textured facades whose windows match each building's real floors (panel blocks, houses, shops, halls, garages, churches…), hipped tile roofs, flat roofs with parapets, ~43 000 trees, and windows that light up in the evening. Missing floor counts are taken from nearby buildings of the same kind. Over the aerial photo, zoom stops at 19.5 because the photos of Dobrich end at zoom 18. Refresh the data with `npm run fetch-city3d`.
- **Info views** (top): Overview · Issues (heat map + report beacons, a taller beam = more votes) · Places · Buildings (colored by height) · Accessibility
- **Stats panel** (left), **issue list / details** (right), **toolbar** (bottom) with live clock and Dobrich weather
- **Bulgarian / English** switch (bottom right)
- **City news pop-ups** in the style of strategy-game event windows: a drawn illustration, a dated headline, the story, its *effects on the city* and choice buttons. They come from real data: a welcome, a daily briefing, live weather alerts (ice, snow, heavy rain, storms), and changes to reports (fixed, work started, trending, milestones). All news is kept in the **news inbox** (newspaper button), where pop-ups can also be switched off.
- **Search** (top right): find districts, places and reports by name or description, in Cyrillic or Latin letters (`Dobrich`, `stariya orekh`, `jordan jovkov` all work). Neighbourhood names such as `Дружба 3`, `izgrev` or `Христо Ботев` find their district, show how many problems wait there and fly the map to it (names in `src/game/districts.ts`).
- **Quick reporting**: select a nearby landmark, use your location, or place a precise pin. Then choose a category, optionally describe the problem in your own words (up to 280 characters, kept in share links) and attach a photo. The form warns about similar reports nearby and lets you support one instead.
- **Report details**: copy a link to a read-only report snapshot for another device. Photos and later changes stay with the original report.
- **Send to the Municipality of Dobrich**: the city can't see reports in this app, so every resident report has a *Send to the Municipality of Dobrich* button. It writes a ready official complaint in Bulgarian (problem, nearby landmark and street address, coordinates with a map link, description, votes, photo) that the resident can edit, then hands it to the city's official channels: **copy and open the signals portal** ([signals.dobrich.bg](https://signals.dobrich.bg)), **email** to dobrich@dobrich.bg, or print for the registry desk at 12 Bulgaria St. The resident marks it as sent with the reference number (вх. №). After 30 days without a fix the report offers a **reminder** letter that quotes the date and number. Contacts checked on dobrich.bg on 12 Dec 2026 (`src/data/sendToCity.ts`). Sample and Mayor-mode reports can't be sent.
- **Places and accessibility**: find OpenStreetMap tags and published access details in a searchable list. Save proposed corrections locally and download them for review.
- **Camera**: `W` `A` `S` `D` move, `Q` zooms in and `E` out (hold for a smooth move; the mouse wheel zooms too). Click a building, place or report for details.
- **Dobri, the AI idea assistant** (answers with Gemini through the Site's server when `GEMINI_API_KEY` is set, 20 questions per visitor per 10 minutes; otherwise offline) (sparkles button in the toolbar, or `I`): a chat that suggests ideas to improve Dobrich (greenery, cycling, buses, lighting, recycling, playgrounds, accessibility, culture, energy, youth, participatory budget…) and explains each one step by step: why it suits Dobrich, who does what, cost and time, and what one resident can do. It also reads the live reports (biggest problems, unhappiest district), gives district advice, explains how to report, take an idea to the municipality, organise a volunteer action or find funding, writes a ready letter to the municipality, and has buttons that open the right report, district or view. It works offline from `src/assistant/knowledge.ts`; with your own Anthropic API key (Dobri's settings, kept only in that browser) it answers any question with Claude, and falls back to the offline answer if Claude is unreachable.
- **Keyboard shortcuts** (press `H` or `?`): `1`–`5` views, `N` report, `M` resident/mayor, `T` end the week, `R` mayor's actions, `F` search, `B` news, `C` camera, `Esc` close

### Mayor mode (the game)

Press **M** (or the role button, or "Play as the mayor" in the welcome pop-up). You are the mayor of Dobrich for a **12-week term**:

- **Budget** starts at 6 000 €. Every report has a repair **cost** and **time** (a street light 450 € / 1 week, a road 2 200 € / 2 weeks…). **Urgent** repairs (from level 2) cost double but finish this week.
- **Approval** drops for every open problem, more for problems with many votes; repairs underway count half.
- **End the week** (`T`): repairs finish, taxes come in (more when approval is high), residents file 3–5 new reports and keep voting on old ones.
- **Time controls**: pause / play / fast (`Space` or `P` pauses). With time running, the day bar fills and the week ends by itself; the routine weekly report then goes to the news inbox, while events and level-ups still pop up. Pop-ups and dialogs pause time.
- **Tutorial**: Vera, the mayor's advisor, guides a new mayor through 4 steps (open a report → start a repair → end a week → reach level 2), with small budget rewards. The part of the screen she talks about pulses. It can be skipped.
- **Advisor tips**: after the tutorial Vera comes back with one tip when something needs attention (rising scandal, tired crews, a free policy slot, an empty treasury, a report with 30+ votes, unused meetings) and a button that opens the right place. Rules in `src/game/advice.ts`.
- **Milestones**: finished repairs raise your **level** (1 Newcomer → 5 Legend of Dobrich), kept across terms. Each level brings a grant from the region and unlocks something: urgent repairs, then **policies**, then more policy slots.
- **Policies** (from level 3): LED lighting, Road crew, Clean city, Open city hall, Lower taxes. Each has a weekly upkeep and an effect (cheaper or faster repairs, fewer reports, more approval). Level 4 unlocks the bold **Participatory budget**: every week residents pick the most supported report and the city repairs it for free, for 15 % of the taxes. Level 5 unlocks **Smart city**: sensors prevent half of the street light, water and traffic reports and make those repairs a week shorter, for 900 € a week.
- **Council goal of the week**: the city council sets one concrete task each week (start 2 repairs in a district or of one kind, repair the loudest report, reach an approval target, hold 2 meetings). Reaching it pays money and political power at once; missing it costs 3 power. Reports that count carry a 🎯 mark. Rules in `src/game/goals.ts`.
- **Districts**: every report belongs to one of eight real Dobrich neighbourhoods (Център, Север, Иглика, Запад, Строител и Изгрев, Балик, Дружба, Добротица; positions from OpenStreetMap). The mayor panel lists each district's mood, unhappiest first; a click opens its loudest report. When a district drops below 30 % with 3+ waiting problems, its residents may **protest**: talk to them (−300 €, more approval and trust) or issue a press release (less approval and power). Vera warns before it happens. Rules in `src/game/districts.ts`.
- **Money ledger**: the mayor panel shows this week's spending (repairs, actions, events, rewards), and the weekly report breaks the budget down into taxes, the council's money, policy upkeep, repairs, actions, events and rewards.
- **Phones**: the office button at the left of the game bar opens the full mayor panel (goal, meters, actions, policies, districts) as a sheet.
- **Voice of the city**: invented residents comment on your repairs, waiting problems and approval. Click a message to open its report.
- **Sounds** for coins, the end of the week, level-ups and events (Web Audio, no sound files); mute with the speaker button.
- **City events** pop up as news with choices: a state subsidy, a storm, a festival, a cold snap, a petition, a donation.
- After 12 weeks the city gives you a **grade**, from *Градът иска промяна* to *Легендарен кмет*. On election night, **Copy recap** puts a short summary on the clipboard to share: the result, approval week by week, repairs finished and council goals met. Then start a new term.

The rules are plain functions in `src/game/mayor.ts` and `src/game/progress.ts` (levels, policies, tutorial), easy to tweak. With steady play (most votes per euro first) a term ends around 50–85 % approval (median about 65 %); the top grade also needs the mayor's actions, policies and good event choices. Doing nothing ends at 0 %. `node tests/sim.mjs` plays 40 terms per strategy and prints the numbers, and `npm test` keeps them in range.

### Multiplayer: one shared Dobrich

**Shared city (multiplayer)** in the main menu opens one permanent public Dobrich that every player joins (built for 5–20 at once). Everything in it is simulation data.

- **Join** with a nickname; the same device reconnects with its own token (kept in that browser). Players can join mid-term.
- **Residents** file simulated reports (3 a week, with an optional comment that a moderator reviews before others see it), support reports, vote each week on which problem to fix first and advise the mayor on city events. Votes can be changed until the week closes; everyone sees the group totals and their own vote.
- **Elections**: nominations open while the city has no mayor. Once 3 players are online and someone runs, a short timed election starts (one ballot per player, a runoff on a tie). A new mayor is elected after every 12-week term.
- **The mayor** repairs, spends, switches policies, takes actions, decides events (with an optional public reason) and ends the week once residents had time to vote. After the inactivity timeout the runner-up is offered the office; if they decline or are away, a new election starts.
- **Surveys**: one quick rating after every week, a fuller survey at the end of the term. The recap is saved and a fresh term can start in the same city.
- **Decision record**: every accepted choice, edit and reversal (votes, ballots, mayor actions, surveys, elections) and the measured outcomes (budget, approval, district mood, repairs) go to D1, each with a ref (`D-…`, `O-…`). Writes are atomic and guarded by a revision number; a retried request carries the same operation id and is applied once.
- **Briefings** (only when someone clicks): the mayor gets one from public totals, staff from the complete anonymous recap. With `GEMINI_API_KEY` set the Worker asks Gemini (cached per data revision, scope and language); otherwise, or if Gemini fails, a built-in briefing is shown and the request can be retried. Prompts carry no nicknames, ids or credentials.

- **Budget debate**: in the first two weeks of a term residents vote which area comes first (roads, parks, lighting, water, cleanliness); when the mayor ends week 2, repairs in the winning area cost 25 % less for the rest of the term.
- **Seasons and real weather**: each week brings one seasonal report, and when the mayor ends the week the Worker reads Dobrich's real weather (Open-Meteo, no key): snow, ice, storms, heavy rain or heat add reports and a cost for the crews, recorded as a public decision.
- **Badges**: first vote, 5 weeks in a row, your report fixed, your priority repaired, picked the mayor, elected, full term, survey regular, budget voice. Only the player sees their own.
- **Notifications**: a short message when the mayor repairs your priority, a report you filed or supported is fixed, an election starts, you are elected or offered the office, or you earn a badge.
- **Chat**: one city chat; contact details are removed, 5 messages a minute, three flags from different players hide a message, moderators can hide messages and mute authors.
- **Live updates**: the Worker streams a small event (server-sent events) whenever the city or the chat changes and closes due election timers itself; a slow poll keeps players counted as online.
- **Dobri, the AI candidate**: when an election opens, Dobri (AI) joins the ballot with a platform built from the city's data (the loudest problem, the unhappiest district, "I repair what you put first"). If the room elects it, it governs on its own: it waits half its week for residents' votes, decides events by their majority, repairs their top priorities (two a week), ends the week, and explains every decision in Bulgarian and English. Staff can switch it off (`aiCandidate` in the dashboard).
- **Newspaper**: every week ends with a front page of *Пулсът на Добрич* written from what happened (the biggest story leads, with the game's drawn illustrations, the numbers and the weather). The mayor (or anyone while the AI governs) can ask Gemini to write the issue; it is cached and everyone, including the room screen, then reads that edition.
- **Films**: the map goes full screen and the camera flies over the real 3D city with letterbox bars, grain and titles: the new mayor's reveal (at night), the week in review (at dusk, each repair in turn) and the film of the whole term. Players get the reveal automatically and buttons for the others; the room screen plays all three by itself. Esc skips; calm motion cuts instead of flying.
- **Voice mayor**: the mayor presses 🎙 and speaks ("Ремонтирай пътя в Дружба и приключи седмицата"). The browser turns speech into text, a built-in parser finds the actions (Gemini helps with free phrasing), and nothing runs until the mayor confirms the chips.
- **Invite and room screen**: the Invite button shows a QR code to `#multiplayer`; `#live` is a projector view with the 3D map, the QR code, the election, the votes, the latest decisions and the chat.
- **3D map tab**: the shared reports stand on the same 3D city as the solo game; click a beacon to support it, vote it top priority, flag it or (as mayor) repair it. It loads only when the tab opens; phones start on the list.

**Municipal dashboard** (Admin in the main menu): unlock with the owner's `ADMIN_KEY` (checked on the server, 5 failed tries per address per 15 minutes, 8-hour session). It shows player preferences and game outcomes side by side, survey findings with response counts, the anonymous decision history (no nicknames, no per-player history), moderation (hide reports, review comments and flags, mute, remove or ban players, all logged), an anonymous JSON export, staff keys for approved municipal staff, and the city's timers. Records are kept for 30 days.

| Setting (ChatGPT Sites) | What it is |
|---|---|
| `ADMIN_KEY` (secret) | The owner's dashboard key, at least 12 characters |
| `GEMINI_API_KEY` (secret, optional) | A Gemini API key from a billing-enabled Google project |
| `GEMINI_MODEL` (optional) | Default `gemini-flash-latest` |
| `MP_MIN_PLAYERS`, `MP_ELECTION_SECONDS`, `MP_MAYOR_TIMEOUT_SECONDS`, `MP_HANDOVER_SECONDS`, `MP_MIN_VOTE_SECONDS`, `MP_REPORTS_PER_WEEK` (optional) | Defaults 3, 90, 300, 90, 45, 3; the dashboard can override them |

The server lives in `worker/` (`game.ts` rules on top of `src/game/mayor.ts`, `store.ts` D1 storage, `api.ts` players, `admin.ts` staff, `briefing.ts`), the client in `src/multiplayer/`. The D1 binding is declared in `.openai/hosting.json`; its migrations are `drizzle/0000_multiplayer.sql` and `drizzle/0001_chat.sql`. Locally, `npm run build` then `npm run mp:local` runs the Worker on Node's SQLite at http://localhost:8787 (local admin key `local-admin-key-9300`); `npm run dev` proxies `/api` to it.

### Demo tips for the jury

**Repeatable run:** Settings → *Jury demo* → *Start the demo*. It starts a fresh term from the sample reports with a fixed seed, so the same choices bring the same new reports, votes and city events every time you rehearse or present. Your resident reports are kept.

1. Open the app fresh: the welcome pop-up appears, then a weather alert if it is cold or raining.
2. Press **N**, click near an existing report: the app warns about it and offers to support it instead.
3. Press **M** to become the mayor and follow Vera's tutorial: open the report with the most votes, start a repair (watch the budget drop, approval rise and a resident comment in "Voice of the city"), then press **T** to end the week: the weekly report shows taxes, finished repairs and new reports. End week 2 too: the sample repairs finish and you reach **level 2** (fireworks). Then press fast-forward and let the weeks run until a city event asks for a decision.
4. Reset everything: `localStorage.clear()` in the browser console, then reload.

### Run it on your laptop

You need [Node.js](https://nodejs.org) (LTS) installed. Then, in the project folder:

```powershell
npm install
```

```powershell
npm run dev
```

Open the address it prints (usually http://localhost:5173).

### Where things are

| File / folder | What it does |
|---|---|
| `src/App.tsx` | The page layout and app state (current view, report mode, selected issue) |
| `src/map/CityMap.tsx` | The 3D map: layers for issues, places, report marker, clicks |
| `src/map/mapStyle.ts` | Map colors, 3D buildings, building colors per info view |
| `src/components/` | Panels: `StatsPanel`, `IssuePanel`, `ReportForm`, `ViewMenu`, `BottomBar`, `SearchBox`, `HelpDialog` |
| `src/news/` | News pop-ups: `news.ts` decides *when* a story appears, `useNews.ts` keeps the queue and inbox, `NewsPopup` / `NewsInbox` / `NewsArt` draw them |
| `src/game/` | Mayor mode: `mayor.ts` (rules and numbers), `progress.ts` (levels, policies, tutorial), `goals.ts` (weekly council goals), `districts.ts` (neighbourhoods, district mood, protests), `voices.ts` (residents' messages), `useMayor.ts` (game state), `useWeekClock.ts` (pause / play / fast), `sound.ts` (sound effects), and the UI: `MayorPanel`, `PoliciesDialog`, `CityVoice`, `Advisor` |
| `src/components/MainMenu.tsx` | Title screen, pause menu, settings, how to play |
| `src/components/BuildingPanel.tsx`, `src/buildings.ts` | Building details card; matching a clicked building to its OpenStreetMap data |
| `src/geo.ts` | Distances, nearest landmark, similar reports nearby |
| `src/i18n.tsx` | **Every text in both languages.** Add new texts here |
| `src/config.ts` | City position, category colors and icons |
| `src/data/issueStore.ts` | Where reports are saved (in the browser for now) |
| `src/data/seedIssues.ts` | Demo reports shown on first launch |
| `src/data/places.json` | Real places from OpenStreetMap. Refresh with `npm run fetch-places` |
| `src/data/buildings.json` | Building details from OpenStreetMap. Refresh with `npm run fetch-buildings` |
| `src/map/city3d/` | The 3D city: `CityLayer.ts` (WebGL drawing, hover/click), `city.worker.ts` (walls, roofs, trees), `textures.ts` (facades and roofs drawn in code), `styles.ts` |
| `public/data/city3d.json` | Building outlines, floors, roofs and trees. Refresh with `npm run fetch-city3d` |
| `src/styles.css` | All styling |

### Smooth on weaker PCs

On the first visit the graphics preset is picked from the hardware: integrated graphics (Intel UHD/Iris, phone chips) and 4-core machines start on **Low**, others on **High**; Settings can change it. While the camera moves, the map lowers its resolution in steps when frames drop under ~45 fps and raises it again after a few smooth seconds (`src/map/CityMap.tsx`, `src/map/graphics.ts`).

### Map lighting and photo mode

- Open the map and use **Map time of day** to preview dawn, day, dusk or night. **Live time** follows the sun over Dobrich.
- At night, moonlight and lit windows preserve facade and roof detail while the satellite imagery darkens and main roads stay readable.
- The 3D city is lit from the sun's real direction for the chosen time (`src/map/sun.ts`, `mapTime.ts`), and buildings cast shadows on the ground (`shadows.ts`).
- Life on the map (`src/map/ambience.ts`): traffic on the streets by day, headlights and street lamps at night.
- Up close in the overview, the blurry aerial photo gets asphalt streets with pavements and centre lines, paved footpaths, grass texture and a dark seam where walls meet the ground (`src/map/ground.ts`).
- Reports stand on the map as beacons (`src/map/IssueBeacons.tsx`): a pin with the category icon and a beam that grows with the votes.
- Press **K** while the map is open to enter Photo mode and save a picture. The city still uses the full worker-generated 3D building and tree data.
- The map can display buildings, reports and places while satellite and street tiles load. Reporting by landmark or current location also works with the map closed.

### Mayor actions and meters

Four meters (`src/game/actions.ts`, `Meters.tsx`, `ActionsDialog.tsx`): **political power**, **public opinion**, **trust** and **staff morale**. Press **A** (or the actions button) for the mayor's desk: 13 actions paid with money, power or morale (some free), each raising some meters and lowering others. Three meetings per week, with cooldowns.

### What to do next

See [RECOMMENDATIONS.md](RECOMMENDATIONS.md) for a prioritized plan: deploy a public link, record the demo, add a shared database.

### Good to know

- Resident activity and the solo Mayor simulation have separate browser saves. The shared multiplayer city keeps its state on the server (D1).
- To reset the demo data and the game, run `localStorage.clear()` in the browser console and reload.
- Reports added by Mayor mode are simulated and marked **Demo**, like the sample reports.
- `npm run build` checks types and builds the app and `/presentation/` in `dist/client/`, plus the ChatGPT Sites transit proxy in `dist/server/`.
- `npm test` checks report sharing, save isolation, accessibility suggestions, 3D geometry and the multiplayer server (elections, votes, concurrency, retries, staff access, briefings).
- Map: [MapLibre](https://maplibre.org) + free [OpenFreeMap](https://openfreemap.org) tiles (© OpenStreetMap contributors). Weather: [Open-Meteo](https://open-meteo.com). No API keys needed.

---

## Handoff for Victor (state on 7 Dec 2026)

**What works:** the 3D map, reporting with duplicate warnings, supporting reports, places and accessibility views, search, news pop-ups and inbox, BG/EN everywhere, phone layout, and the full Mayor mode (tutorial, levels, policies, time controls, city voices, events, term grade). `npm run build` passes with no type or lint errors.

**Proposed split** (golden rule 2: don't edit the same files at the same time):

| Who | Files |
|---|---|
| Victor | `src/game/*` (Mayor mode: rules, balance, new events/policies), and its texts in `src/i18n.tsx` |
| cheeseburgermaxer | `src/map/*`, `src/components/*`, `src/news/*`, deploy and demo video |
| Shared, **tell each other first** | `src/App.tsx`, `src/i18n.tsx`, `src/styles.css` (add new styles at the end of the file) |

**Open items:**
- Re-check the game balance: the level grants, tutorial rewards and policies are new, so a fresh game is a bit easier than before. The numbers are in `src/game/progress.ts`.
- A second review / polish pass on the new Mayor features (levels, policies, time controls, city voices).
- Deploy a public link and record the backup demo (see [RECOMMENDATIONS.md](RECOMMENDATIONS.md)).

**Testing tip:** to start over, run `localStorage.clear()` in the browser console and reload.

---

## How we stay in sync (read this first!)

The code lives on GitHub. Each of us has a copy on our own laptop.
**Sync = save my changes + get my teammate's changes + upload mine.**

### First time only (teammate)

1. Accept the invitation email from GitHub (or open github.com/notifications).
2. Install Git: https://git-scm.com/download/win
3. Open PowerShell in the folder where you want the project (e.g. Desktop) and run:

   ```powershell
   git clone https://github.com/cheeseburgermaxer/hack9300.git
   ```

   The first time, a GitHub sign-in window pops up – sign in with **your own** account.
4. Tell Git who you are (once per laptop):

   ```powershell
   git config --global user.name "Your Name"
   git config --global user.email "you@example.com"
   ```

### Every time you work

| When | What to do |
|---|---|
| Before you start working | Double-click **`sync.cmd`** → you get the newest version |
| After you finish something that works | Double-click **`sync.cmd`** → your teammate can get it |
| Every 30–60 minutes during the hackathon | Sync again, both of you |

`sync.cmd` asks *"What did you change?"* – write a few words, e.g. `added map page`.

Prefer typing? The same thing by hand:

```powershell
git add -A
git commit -m "what I changed"
git pull --rebase
git push
```

### Golden rules (so we don't break each other's work)

1. **Sync often.** Small, frequent syncs = almost no conflicts.
2. **Split by files.** Agree who works on which files/pages. Two people editing the same file at the same time is what causes conflicts.
3. **Only sync code that runs.** Don't upload something that breaks the app for your teammate.
4. **Never upload passwords or API keys.** Put them in a `.env` file – it is ignored automatically.
5. **Got a "CONFLICT" message?** Don't panic, nothing is lost. Ask the AI tool: *"I have a git rebase conflict, please resolve it."*

---

## Before submitting (Saturday, 14:00)

- [ ] Make the repository **public** (Settings → General → Danger Zone → Change visibility) so the jury can open it
- [ ] Record the Loom demo video
- [ ] Add the logo
- [ ] Fill in the submission form on hack9300.com
