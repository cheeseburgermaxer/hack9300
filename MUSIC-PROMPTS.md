# Твоят Добрич: music prompts (v2)

Prompts for a music agent such as Google Flow Music. They cover every track the game plays (`public/music/<id>.mp3`, listed in `src/game/musicCatalog.ts`), plus two new ones for multiplayer.

## Why the first set sounded bad, and the rules for this one

The old prompts were technical checklists: exact notes ("D, F-sharp, E, A"), BPM ranges, loop-boundary rules and long lists of "no X". Music models follow the overall picture and mostly ignore fine detail like that. Naming an unwanted thing, even with "no", can pull it into the track.

This set follows five rules:

1. **Short and vivid.** About 40–70 words: style, 3–4 instruments, mood, tempo and the shape of the piece.
2. **One shared style line.** Every prompt starts with the same sentence, so the 15 tracks sound like one soundtrack:
   > *Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings.*
3. **Say what you want, not what you don't.** If the tool has a separate "avoid" or negative field, use it for `vocals, lyrics, choir`. Otherwise leave exclusions out.
4. **One mood per track.** "Tense but hopeful" is fine; tense, hopeful, epic and funny in one prompt is mush.
5. **Generate 3–4 takes and pick one.** Keep the take whose melody you can hum after one listen, with no singing and a clean start. If the tool lets you attach audio, attach your chosen **Main Menu** as a reference for the other tracks so the theme carries through.

**Order:** Main Menu first, since it's the theme everything else borrows from. Then Mayor Mode, Dusk & Night, the election set, then the rest.

**After generating:**
- Trim each loop at the end of a musical phrase. Audacity is free and works.
- Make the volume even across all tracks, around −16 LUFS (Audacity → Effect → Loudness Normalization).
- Export MP3 at 192 kbps, named exactly as the id below (e.g. `main-menu.mp3`), into `public/music/`.

---

## City

### main-menu — Main Menu · 60–80 s, loops
Title screen and menus.
```text
Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings. A hopeful, gentle main theme for a city game, like a small town waking up at sunrise. A simple, memorable piano melody that the kaval answers. Slow and warm, about 80 BPM, in a major key. Starts softly, grows a little, and returns to the opening melody. Instrumental.
```

### mayor-mode — Mayor Mode · 90–120 s, loops
Plays while you govern; it must sit under clicks and reading.
```text
Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings. A focused, quietly optimistic working theme for running a city: pizzicato strings, soft piano and a steady light pulse on brushed drums, about 95 BPM. Calm forward motion, like planning a busy day. Small changes every few bars and no big climaxes. Instrumental background music.
```

### dusk-night — Dusk & Night · 70–90 s, loops
The map at evening and night.
```text
Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings. A peaceful night version of the main theme: slow felt piano, warm low strings and a distant, breathy kaval. Amber street lamps, lit windows and a quiet city seen from above. Very slow, about 65 BPM, soft and intimate. Instrumental.
```

### city-festival — City Festival · 60–90 s
The festival event pop-up.
```text
Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings. A joyful town festival dance: a lively Bulgarian ruchenitsa in 7/8 with tapan drum, accordion, gadulka and clapping. Bright, fast and celebratory, like the whole square dancing a horo. Strong rhythm from the first second. Instrumental.
```

## Election night

### vote-count — Vote Count · 60–90 s, loops
While the votes are counted. It must never feel finished.
```text
Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings. Suspense while election votes are counted: a ticking pulse on muted strings and piano, a low drone and a slowly rising tension, about 100 BPM. Nervous and expectant, like waiting for results on TV. Keeps building but never resolves. Instrumental.
```

### election-victory — Election Victory · 45–75 s
```text
Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings. A triumphant celebration after winning the election: the main theme played big and proud by full strings, brass and timpani, with a soaring kaval. Starts with a bright fanfare hit and ends on a strong, happy final chord. Emotional, warm and victorious. Instrumental.
```

### election-defeat — Election Defeat · 45–75 s
```text
Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings. A bittersweet, reflective piece after losing the election: solo piano plays the main theme slowly in a minor key, with soft cello and a lonely kaval. Sad but dignified, with a hint of hope at the end. Slow, about 60 BPM. Instrumental.
```

### removed-from-office — Removed from Office · 45–75 s
The scandal ending (impeachment).
```text
Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings. A dramatic downfall after a political scandal: dark low strings, heavy taiko-like drums and a dissonant gadulka. Starts with a sudden dramatic hit, then a slow, ominous fall. Serious, heavy, like a news headline about corruption. Ends on a dark, unresolved chord. Instrumental.
```

## Alternates (jukebox)

### mayor-mode-rock — Mayor Mode Rock · 90–120 s
```text
Energetic instrumental rock version of a hopeful city theme: driving electric guitars, punchy drums and bass, with a Bulgarian kaval playing the melody over the band. Upbeat and confident, about 130 BPM, like a mayor fixing the city at full speed. Big guitar riff from the start. Instrumental.
```

### city-under-pressure — City Under Pressure · 70–100 s, loops
A city in crisis: protests, scandal, empty treasury.
```text
Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings. Tense crisis music for a city under pressure: urgent staccato strings, pounding low drums and a restless gadulka, about 120 BPM, minor key. Protests in the square, deadlines and an empty treasury. Driving and anxious but controlled. Instrumental.
```

### city-under-pressure-rock — City Under Pressure Rock · 70–100 s
```text
Dark, heavy instrumental rock for a city in crisis: distorted guitars, a pounding drum groove and a growling bass riff, with an urgent gadulka melody on top. Minor key, about 125 BPM, aggressive and tense, like a political storm. Instrumental.
```

### reelected-rock — Reelected Rock · 45–75 s
```text
Triumphant instrumental stadium rock anthem for winning re-election: soaring lead guitar playing a proud, hopeful melody, big drums, power chords and a kaval doubling the melody. Euphoric and celebratory, about 140 BPM, ending on a huge final chord. Instrumental.
```

## Training (jukebox)

### training-montage — Training Montage · 60–90 s
```text
Retro 1980s workout montage music: punchy synth bass, gated reverb drums, bright synth brass stabs and a heroic electric guitar lead. Motivating, slightly cheesy and fun, about 128 BPM, getting more intense as it goes. A city mayor training hard before the election. Instrumental.
```

### dark-tragic-training-cover — Dark Tragic Training Cover · 60–90 s
```text
A slow, dark and tragic cover of an upbeat 1980s training montage: lonely piano, a mournful cello, distant synth pads and heavy, slow drums. Dramatic and melancholic, about 70 BPM, like training alone in the rain after losing everything. Instrumental.
```

### dojo-montage — Dojo Montage · 60–90 s
```text
Energetic martial-arts training montage music: taiko drums, a fast bamboo flute melody, plucked koto-like strings and punchy modern percussion. Disciplined, focused and powerful, about 135 BPM, with sharp rhythmic hits. A mayor training in a dojo before the big debate. Instrumental.
```

---

## New: multiplayer (needs a small code change to play them)

The shared city doesn't switch music yet. Once these exist, they can be wired to its screens.

### shared-city — Shared City · 90–120 s, loops
The multiplayer city and the `#live` room screen.
```text
Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings. A friendly, communal version of the main theme for a city where everyone decides together: light percussion, hand claps, pizzicato and a cheerful kaval, about 100 BPM. Social, upbeat and hopeful, like a busy town square. Even energy throughout, good as background. Instrumental.
```

### election-countdown — Election Countdown · 60–90 s, loops
The timed multiplayer election.
```text
Warm modern folk-orchestral score with a Bulgarian Dobrudzha colour: felt piano, kaval flute, gadulka, light strings. Exciting election countdown music, like a TV game show before the winner is announced: a fast ticking pulse, rising string ostinato and tapan drum building energy, about 120 BPM. Playful tension, not scary. Keeps rising without a final ending. Instrumental.
```
