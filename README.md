<p align="center"><img src="docs/images/hero.jpg" alt="phosphene" width="100%"></p>

# phosphene

A psychedelic audio visualizer that runs in your browser, and as the living wallpaper of your Mac. Twenty-six GPU worlds (sand dancing on a ringing plate, ink in water, a living slime mould, a black hole with your song falling into it, fractals, liquid light, dripping goop, an all-seeing eye, a spinning record and more) that melt and pulse with whatever you are listening to: Spotify in a browser tab, YouTube, your microphone or a local file.

It listens like a musician. It finds the tempo and locks onto the beat, counts bars so scene changes land on the downbeat, tells kicks from snares from hats, notices drops, and works out the key. And it follows the **melody**: every scene gets a semitone-resolution spectrum, the twelve notes of the scale and the pitch of the tune itself, so the shapes move with the notes and not only with the drums. It can also name the song that is playing, Shazam-style, and pull the album's colours into the picture.

<p align="center"><b>Open it: <a href="https://phosphene-viz.vercel.app">phosphene-viz.vercel.app</a></b><br>Desktop Chrome, Edge or Arc for tab audio. Phones work with the mic.<br><b><a href="https://github.com/maxsorto/phosphene/releases/latest/download/Phosphene-Wallpaper.zip">Download the Mac app</a></b> (free, macOS 14.2 or later)</p>

## The desktop wallpaper (Mac)

<p align="center"><img src="docs/images/wallpaper-desktop.jpg" alt="Phosphene as the desktop wallpaper, with its menu bar menu open" width="100%"></p>

<table>
  <tr>
    <td width="74%"><img src="docs/images/wallpaper-desktop-julia.jpg" alt="Julia Bloom on the desktop"></td>
    <td width="26%"><img src="docs/images/wallpaper-menubar.png" alt="The skip button and icon in the menu bar, and the menu: what to listen to, scene and palette steppers, sliders, lyrics and Song ID"></td>
  </tr>
</table>

The best way to live with Phosphene: a small menu bar app that turns your Mac's desktop into the visualizer. Your own wallpaper stays put until music plays, then the scene burns through it on every display and melts back when the music stops.

`wallpaper/` is a small native Mac app that runs the same engine as your desktop wallpaper. It is separate from the website and is not deployed anywhere: you build it and run it on your own Mac.

- **Your wallpaper stays your wallpaper.** While nothing plays, the app is invisible and asleep, and costs nothing. When music starts, the visualizer burns through your desktop (the window is genuinely transparent, so it works over any wallpaper, even a video one) and melts back a few seconds after the music stops. Desktop icons stay on top.
- **It hears the Mac directly.** No microphone, no tab sharing: it taps what the Mac is playing, either everything or one app (Spotify, Music, a browser), chosen from the menu bar. This is the "capture the desktop apps directly" item that used to be on the roadmap.
- **Menu bar controls.** What to listen to, scene (or change with the music), palette, opacity, goo, melody, trails and sensitivity, quality, symmetry, lyrics and the song library, what to do when the music stops (show my wallpaper, or keep drifting slowly), frame rate, which displays, Song ID, open at login.
- **Palettes your way.** Pin one, let it change with the scenes, or have it change every so often on its own (about every 45 seconds, easing across). A second stepper row in the menu steps through palettes.
- **Skip from the menu bar.** A small skip button beside the icon goes to the next scene in one click (right-click or Option-click for the previous one), and a stepper row in the menu steps through scenes without closing it. The scene's name fades in at the bottom left of the desktop for a moment. The button can be hidden from the menu.
- **Every display matches.** One display's engine leads and the others copy its scene, palette, hue, clock and album art, so two screens never drift into different colours. A palette picked in the menu stays until you pick another, even when Song ID finds the album.
- **Colours from the words.** Once the song is named, its lyrics choose the palette: "Blue (Da Ba Dee)" turns the desktop blue, Luis Miguel's "Oro de ley" turns it gold, and a song that names no colour takes the colour of its mood. This is the default and beats a pinned palette; picking a palette in the menu during a song keeps yours for that song, and "Colours from the song's words" in the Palette menu switches it off. See [Colours from the words](#colours-from-the-words).
- **Lyrics on the desktop.** With Song ID on, the words of the song play over the picture on every display, clear of the Dock, the song card and the scene label ("Show lyrics" in the menu, on by default). See [Lyrics](#lyrics).
- **A fresh look each time.** When music starts it opens on a random scene and palette (a menu switch turns this off), and the song card sits bottom right, clear of the Dock.
- **A screen saver too.** After a few idle minutes (you pick how many, or start it from the menu) the picture rises over everything on every display, at full strength over black, and steps through the scenes on its own. With music playing it is the visualizer, lyrics and all; in silence it moves to a silent groove of its own. Any key, click or pointer move sends it back under the icons. While it runs it keeps the Mac awake, and it stays out of the way when another app is holding the screen on behind a full-screen window (a film, a call).
- **Calm looks for music you work to.** Focus, Relax, Meditate and Sleep (the Look menu) turn the visualizer into something you can leave on while you work or rest: the drums stop reaching the picture, everything slows, the edges of vision go still, scenes change rarely and by fading, and no song is looked up. Left on Auto it turns to Focus by itself when it hears focus music, and back when ordinary music returns. See [Looks and the pulse](#looks-and-the-pulse).
- **It stays out of the way.** It pauses when the desktop is covered by a full-screen app, when the displays sleep and when the screen is locked, and drops to 20 frames a second in silence if you ask it to stay on.

**[Download Phosphene for Mac](https://github.com/maxsorto/phosphene/releases/latest/download/Phosphene-Wallpaper.zip)** (free; macOS 14.2 or later; Apple silicon or Intel). Unzip it and drag **Phosphene Wallpaper** to Applications. It is not from the App Store and not notarized, so the first time you open it macOS refuses: open System Settings › Privacy & Security, scroll to the message about Phosphene Wallpaper and click **Open Anyway**. It lives in the menu bar, not the Dock.

Or build it yourself:

```sh
cd wallpaper
./build.sh --run
```

That needs Xcode's command line tools and macOS 14.2 or later. The first time it listens, macOS asks to let it record system audio: that is the permission for hearing what the Mac plays. Nothing is recorded; the samples are analysed in memory, and with Song ID on, only the usual fingerprint leaves the Mac. To keep it, drag `wallpaper/build/Phosphene Wallpaper.app` to Applications and turn on "Open at login" in its menu.

**Updates.** The app updates itself with [Sparkle](https://sparkle-project.org), the standard Mac updater. Once a day it reads the `appcast.xml` attached to the newest GitHub release. When there is a newer version it doesn't interrupt: "Update to 1.2…" appears at the top of the menu and the desktop says so once. Choosing it, or **Check for Updates…** at the bottom of the menu, shows the release notes and installs the update in place, then relaunches. Every update zip is signed with the project's EdDSA key, and the app refuses any download whose signature doesn't match the public key built into it. Releases are signed with the same identity as before, so macOS keeps the audio permission across updates, and an update carries no download quarantine, so the first-open step does not come back.

To ship an update:

```sh
cd wallpaper
./release.sh 1.2 notes.md             # build and sign into dist/: the zip and appcast.xml
./release.sh 1.2 notes.md --publish   # then commit the version, push and publish the GitHub release
```

`notes.md` is what's new, in Markdown; it is shown in the update window and on the release page. The script sets the version and the next build number in `Info.plist`, builds one app for Apple silicon and Intel, signs it, writes the appcast, and with `--publish` creates release `v1.2` with both files attached. The website's download link always points at the newest release, so it needs no change. Two things must stay on the release Mac and be backed up somewhere safe: the update signing key (`~/Library/Application Support/Phosphene Wallpaper/sparkle-private-key`; without it no installed copy can ever be updated again) and the signing identity from `./setup-signing.sh`.

To try an update locally, `FEED_BASE=http://127.0.0.1:8799 ./release.sh …` points the appcast at a local server, and the app's `--test-feed <url>` reads it (add `--test-install` to install at once without asking).

Run `./setup-signing.sh` once before building if you plan to rebuild. It creates a self-signed signing identity in its own keychain, used only for this app. Without it the app is ad-hoc signed, every rebuild looks like a new app to macOS, and the audio permission is asked for again each time.

To test it without touching the audio permission, `Phosphene Wallpaper.app/Contents/MacOS/PhospheneWallpaper --test-audio song.m4a --test-seconds 10 --status-file status.json` feeds a file through the same path and writes what the app and the engine are doing once a second.

How it works: a borderless, click-through window at desktop level (above the wallpaper, below the icons) on each display holds a transparent `WKWebView`, which loads the engine from the app bundle with `?wallpaper`. WebKit draws WebGL through Metal, so the shaders run on the same GPU path a hand-written Metal port would use. Audio comes from a Core Audio process tap, is mixed to mono in Swift and pushed to the page sixty times a second, where `src/spectrum.js` (a JavaScript FFT that matches the Web Audio analyser) feeds the same ears as the website. Swift decides when music is playing (most of a second of sound to wake, four seconds of silence to sleep, so a notification ping does not count) and tells the engine to melt in or out; the engine's display pass does the dissolve and writes a transparent canvas where the desktop should show. Song ID and album art are relayed through the website's functions; lyrics are looked up by the app itself.

**Same as the website.** Both run the same engine and carry the same choices: every scene, palette and look, every slider, quality, symmetry, frame rate, starting at random, the song card, lyrics, naming a song on demand and the song library. What differs is only what the place allows: the Mac app hears any app without sharing a tab, covers every display and doubles as a screen saver; the website takes a microphone or a file.

## Looks and the pulse

<p align="center"><img src="docs/images/look-focus.jpg" alt="The Focus look: Aurora, dimmed and slowed, with the edges of the screen stilled" width="100%"></p>

Functional music (Brain.fm is the best known) is made to be worked or slept to, and a visualizer built for drops and choruses is the wrong picture for it. A **look** changes how the whole engine behaves, in every scene:

| Look | What the screen does |
| --- | --- |
| Music | The visualizer as it always was |
| Focus | Still and out of the way: an eighth of the beat gets through, the clock runs at a third, the picture dims and the edges go quiet. A scene holds for five minutes |
| Relax | Softer than Music, warmer, at half pace |
| Meditate | Very slow, with one swell at a resting breathing pace |
| Sleep | Warm and dim, fading to black over twenty minutes |

**The pulse.** Focus music carries a steady amplitude modulation: part of the mix is rippled a fixed number of times a second, in step with the beat. Woods et al. 2024 (Communications Biology) describe 16 Hz, confined to 200 Hz to 1 kHz. `src/modlock.js` finds such a ripple in whatever is playing: its rate, its depth, its phase, and whether it lives only in the mid band (drums and strumming ripple every band at once, which is how the two are told apart). An oscillator is kept in step with it, and in a calm look the screen carries it as fine rings moving outward at exactly that rate. "Show the pulse readout" prints what it hears.

On a synthetic test track (an ambient pad at 120 bpm with a 16 Hz, 30% modulation in the mid band) the app reads 16.00 Hz and 29.9% and turns to Focus on its own. On the same pad without modulation, and on an ordinary pop song, it finds nothing. It has not yet been run against Brain.fm's own audio.

**No flicker.** The rings never go into overall brightness. They average out across the screen, each pixel's swing is capped at 4.5% of its own value and 6% of full-scale luminance, and the rings fade toward the edges of the screen. The app measures this on itself: in the self-test the worst pixel swung 1.1% of full scale at the pulse rate and the row as a whole 0.07%, against the 10% that accessibility rules count as a flash (WCAG 2.3.1). When the display cannot draw that many rings a second cleanly, every second one is carried instead. "Carry the pulse on screen" turns it off, and so does the system's Reduce Motion setting.

**The pulse log.** "Keep a log of the pulse" (in the Look menu) writes a row every two seconds while music plays to `~/Library/Application Support/Phosphene Wallpaper/Pulse logs/`, one CSV a day: the time, the app being listened to, the look, whether a pulse is locked, its rate and depth, how long it has shown the mid-band signature, and the tempo. Only these numbers are kept, never audio.

On the website the looks are in Settings, or press `M`.

## The website

No install, no account, no build step. The visuals and all the analysis run on your device. Song ID sends only a sound fingerprint (a few hundred spectral peaks, never audio), and you can turn it off. The songs it learns to recognise by ear stay on your device.

<table>
  <tr>
    <td width="50%"><img src="docs/images/scene-chladni.jpg" alt="Chladni"></td>
    <td width="50%"><img src="docs/images/scene-singing-sand.jpg" alt="Singing Sand"></td>
  </tr>
  <tr>
    <td><img src="docs/images/scene-cymatics.jpg" alt="Cymatics"></td>
    <td><img src="docs/images/scene-resonance.jpg" alt="Resonance"></td>
  </tr>
  <tr>
    <td><img src="docs/images/scene-ink.jpg" alt="Ink"></td>
    <td><img src="docs/images/scene-mycelium.jpg" alt="Mycelium"></td>
  </tr>
  <tr>
    <td><img src="docs/images/scene-event-horizon.jpg" alt="Event Horizon"></td>
    <td><img src="docs/images/scene-living-skin.jpg" alt="Living Skin"></td>
  </tr>
  <tr>
    <td><img src="docs/images/scene-liquid.jpg" alt="Liquid Dream"></td>
    <td><img src="docs/images/scene-julia.jpg" alt="Julia Bloom"></td>
  </tr>
  <tr>
    <td><img src="docs/images/scene-moire.jpg" alt="Moiré"></td>
    <td><img src="docs/images/scene-horizon.jpg" alt="Neon Horizon"></td>
  </tr>
  <tr>
    <td><img src="docs/images/scene-oil.jpg" alt="Oil Slick"></td>
    <td><img src="docs/images/scene-fractal.jpg" alt="Fractal Bloom"></td>
  </tr>
  <tr>
    <td><img src="docs/images/scene-goop.jpg" alt="Goop"></td>
    <td><img src="docs/images/scene-oracle.jpg" alt="Oracle"></td>
  </tr>
  <tr>
    <td><img src="docs/images/scene-sigil.jpg" alt="Sigil"></td>
    <td><img src="docs/images/scene-mandala.jpg" alt="Spectral Mandala"></td>
  </tr>
  <tr>
    <td><img src="docs/images/scene-canyon.jpg" alt="Canyon"></td>
    <td><img src="docs/images/scene-gyroid.jpg" alt="Gyroid Flight"></td>
  </tr>
  <tr>
    <td><img src="docs/images/scene-wormhole.jpg" alt="Wormhole"></td>
    <td><img src="docs/images/scene-crystal.jpg" alt="Crystal"></td>
  </tr>
  <tr>
    <td><img src="docs/images/scene-vinyl.jpg" alt="Vinyl"></td>
    <td><img src="docs/images/scene-aurora.jpg" alt="Aurora"></td>
  </tr>
</table>

## The scenes

| | Scene | What it is | What the music drives |
|---|---|---|---|
| 01 | Chladni | Sand gathering at the nodes of a vibrating plate | The melody picks the mode, so the pattern changes with the tune; grains jump on kicks and notes; the plate glows where it is moving most |
| 02 | Liquid Dream | Marbled, domain-warped oil | Each contour of the marble listens to a note and lights when it sounds; the melody pushes the whole pool; kicks and notes send ripples |
| 03 | Julia Bloom | A Julia set whose parameter walks the edge of the Mandelbrot cardioid | The melody's pitch picks the point, so every note has its own shape, and each new note pushes it over the edge for a moment; escape bands light with the notes |
| 04 | Moiré | Two drifting ring fields multiplied into op-art interference | Ring density follows the melody: higher notes, finer rings; snares invert the print |
| 05 | Neon Horizon | Synthwave: striped sun, a wet road that mirrors the sky, three ridges of mountains | The mountains are cut from the last seconds of the song; one grid row passes per beat and a bar of light runs in on each; lanes light by pitch; the sun pulses on the kick |
| 06 | Oil Slick | Thin-film interference rainbows on black oil | The film thickens and thins with the melody so the rainbows slide; each note drops a pebble at its own spot; kicks ripple it |
| 07 | Singing Sand | The same plate for real: 262,144 grains, each one simulated, shaken off whatever moves and settling where the plate is still | The melody chooses one of twenty-five true plate modes, ordered by pitch; louder music shakes harder, a kick throws the sand into the air |
| 08 | Cymatics | A dish of water on a loudspeaker, standing waves lit by twelve lamps | The tune sets the wavelength and how many-sided the figure is; each lamp is a note of the scale; kicks drive the water harder |
| 09 | Resonance | A Chladni figure in three dimensions: a ball carved along the surfaces where it does not move | The melody picks the mode, and the ball re-carves itself; light comes from inside, by band |
| 10 | Ink | Coloured ink in water, a real incompressible fluid | Every note is a drop of ink in its own colour, every kick a shove that rolls it into vortices |
| 11 | Mycelium | A slime mould: 262,144 creatures that follow each other's trails and grow a network | Three breeds live on the bass, the middle and the highs, and each thrives when its part of the music plays |
| 12 | Event Horizon | A black hole that bends its own light, ray by ray | The disc falling in is the spectrogram: the rim is now, the inner edge is four seconds ago; the side turning toward you is brighter, as it should be |
| 13 | Living Skin | Two chemicals reacting: spots, stripes and mazes that never stop growing | The tune moves the borders between spots and mazes; a kick is a drop of the second chemical; each patch listens to its own notes |
| 14 | Fractal Bloom | Kaleidoscopic iterated function system, folded into N-way symmetry | Seven bands of notes set the ring radii; the melody bends the fold itself, so the pattern reshapes with the tune; lines flash on snares and new notes |
| 15 | Goop | Eight gooey blobs that drip down the screen and merge | One blob per octave of the song; the melody leans them; snares and notes flash the rims. Turn Goo up. |
| 16 | Oracle | An all-seeing eye, ringed by a kaleidoscope of smaller eyes | It follows the melody: it looks up as the tune climbs; the iris is the spectrum, the pupil dilates on notes and kicks, drops blink; the cover shows in the iris while the song is known |
| 17 | Sigil | Rune rings turning at different speeds around nested polygons | Inner runes each listen to a pitch; the outer ring spells the twelve notes; the polygons turn with the tune |
| 18 | Spectral Mandala | Fourteen rings and a crown of twelve arcs | Each ring is a band of notes; the crown is the scale, one arc per note; the ring at the melody's pitch rings out on every note |
| 19 | Julia Bloom V2 | Julia Bloom that comes apart every sixteen beats and rejoins as a different shape: two to five arms, sometimes a mirrored skull or mask, sometimes extra limbs | The melody picks the shape as in Julia Bloom, and each new note pushes it over the edge; the beat count decides when the pieces part and what they come back as |
| 20 | Canyon | Raymarched flight through a canyon made of the song | The walls are the last eight seconds of the spectrum, low notes tallest, with strata up them; wires glow on kicks and where notes began |
| 21 | Gyroid Flight | Raymarched gyroid lattice with a carved flight path | Lit by the song racing ahead (around the path is pitch, ahead is time); the melody winds the lattice tighter or looser; drops flip the palette |
| 22 | Wormhole | A tunnel of panelled walls | Sound travels down it: every kick and note is a ring of light racing away, each note in its own colour; the tune twists the tunnel; the far end glows the colour of the current note |
| 23 | Crystal | Voronoi cells, each lit by its own note | A cell shines when its pitch sounds; the melody's own cells flash on each note; seams glow on snares |
| 24 | Vinyl | A record on a table, seen from a drifting camera | The song ripples out through the grooves from the label (each ring keeps the colour of the note that made it) and on across the table; a holographic sheen slides as the view tilts; drops spin it back; the label is the album cover once the song is named; the tonearm lifts in silence and while a skip is checked |
| 25 | Aurora | Curtains of light sweeping over a still lake that mirrors them | Across the sky is up the scale: curtains brighten where the notes are; kicks flare their feet, hats twinkle the stars |
| 26 | Stillwater | Light pooling and drifting on dark water. Nothing in it answers the beat, and the tune only tints it. Made for music you work to, and the scene the calm looks open on |

Four of these (Singing Sand, Ink, Mycelium and Living Skin) are simulations rather than drawings: what is on screen depends on everything the music has done so far, so they never play the same way twice.

Pulsar, Vitals, Hyperspace, Sonar, Scope and Swarm were retired in v4. They are in the git history (`a253ef4`).

Every scene draws into a feedback buffer. Each frame the previous image is melted along a slowly turning flow, dripped, zoomed, swirled and hue-shifted a little before the new one is laid on top. That is where the trails and the oozing come from; the **Goo** setting is how much. Kicks punch the zoom and split the colour channels, drops crank everything, and each new note tints the trails, so a tune leaves rings of different colours behind it.

Colour comes from a cosine palette. Seven presets (Rainbow, Acid, Orchid, Ember, Candy, Lagoon, Coral) rotate with the scenes and `P` steps through them. Once a song is named, its words choose the colours (below), and when they have nothing to say the album's own colours take over.

### Colours from the words

When Song ID names the song, phosphene fetches its lyrics (even with the Lyrics layer off; the words stay in memory and are never shown or kept) and reads them for colour, in this order:

1. **A colour by name.** Blue, azul, bleu, blau, 青, 파란, синий, أزرق, नीला and so on, in about twenty languages: English, Spanish, Portuguese, French, Italian, German, Dutch, the Scandinavian languages, Polish, Russian, Turkish, Indonesian, Tagalog, Arabic, Hindi, Japanese, Chinese, Korean and Thai. A colour named three times, or once in the title, wins: "Blue (Da Ba Dee)", "Oro de ley", "Purple Rain", "Yellow", "Back in Black", "La vie en rose".
2. **Things with a colour.** The sea, the sky, fire, the sun, the night, the moon, snow, blood, forests, diamonds. A song full of them takes their colour.
3. **The mood.** Words of love, sadness, joy, anger, dreams and darkness, and when those are thin too, the music: after a dozen seconds a minor key leans the palette sad or fierce, a major one bright or tender, and the tempo picks between them. Adele's "Hello" names no colour and has few mood words, so it waits for the music: in a minor key at a slow tempo it goes deep blue.

A colour named in the line being sung tints the picture for ten seconds on its own, then the song's colour returns. If a second colour is nearly as strong as the first, the palette runs between the two ("Gold and night" for BTS's "Dynamite").

It is a word list, not a translator (`src/wordcolor.js`), so it knows those languages and only the words in it; words that look like colours but are not (明白, "understand", contains 白, "white") are set aside. Switch it off with **Colors from the words** in Settings, `?words=0`, or the Palette menu in the Mac app.

## Song ID

With the microphone or a shared tab, phosphene names what is playing. Two things can name a song: its own **song library**, which knows the songs this device has heard before by their sound and names them in two or three seconds with no lookup at all, and a recognition service for everything else. When a song is named:

- a now-playing card slides in at the top right with the cover, title, artist, tempo and key, for a few seconds when a song is named or changes, never on a timer; the dock only ever shows the source
- the palette eases toward the cover's two most vivid colours, unless the song's words chose its colours
- the Vinyl label and the Oracle's iris show the artwork
- the lyrics start, in time

**A song it has not heard before.** After four seconds of music it fingerprints the audio and asks the service; with no match it tries again with eight and then twelve seconds, then backs off. A first answer from four seconds is shown at once and checked again with eight, and twice more in the first half minute, because an intro can belong to two songs (a track that samples it, a remix, an instrumental) and the service cannot tell which until they part. The lyrics and the colours from the words wait for that second opinion. If a later answer says the music has been another song all along (it is exactly where the clock says the first one would be, and nothing skipped), that is a correction, not a change: the name is replaced and the library moves what it learned to the right song, so next time it gets it right from the first seconds even where the service does not.

**While a song plays.** Checks you should not notice are quiet: the name, the cover and the lyrics stay up, and only an answer naming another song changes anything. Hints that the song may have changed (the beat grid jumping, a new tempo, a sustained shift in timbre or harmony, a new key) only ever cause a quiet check, of the five seconds that came after them, spaced out more after each false alarm, and a sure name is not dropped for one answer: a second has to agree. "Song" and "Song (Instrumental)" or "Song - Remastered" count as one song, since the service answers with any release of the same audio. The one visible doubt is a **skip**: the audio drops to the noise floor for a fraction of a second and music returns, the signature of pressing Next. Then the cover dims and the lyrics wait while five seconds of the new music are checked, and the answer is the same song, a new one, or "Unknown song". A real silence ends the song. Quiet is judged relative to the running music level, so a faint microphone works the same as a loud tab.

**How few lookups.** A song the library knows costs none. A new song costs nine to twelve across four minutes: the name, its second opinion, two early checks, then a position check every 45 seconds or after a hint, which is what lets the library learn it. The service limits how often one address may ask; when it says so, phosphene stops asking for a couple of minutes (longer each time) and the library carries on by itself.

### The song library

Every song that gets named is remembered by its sound, on your device, so the next time it is recognised at once, followed exactly, and never looked up again. It is the reason Song ID gets faster and more accurate the more you use it.

- **What is kept.** Landmarks: pairs of spectral peaks (two frequencies and the time between them, the idea behind Shazam's original paper), about seventy a second, each filed with the second of the song it was heard at. Around 100 KB for a whole song, the 300 most recently played songs at most, in the browser's IndexedDB (`phosphene-library`). Landmarks cannot be turned back into sound, and the library never leaves the device. No lyrics are kept in it.
- **Naming.** Every second, the last three and six seconds of audio are matched against every song in the library. A song is named when its landmarks line up at one position far more than any other song's do, twice in a row a second apart (or once, overwhelmingly). In the bench below that takes two seconds from clean audio and three through a small noisy speaker, with no wrong names.
- **Following.** For the song on screen the library answers a narrower question every second: is the music still where the clock says it should be? While it is, nothing is asked of the service, hints are ignored, and the position is corrected to within a tenth of a second, which is what the lyrics keep time from. A seek is seen in about two seconds and the lyrics jump with it. A learned song that stops sounding like itself for four seconds is doubted and checked.
- **Learning without mistakes.** Landmarks wait in a queue and are filed only up to a moment when the song's position was confirmed (by the service, or by the library itself) and agreed with the clock. So a seek, a wrong first name or a song change between two checks never files audio in the wrong place; that stretch is simply not learned this time. A stretch the library never heard is not guessed at either: a later verse that sounds like an earlier one does not count as a seek.
- **Two songs, one intro.** When two library songs explain the same audio equally well, neither is named by ear until they part.
- **Forgetting.** "Song library" in Settings says how many songs are known and has a Forget button. `?library=0` turns the library off for a visit. In a private window it works but lasts only for the visit.

Measured on eight real songs (`tools/library-bench.mjs`, which plays them a second at a time, the way the app hears them, and works on any songs you give it): after one play each, 42 of 42 repeat plays from random places were named, none wrongly, in a median of 2 seconds, with the position a median 0.09 s off; through a simulated small speaker with noise, 42 of 42 in a median of 3 seconds. Three minutes of a song the library had never heard produced no name. A seek inside a known song was found in a median of 2 seconds, and a cut straight into another known song in 3.

Why not media keys: the browser cannot see Next or Previous. The system routes them to whichever app is playing, which is Spotify, not phosphene; if phosphene claimed them it would steal your skip. The gap a skip leaves in the audio is the next best thing.

Scenes that show the cover (Vinyl, Oracle) share one confidence value: the art is full while the song is known, greys out while a skip is being checked, and clears when the song is not known. On Vinyl the tonearm sits on the groove while music plays and lifts in silence and while a skip is being checked.

Press `I` to identify right now. The switch in Settings turns it off entirely (remembered).

How it works: the fingerprint is the same compact format the Shazam app sends, generated in a Web Worker from the last few seconds of audio (16 kHz mono, sliding 2048-point spectra, peaks picked against their neighbours in time and frequency, packed into about four kilobytes). A tiny serverless function on Vercel forwards it to the recognition service and returns the title, artist, artwork and genre. The implementation in `src/shazam.js` was written from the public description of the format and checks byte-for-byte against the SongRec reference; it is also about forty times faster than the JavaScript ports it was checked against. The service is free but unofficial, so it may stop working one day without notice.

### Lyrics

Once the song is named, its words can play over the picture, the same in every scene: the line being sung in near-white, the lines before and after it smaller and dimmer, sliding up as the song moves on. It is on by default (the **Lyrics** switch in Settings, the `L` key, or `?lyrics=0` turn it off), and it needs Song ID.

- **Where the words come from.** [LRCLIB](https://lrclib.net), a free and open lyrics database with no key. The song's title, artist and length are sent to a small function (`api/lyrics.js`; the Mac app asks LRCLIB itself), nothing else. Phosphene keeps no lyrics; your browser may keep the reply in its cache for a day, like any page.
- **Keeping time.** The match says where in the song the excerpt began, so the position now is that plus the excerpt's length plus the time since. For a song the library knows, the position comes from the library instead, corrected every second. Time-synced lyrics give each line its second. When only plain lyrics exist the lines are paced evenly across the song, which is a rough guide and no more; when there are none, nothing is shown.
- **Album cut or radio edit.** The same audio often matches two recordings whose timelines differ by the length of an intro, and the service may report the position on either. When LRCLIB has the lyrics for both lengths, the pairing in which both versions show the same line is the right one, and phosphene settles on it.
- **Only when it is sure.** A line is on screen only while the song is known and its name has had its second opinion. Listening, a skip being checked, silence or an unknown song fade it out; quiet checks do not.

How it is drawn: plain type over the canvas (`src/lyrics.js`), a bold grotesque (Figtree, falling back to the system font) with a soft shadow and a faint scrim for legibility. Only transforms and opacity animate, and nothing in it takes the pointer.

## The ears

Two analysers run sixty times a second on a 4096-point spectrum. None of it leaves the device.

**The melodic ear** (`src/tones.js`) is what makes the scenes follow a tune:

- **A musical spectrum.** A linear spectrum gives the whole melodic range about 8% of its width. This one is resampled to two bins per semitone over eight octaves (A1 at 55 Hz to 14 kHz), so every octave gets the same room. Each bin is then whitened: it is measured against the average of the six semitones either side, so notes stand out as peaks while drums and hiss fall away.
- **Chroma.** The same spectrum folded into the twelve pitch classes, whatever the octave.
- **The melody.** The most salient peak between A2 and A6, counting its second, third and fourth harmonics, with a preference for staying near the current note and a long hold before an octave jump is believed. A parabola through the peak gives a pitch finer than the bins. Out come the pitch height, the note's name, a pulse on every new note, a colour (pitch classes laid around the wheel by fifths) and a confidence.
- **History.** One row of the spectrum and of eight features (melody, energy, bass pulse, kicks, note-ons and more) is kept every 1/30 s for 8.5 seconds, scrolling smoothly, so scenes can draw time: ridgelines, terrain, rings travelling down a tunnel or out across a record.

The **Melody** setting scales how hard the tune moves things.

**The rhythmic ear** (`src/features.js`):

- **Onsets.** Spectral flux (positive change in log magnitude) in three bands, each against an adaptive threshold. Kick, snare and hat envelopes drive the scenes separately.
- **Levels.** Bass, mid and high come from true band power, so a kick that is 6 dB louder really is twice as big. (They used to come from the analyser's byte spectrum, which is logarithmic and clips at -30 dB: on a loud tab the bass sat pinned at full.)
- **Tempo.** The full-band onset envelope is resampled to 50 Hz and kept for ten seconds. Every half second its autocorrelation is scored over 60 to 200 BPM with harmonic support and a soft prior around 122 BPM. A new tempo has to win three runs in a row, and octave errors are resolved toward the current tempo.
- **Beat phase.** Every quarter second the last eight beats of the envelope are scored against every phase offset; the beat anchor eases toward the winner. From that: a phase ramp, a pulse on every predicted beat, and a continuous beat count that scenes use to scroll grids exactly one step per beat.
- **Bars.** The beat index (mod 4) where kicks land hardest is the downbeat. Auto-cycle waits for a downbeat after eight bars, so scene changes feel like edits.
- **Drops.** A sudden lift of 1.9x on a kick after a build triggers a drop: colour shift, a new scene, extra bloom.
- **Key.** A chroma vector is averaged over a few seconds and correlated against Krumhansl-Schmuckler major and minor profiles. With **Key colors** on, the palette drifts toward the key.

## Using it

<table>
  <tr>
    <td width="50%"><img src="docs/images/welcome.jpg" alt="Choose an audio source"></td>
    <td width="50%"><img src="docs/images/settings.jpg" alt="Settings"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/images/scenes.jpg" alt="The scene list, opened from the dock"></td>
  </tr>
</table>

Pick a source on the first screen:

- **Browser tab** (best). Play music in another tab (Spotify Web Player at open.spotify.com, YouTube, SoundCloud, Bandcamp), click Browser tab, choose that tab and turn on "Share tab audio". The visualizer gets the clean digital signal. Chrome, Edge and Arc on desktop. Safari cannot share tab audio.
- **Microphone**. Hears anything playing out loud, including the Spotify and Apple Music desktop apps. Works on phones.
- **Audio file**. Pick or drag in an MP3, WAV, FLAC or M4A. It plays through your speakers with a scrub bar.
- **Just watch**. A built-in silent beat, no permissions needed.

Click the scene's name in the dock (or press `S`) for the list of all scenes.

Settings: sensitivity, trails, **goo** (how much everything melts), **melody** (how hard the tune moves things), symmetry, quality, frame rate, palette (with the scenes, every so often, or one you pin), look, the pulse and its readout, starting on a random scene, auto-cycle, the song card, Song ID, lyrics, colors from the words, the song library, key colors.

Keyboard: `1` to `9`, `0`, `-` and `=` jump to scenes 1 to 12, hold `Shift` for 13 to 24. `S` lists all the scenes, `←` `→` or `Space` change scene, `A` toggles auto-cycle, `C` shifts the colours, `P` steps the palette, `G` steps goo (off, medium, max), `I` names the song, `[` `]` change the symmetry, `↑` `↓` change sensitivity, `F` fullscreen, `H` hides everything, `?` lists all of this.

Touch: swipe sideways to change scenes, tap to show or hide the controls, double-tap for fullscreen where the browser allows it.

<p align="center">
  <img src="docs/images/phone-welcome.jpg" alt="Phone, source picker" width="32%">
  &nbsp;
  <img src="docs/images/phone-mandala.jpg" alt="Phone, Spectral Mandala" width="32%">
</p>

### URL options

Handy for streaming (OBS browser source), projectors and sharing a look:

| Parameter | Effect |
|---|---|
| `?scene=singing-sand` | Start on a scene, by name or number (1 to 26), and skip the source picker |
| `?ui=0` | Clean output: no dock, no toasts, demo beat. Good for OBS |
| `?auto=0` | Stay on one scene |
| `?colors=0.45` | Fix the starting palette (0 to 1). Otherwise it is random each visit |
| `?goo=0.8` | Set the melt amount (0 to 1) |
| `?melody=1.5` | How hard the melody moves things (0 to 2) |
| `?palette=acid` | Hold one palette: rainbow, acid, orchid, ember, candy, lagoon or coral |
| `?np=1` | Keep the now-playing card in clean mode (for a stream overlay) |
| `?library=0` | Song ID without the song library for this visit (nothing learned, nothing named by ear) |
| `?debug` | Log Song ID's states and clues to the console, expose `window.phosphene` |
| `?demo` | Skip the source picker and start on the demo beat |

Example: `https://phosphene-viz.vercel.app/?scene=canyon&ui=0&auto=0&goo=0.7`

## How it works

<p align="center"><img src="docs/images/pipeline.svg" alt="Audio in, analyser, features, scene shader with feedback buffer, display pass" width="100%"></p>

- **Audio in.** Tab audio comes from `getDisplayMedia` (the video track is dropped right away, and the visualizer stays in front instead of Chrome jumping to the shared tab), the mic from `getUserMedia` with echo cancellation, noise suppression and auto gain turned off so the music is not mangled. Files go through a `MediaElementSource`. Live sources are never connected to the speakers, so there is no feedback loop. An `AudioWorklet` tap keeps the last fifteen seconds of raw audio for Song ID.
- **Textures.** Each frame the scenes get the log spectrum (192 x 1, mip-mapped so a scene can ask for a band's average), chroma (12 x 1, wrapping), the waveform (1024 x 1, auto-gained) and a 256 x 256 history ring: 8.5 seconds of spectrum and features.
- **Scene programs.** Each scene is its own GLSL ES 3.00 program (shared prelude plus one function plus the feedback pass), compiled on first use and pre-warmed for the next scene. Feedback lives in two ping-ponged half-float render targets. A scene can lower the feedback per pixel to keep part of the picture crisp (the record, the road, the lake) and can read the previous frame, which is how the lake and the wet road get their reflections for one texture fetch.
- **Simulations** (`src/sim.js`). A scene can own a world that lives between frames, all on the GPU: a field (a grid of cells, for fluids, chemistry and scent trails) and grains (512 x 512 particles whose positions live in a texture). Each step the grains move, mark the field, and the field evolves, a fixed sixty times a second whatever the display does. The world is thrown away when the scene leaves. A device without float render targets skips these scenes.
- **The figure of the moment** (`src/figures.js`). Twenty-five modes of a vibrating plate in order of pitch. The melody picks one, holds it for at least two beats so the eye can read it, and crosses to the next. Singing Sand and Resonance share it, and so do all the displays of the Mac app.
- **Display pass.** The frame's mip chain is generated once and read several ways: level 0 for the picture, the middle levels for clarity and bloom, the 1 x 1 top level for auto exposure. Then a lens that breathes with the bar, chromatic aberration that grows with the kick, thin-film iridescence, tone mapping, grain and a vignette.
- **Resolution.** The canvas stays at display resolution; the feedback buffers scale with the quality setting and per scene (the raymarchers render a little smaller). In Auto the renderer watches the frame time and steps the buffers down or back up; when a smaller picture is no faster (Low Power Mode holds everything to 30 frames a second) it goes back to a sharp one. The picture runs at sixty frames a second at most, on the website and the Mac alike, so trails last equally long on both. The picture is carried across a change of size, so it never flashes.
- **Song ID.** `src/songid.js` decides what is playing and when to ask, `src/songid-worker.js` runs the song library (`src/library.js`, stored in IndexedDB) on every second of audio and fingerprints off the main thread with `src/shazam.js`, `api/recognize.js` relays to the recognition service, `api/art.js` relays artwork with CORS headers so its pixels can be read for the palette and uploaded as a texture.

No frameworks and no build. The whole app is `index.html` plus the ES modules in `src/`, and two small serverless functions in `api/`.

### Performance

GPU time per frame at 2560 x 1600 on an M2 Max (`?debug`, then `phosphene.bench()` in the console). Sixty frames a second allows 16.7 ms.

| Scene | GPU time |
|---|---|
| Resonance | 0.8 ms |
| Chladni | 1.0 ms |
| Ink | 1.0 ms |
| Living Skin | 1.0 ms |
| Mycelium | 1.3 ms |
| Singing Sand | 1.4 ms |
| Cymatics | 1.8 ms |
| Event Horizon | 2.1 ms |
| The heaviest, Aurora | 2.6 ms |

The simulations are cheap because their worlds have a fixed size: more pixels only cost more in the drawing.

## Run it locally

```sh
git clone https://github.com/maxsorto/phosphene.git
cd phosphene
node serve.mjs
```

Then open http://localhost:8765. It needs to be served (not opened as a file) because browsers only allow mic and tab capture on `localhost` or HTTPS. The Node server also runs the two `/api` functions, so Song ID works locally. On a Mac you can also double-click `Launch Phosphene.command`, which finds a free port, starts the server and opens Chrome.

For working on scenes with real music there is `dev.html`: it shares a tab's audio once in an outer page and runs the app in a frame, so the app can be reloaded as often as needed without picking the tab again. `?debug` logs Song ID's state machine and exposes `window.phosphene` (the audio engine, renderer, uniforms and a `bench()`).

Deploying is just Vercel: `vercel --prod` from the repo root, no settings needed. The `api/` folder becomes serverless functions automatically.

## What's next

- **Liquify.** The engine can already draw a copy of the wallpaper image and push it around as the visualizer takes over; the app does not use it yet because macOS does not reliably say which image is on the desktop.
- **Syphon and NDI output** from the Mac app, so VJ tools (Resolume, VDMX, OBS) can take the visuals as a video source.
- Preset sharing by link, clip recording (canvas capture to video), MIDI and OSC control for live sets, and lyrics-aware moments once the song is named.

Pull requests are welcome. A new scene is one entry in `src/scenes.js` (or `src/scenes-living.js` if it simulates something): a name, a blurb, a `vec3 scene(vec2 p)` function and optionally its feedback settings, plus its name in `ORDER`.

## How long it took

v1 was built in one Claude Code session on 25 Oct 2026: 44 minutes from "find or make the coolest psychedelic audio visualizer i can use for my mac" to the deployed twelve-scene app (Claude Opus 5.5).

v2 (eleven new scenes, the rhythmic feature extractor, Song ID with its fingerprinter and serverless relay, the goop feedback, album palettes) was a second session on 5 Nov 2026 with Claude Fable 5.1, from "lets take it to the next level" and "think goop wizard".

v3 (the melodic ear and a melody-driven rewrite of every scene, rebuilt Aurora, Pulsar, Vitals, Vinyl, Neon Horizon and Wormhole, palettes, and a renderer about twice as fast) was done on 14 Nov 2026 with Claude Fable 5.2, tuned against a YouTube tab playing live through the dev host.

v4 (seven new scenes, four of them live simulations, a new running order, six scenes retired, the scene list, and the website and the Mac app brought level) was done on 27 Dec 2026 with Claude Opus 5.6, from "let's take this to the next level" and "make some dope ass ones too".

## Repository layout

- `index.html` the app shell (welcome screen, dock, scene list, settings)
- `src/scenes.js` the drawn scenes, GLSL plus feedback settings, and the running order
- `src/scenes-living.js` the v4 scenes, simulated and not
- `src/sim.js` the simulation layer: fields and grains on the GPU
- `src/figures.js` the Chladni figure of the moment
- `src/shaders.js` the shared GLSL prelude, feedback, simulation and display passes
- `src/renderer.js` WebGL2 setup, per-scene programs, textures and the history ring, mips, adaptive resolution, the benchmark
- `src/audio.js` sources, analysers, the audio tap, band levels, the demo groove
- `src/tones.js` the melodic ear: log spectrum, chroma, melody tracking
- `src/features.js` the rhythmic ear: onsets, tempo, beat phase, bars, drops, key
- `src/shazam.js` the recognition fingerprint (also runs in Node)
- `src/songid.js` and `src/songid-worker.js` the Song ID state machine and off-thread fingerprinting
- `src/library.js` the song library: landmarks, matching, following a song, and learning (also runs in Node)
- `src/wordcolor.js` colours from the words: colour words, things and moods in about twenty languages, and the music's mood
- `src/lyrics.js` the lyrics layer: fetching, timing against the song's position, and the type on screen
- `src/spectrum.js` a JavaScript spectrum analyser, for audio pushed in by the Mac app
- `src/palette.js` palette presets and album art to palette
- `src/main.js` UI, controls, gestures, URL options and the frame loop
- `src/styles.css` the interface
- `api/recognize.js`, `api/art.js` and `api/lyrics.js` the Vercel functions
- `tools/library-bench.mjs` measures the song library on real songs
- `serve.mjs` local server with the API functions, no dependencies
- `dev.html` development host that keeps a shared tab's audio across reloads
- `wallpaper/` the Mac desktop wallpaper app: `Sources/App.swift` (menu bar, when to wake and sleep), `Engine.swift` (the desktop window and web view), `AudioTap.swift` (hearing the Mac), `build.sh`, `setup-signing.sh` (a one-time local signing identity)
- `docs/` README images, the diagram and the cover art source (`docs/cover/cover.html`)

## License

MIT, see [LICENSE](LICENSE). Spotify, YouTube, SoundCloud, Apple Music and Shazam are trademarks of their owners. This project is not affiliated with any of them; it only listens to audio your browser already plays, and Song ID uses a public recognition endpoint that is not an official API.
