# Dobrich Pulse · Two-day hackathon priorities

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
- Add common Bulgarian transliterations and neighbourhood aliases to search so residents can find places using the names they know.
- Let residents turn off or remap single-key shortcuts from Help for use with screen readers and speech input.
- Once reports are shared across devices, make report links resolve against that store and show nearby matching reports before residents submit.

## Mayor mode

- Add a weekly budget ledger so players can see what they spent on repairs and events and what came in through taxes.
- Give each term a recap that can be shared, with approval by week, repairs completed, and decisions made.
- Offer a repeatable scenario for the jury, with the same starting reports and event sequence on every run.

## Mayor progress features · Follow-up ideas

- Show districts (Север, Дружба, Център…) with their own approval, so players see *where* the city is unhappy, like a city builder's info view.
- Add one or two policies for levels 4–5 that change the rules more boldly, for example a participatory budget where residents vote on one repair each week.
- Let the advisor come back with short tips later (low money, a petition, an unused policy slot) instead of only in the first weeks.
- Run the Codex polish pass on the levels, policies, time controls and city voices once Codex is available again (it hit its usage limit during this pass).
