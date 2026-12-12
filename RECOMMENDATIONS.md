# Your Dobrich · Two-day hackathon priorities

## High · Day 1

- **Give the jury a reliable link.** Select the Vite preset on Vercel or import the repo into Netlify. Use `npm run build` and publish `dist`. Open the HTTPS link in a fresh phone browser on mobile data and check the map, report submission, and reload. [Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/vite/)
- **Make the city data tangible.** Spot-check a few recognizable Dobrich parks, stops, and public buildings from the places import. Demo one place with a confirmed accessibility tag and show how the map marks missing data.
- **Record a 60–90 second backup demo.** Start in Bulgarian, report a pothole from a phone, support a different report, switch to Municipality and mark it fixed. Show the heatmap and changing stats, then one real accessibility example if available. End on the live link and identify where reports are stored.

## Medium · Day 2

- **Make one report appear on two devices.** Start with shared text reports and votes in Supabase Postgres. Add a unique constraint on `(issue_id, voter_id)` and restrict status changes to authenticated staff through row-level security. Add shared photo storage only after the text flow works. Firebase Firestore with Auth and Security Rules is an alternative if the team already knows Firebase. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Supabase Storage](https://supabase.com/docs/guides/storage/security/access-control) · [Firebase](https://firebase.google.com/docs/firestore/security/get-started)
- **Make triage worth showing.** Add a short staff update or a simple status timeline. Have one teammate play a resident and another play city staff so the jury sees how a report gets resolved.

## Low · If time remains

- Add a text-only list of places with accessibility details. This would give residents useful results on devices with limited graphics support and make places easier to find with a keyboard.
- Keep the recorded demo available for unreliable venue Wi-Fi. The base map still depends on OpenFreeMap and the current Municipality switch is a local demo control. Plan moderation and staff sign-in before accepting real reports.
- Time the first map load on the demo phone. If it feels slow, profile the MapLibre bundle before changing the build warning limit.

## News and map tools · Follow-up ideas

- Let residents mute individual news types while keeping the city digest and severe weather notices available in the inbox.
- Let residents turn off or remap single-key shortcuts from Help for use with screen readers and speech input.
- Once reports are shared across devices, make report links resolve against that store and show nearby matching reports before residents submit.

## Mayor mode

- Add the decisions made (event choices, actions) to the shareable term recap.
- Colour the districts on the map itself (an info view like the heat map), not only in the mayor panel.

## Mayor progress features · Follow-up ideas

- Run the Codex polish pass on the levels, policies, time controls and city voices once Codex is available again (it hit its usage limit during this pass).

## Done since the last review

- **Reports now reach the city.** Each resident report can be sent to the Municipality of Dobrich through its own official signals portal (signals.dobrich.bg), by email or at the registry desk, as a ready Bulgarian complaint. The app remembers the reference number and suggests a reminder after 30 days. Next step: once reports are shared (Supabase), show "sent to the city" and the reference number to every resident who supports the report, so one person sends it and everyone follows it.

- Search finds the eight districts by their neighbourhood names ("Дружба 3", "izgrev", "Христо Ботев"), shows how many problems wait there and flies the map to it.
- Level 5 unlocks the bold **Smart city** policy: half of the street light, water and traffic reports never happen and those repairs are a week shorter, for 900 € a week. The level lock message now names the level each policy needs.
- Election night has a **Copy recap** button: result, approval by week, repairs finished and council goals met, as plain text to paste. It falls back to an older copy method where the browser blocks the clipboard.

- Weekly council goals with rewards, the eight real districts of Dobrich with their own mood and protests, a weekly money ledger, the participatory budget policy (level 4), and the full mayor panel on phones.
- Repeatable jury demo: Settings → *Start the jury demo* begins a term with the same reports, weekly events and repair outcomes every time, and an empty news inbox.
- The advisor returns with weekly tips (scandal, low morale, unused policy slot, money running out, a loud report, unused city meeting) and a button that opens the right screen.
- Search matches Latin spellings and loose transliterations ("stambolijski", "shtastlivetsa"), and report descriptions.
- Residents can add an optional description (up to 280 characters) to a report; it travels with share links.
- English mode shows Bulgarian street and place names in Latin letters using the official transliteration.
- Mayor mode was rebalanced with a simulated test: an idle mayor loses, a careful one finishes around 65% approval.
- Phone fixes: toolbar, tabs, menu overlap, the tutorial button and the issue list under the advisor tip.
