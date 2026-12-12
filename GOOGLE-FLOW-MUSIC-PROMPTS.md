# Dobrich Pulse soundtrack prompts for Google Flow Music

**Start with the Main Menu theme.** Pick the version with a four-note melody you can hum after one listen. Download it and attach it with **Add → Audio** for the other cues when you want them to reuse the melody. Use the Explore Dobrich track as the reference for the night version. Paste one prompt at a time. [Google Flow Music guide](https://support.google.com/flow/answer/17084348?hl=en)

Start with **Main Menu**, **Mayor Mode**, and **Explore Dobrich**, then add the election results and alternate scenes. Each prompt asks for a full instrumental track of at least a minute. Use the background loops during play and fade scene music when the player leaves. The filenames below are suggested stems.

## Background music

### 01 · Main Menu — `01-main-menu` · 60–80 s loop

Use on the title screen. The same theme can carry settings, how to play, and the collection while the title menu is open. In the pause menu, lower the current music so it can resume without restarting.

```text
Compose an original instrumental main theme for Dobrich Pulse, a city-management game set in Dobrich, Bulgaria. Capture a city waking up and the feeling that you can make life there a little better. Lead with an intimate felt piano and a simple four-note motif in D major. Try D, F-sharp, E, A with two short notes, a longer note, then the longest note. Let a breathy Bulgarian kaval answer the piano. Add warm plucked strings, a little upright bass and very light brushes at about 80 BPM. Introduce the motif in the first few seconds and bring it back with small variations. Write an even 60–80 second background loop with a clear barline near the start and end. Instrumental only, with no humming, big cinematic build, or fade-out.
```

### 02 · Mayor Mode — `02-mayor-mode` · 85–105 s loop

Start when the player enters Mayor mode, whether from the title menu or while exploring. Use it through Vera’s introduction and tutorial, the mayor’s desk, and policy decisions. Keep it running across routine weeks and time-speed changes.

```text
Compose an instrumental gameplay loop for Dobrich Pulse. The player is the mayor of Dobrich, balancing a budget, reading reports and deciding which streets, lights and services to fix. Use muted pizzicato strings, quiet upright bass, felt piano and soft brushes at about 88 BPM. Borrow two or three notes at a time from the attached main theme. Give the piece steady forward motion with small changes in texture every eight bars. Keep it focused, quietly optimistic and soft enough for interface cues to stay audible. Start with the gameplay groove already in place. Aim for 85–105 seconds with matching meter and texture at the loop boundary. No vocals, drum fills, big swells or final cadence.
```

### 03 · Explore Dobrich — `03-explore-dobrich` · 65–85 s loop

Use for Resident mode and daytime map exploration or Photo Mode. It should sit comfortably behind reading places and reports.

```text
Compose a gentle instrumental loop for exploring the real streets and buildings of Dobrich in a 3D city map. Use felt piano, lightly plucked Bulgarian tambura and occasional airy kaval at about 72 BPM. Take a small fragment of the attached Dobrich Pulse theme and leave a few bars of space between statements. The music should feel like a slow walk through a real neighborhood in morning light. Keep the melody sparse, the rhythm light and the volume even. Aim for a 65–85 second section that returns naturally to its opening harmony. No vocals, street recordings, percussion breaks or fade-out.
```

### 04 · Dobrich After Dark — `04-dobrich-after-dark` · 65–85 s loop

Use for dusk and night exploration, including Photo Mode. Dawn can use the daytime track.

```text
Rearrange the attached Dobrich Pulse exploration track as an instrumental dusk and night loop. Keep its melody recognizable and put it on soft felt piano, with quiet low strings and a distant kaval answer. Ease back the rhythm to about 68 BPM and give the melody more space. Evoke amber street lamps, lit apartment windows and a quiet city seen from above. Keep the harmony warm and the pulse gentle so it can crossfade from the daytime version. Aim for 65–85 seconds with a clean repeating phrase. No vocals, literal night sounds, eerie drones or closing flourish.
```

## Election night

Let the current background music play quietly during the vote count. Start the matching result track when the outcome appears, including when the player skips the count or uses calm motion. Fade the track when they leave the results screen. [Election timing and outcomes](src/game/ElectionNight.tsx)

### 05 · Victory — `05-election-victory` · 60–90 s

```text
Compose a 60–90 second instrumental results-screen track for winning reelection as mayor of Dobrich. Open with a bright, recognizable statement of the attached theme’s four-note melody on felt piano so the result lands as soon as the track starts. Let warm strings and a brief kaval answer carry that melody into a steady, celebratory arrangement with light percussion. Develop the theme in a second phrase and return to it quietly. Make it feel like local pride after twelve weeks of work. No vocals, crowd cheering or bombastic fanfare.
```

### 06 · Defeat — `06-election-defeat` · 60–90 s

```text
Compose a 60–90 second instrumental results-screen track for losing a mayoral election in Dobrich Pulse. Open with a descending variation of the attached theme on felt piano and a low cello answer. Develop it into a sparse, bittersweet piece with a gentle pulse and a warmer harmony in the second half. Keep it dignified and leave space to read the results. No vocals, crowd sounds or heavy percussion.
```

### 07 · Removed From Office — `07-removed-from-office` · 60–90 s

```text
Compose a 60–90 second instrumental results-screen track for a mayor removed from office after a scandal in Dobrich Pulse. Open with the first two notes of the attached theme on muted piano, then interrupt the melody with a low cello note. Build the piece around that unfinished phrase, using pauses and restrained strings. Keep the tone sober and the dynamics steady as the player reads the results. No vocals, sirens or horror effects.
```

## City events

Keep the current background music under routine news, weather warnings, risky offers, scandal fallout, and progression. The game already synthesizes its own short event, scandal, and level-up effects. [Existing sound effects](src/game/sound.ts)

### 08 · City Festival — `08-city-festival` · 60–90 s

Use while the festival proposal is visible. Fade back to the Mayor Mode track when the player closes it.

```text
Compose a 60–90 second Bulgarian folk-inspired instrumental for a neighborhood festival in Dobrich. Open with a lively kaval phrase backed by lightly plucked tambura and soft tupan. Bring a recognizable fragment of the attached Dobrich Pulse theme into the first phrase, then develop it through a few variations. Keep the arrangement warm, communal and light enough to sit behind a decision screen. No singing, crowd recordings or extended intro.
```

## Breakcore and industrial metal tracks

For the ULTRAKILL-inspired direction, pair chopped breakbeats and industrial metal with an original Dobrich Pulse guitar hook. Attach your Main Menu theme so the riff belongs to this soundtrack. Start with **Mayor Mode Breakbeat** for high-energy gameplay. [ULTRAKILL: CHAOS/ORDER on Bandcamp](https://heavenpierceher.bandcamp.com/album/ultrakill-chaos-order)

### 09 · Mayor Mode Breakbeat — `09-mayor-mode-breakbeat` · 85–105 s loop · 176 BPM

Use as the high-energy Mayor Mode background. Keep it running while players move between the map, city reports, and the mayor’s desk.

```text
Compose an original 85–105 second instrumental gameplay loop at 176 BPM for Dobrich Pulse. Fuse jungle breakbeats and industrial metal. From the first bar, lock a low distorted electric guitar riff to a punchy kick and chopped acoustic snare breaks. Build the riff from the four-note melody in the attached Dobrich Pulse theme and use a second guitar to answer it higher up. Add a rough synth bass and occasional metallic percussion. Let the drum edits race around a steady pulse so players can still read and make decisions. Every eight bars, trade busy breakcore fills for a simpler drum-and-bass groove before bringing the riff back. End at a barline that leads naturally into the opening riff. Instrumental only, with no recognizable borrowed riffs or samples, long intro, or fade-out.
```

### 10 · City Under Pressure — `10-city-under-pressure` · 75–100 s loop · 188 BPM

Use when a serious scandal or low staff morale raises the stakes in Mayor Mode. Crossfade back to the regular gameplay track when the city stabilizes. [Existing advisor warnings](src/game/advice.ts)

```text
Compose an original 75–100 second breakcore and industrial-metal loop at 188 BPM for a political crisis in Dobrich Pulse. Start hard with stuttering breaks, a low electric guitar chug and a distorted bass that follows the kick. Turn the attached Dobrich Pulse melody into a tense minor-key lead and let it surface between aggressive drum edits. Use sudden half-time guitar hits, brief drum cuts and fast fills that snap back onto the downbeat. Escalate from a lean opening riff to a full-band section, then circle back to the original groove on a clean loop boundary. Keep the kicks and snares defined through the distortion. Instrumental only, with no alarms, recognizable borrowed material, or fade-out.
```

### 11 · Reelected — `11-reelected-breakbeat` · 60–90 s · 174 BPM

Start on the election win reveal. Fade when the player leaves the results screen.

```text
Compose an original 60–90 second instrumental election-victory track at 174 BPM for Dobrich Pulse. Put a triumphant, harmonized electric guitar version of the attached four-note title melody on the first downbeat. Back it with bright drum-and-bass breaks, gritty bass and wide rhythm guitars. Start in full stride, pull the drums back for a short half-time middle section, then bring back the hook with a higher guitar harmony and faster snare edits. The melody should feel like a payoff for the player's work across the term. Instrumental only, with no vocals, crowd samples, long buildup or recognizable borrowed material.
```

## Motivational montage

### 12 · Training Montage — `12-gameplay-montage` · 75–100 s · 152 BPM

Use for a motivational sequence showing the mayor putting in the work week by week. Start with repeated repair jobs and tough decisions, then let the chorus land when the player starts seeing the city improve.

```text
Compose an original 75–100 second instrumental melodic rock track for a training montage in Dobrich Pulse at about 152 BPM. Capture the feeling of putting in the reps and getting a little better every time. Start with a tight palm-muted electric guitar riff, a picked bass line and a steady live drum backbeat. Repeat the riff as the drums and bright electric piano add momentum. Let the first section feel stubborn and focused, then open into a big, uplifting chorus with warm power chords and the attached Dobrich Pulse melody on harmonized lead guitars. Pull back to bass and drums for a few bars before the final chorus, then bring the riff and lead melody together for an earned finish. Keep the groove steady and the performance gritty and human. Make it fully instrumental.
```

## Guitar-rock alternatives

These versions cover the same gameplay, crisis, and victory moments with electric guitar, live drums, and a steadier rock groove. Attach the same Main Menu theme so the rock and breakbeat versions share the Dobrich Pulse melody.

### 13 · Mayor Mode Rock — `13-mayor-mode-rock` · 85–105 s loop · 128 BPM

Use as a full-term background loop through the mayor’s desk, repair orders, and routine weeks.

```text
Compose an 85–105 second instrumental guitar-rock loop at about 128 BPM for Dobrich Pulse, a mayor simulation set in Dobrich, Bulgaria. Start with a tight palm-muted electric guitar riff, picked bass and a dry live drum groove. Build the riff from the four-note melody in the attached Main Menu theme. Let a clean guitar answer it in the gaps, with a brief tambura texture tucked behind the rhythm section. Make it sound like crews getting to work and a city picking up speed. Keep the riff driving while leaving room for players to think and read. Vary the voicing every eight bars and return to the opening groove at a clear barline. No vocals, long guitar solos, breakdowns or fade-out.
```

### 14 · City Under Pressure Rock — `14-city-under-pressure-rock` · 75–100 s loop · 146 BPM

Use for a stretch of Mayor gameplay when an advisor warns about a serious scandal or low staff morale. Crossfade back when the city stabilizes.

```text
Compose a 75–100 second instrumental rock loop at about 146 BPM for Dobrich Pulse. The mayor is trying to keep the city running under mounting political pressure. Open with a low, syncopated electric guitar riff, tense moving bass and a tight snare. Turn the attached Dobrich Pulse melody into a darker minor-key figure on a second electric guitar. Build by adding a harmony guitar and opening the hi-hat, keeping the main groove steady. Aim for urgency and determination with some space between phrases. Set up a clean return to the opening riff with no final hit. No vocals, sirens, blast beats or extended solos.
```

### 15 · Reelected Rock — `15-reelected-rock` · 60–90 s · 152 BPM

Start on the election win reveal. Fade when the player leaves the results screen.

```text
Compose a 60–90 second instrumental rock track at about 152 BPM for the reelection victory screen in Dobrich Pulse. Hit the first downbeat with a bright electric guitar statement of the four-note melody from the attached theme. Add live drums, picked bass and a second guitar that answers in harmony. Use open chords and a strong backbeat to make the victory feel earned. Put the recognizable hook up front, then develop it through a quieter middle phrase and a fuller return. Keep the energy high while the player reads the results. No vocals, crowd cheering, long intro or shredding solo.
```

## Follow-up prompts for editing a take

**If a background track has a long intro or an obvious loop seam**

```text
Keep this track’s melody, tempo and instruments. Start with the recurring accompaniment already in place. Give me an uninterrupted section of complete bars with steady volume, matching harmony and a consistent arrangement where it wraps back to the start. Remove the intro, drum fills at the boundary, final cadence and fade-out.
```

**If the generator adds a voice or makes the arrangement too busy**

```text
Make this fully instrumental. Remove vocal chops, humming, choir and spoken sounds. Preserve the lead melody and tempo, simplify the backing to two or three quiet layers and keep the dynamics steady. Leave space for the game’s notification sounds.
```

Before choosing the final takes, listen through each loop seam twice and preview the election tracks from their opening bars. The outcome should be clear from the music even if the player closes the screen early.
