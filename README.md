# Dao Minh Nhat · portfolio

A study on a hill above a lake, on Sài Gòn time. The glass over the desk runs corner to corner and on up
into a sloped glass roof between slim black steel rafters, and the side windows climb with it, so from the middle the
view fills half the circle and the sky shows overhead: maples turning, firs, a town on the shore, the lake and snowy
mountains. A black cat sleeps on the desk under an architect's lamp; pet it. Beside it a pair of silver headphones hangs
on an oak stand. The Mona Lisa, The Starry Night and The Great Wave hang above a big corduroy beanbag, and beside them
a record player on a black steel stand, its records below, plays the music or stops it when you click it. Click any
tree, out through the glass or in its pot, and it shakes: leaves, blossom or snow come down, and sometimes birds fly out.

The day is the real one in Sài Gòn: the sun comes up on the right, crosses in front of the windows and sets on the
left; at sunset the lamps come on (the pendant, the desk lamp and the reading lamp, each also a click to switch), and at
night there are stars, a moon, and the town's windows lit across the lake until its people go to bed. The season
follows the calendar: blossom in spring, deep green in summer, the maples turning in autumn, snow in winter, with
falling leaves, petals, snow or, on summer nights, fireflies. The welcome line gives Sài Gòn's real weather as well as
its time (from [Open-Meteo](https://open-meteo.com/), data under CC BY 4.0); the view keeps to the season whatever the
weather in town.

The site is the room: the iMac is **About**, the cork board is **Work**, the bookshelf is **Stack** and the iPhone
is **Online**. From the middle of the room you can turn all the way round; click one of them and the camera flies to it
and an info card opens beside it. The same content is also a plain page (the **LO-FI** button) for search engines,
screen readers and slow GPUs.

Built with Next.js 16 (static export), React Three Fiber and three.js. Everything is drawn in code: there are no 3D
models, and the only images are the three paintings, small prints of public-domain scans from Wikimedia Commons in
`public/art/`. The one recording is the music, an hour-long chill mix in `public/audio/` that loops (AAC, about
46 MB, levelled to about -19 LUFS and only loaded once it plays); the wind, the birds, the lake and the cat, and the needle
setting down on the record, are made with Web Audio.

Live at **https://mnhatdaous.github.io/portfolio/**

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # static site in out/, ready for Cloudflare Pages, Vercel, GitHub Pages…
```

## Deploy

Every push to `main` builds the site and publishes it to GitHub Pages
([`.github/workflows/pages.yml`](.github/workflows/pages.yml)). Pages serves it under `/portfolio/`, so the workflow
builds with `PAGES_BASE_PATH=/portfolio`, which becomes Next's `basePath`. The page's own links are relative
(`./?lofi=1`), so they need no prefix. To try the Pages build locally, run `PAGES_BASE_PATH=/portfolio npm run build`
and serve `out/` at `/portfolio/`.

## Change the content

Everything the site says is in [`content/profile.ts`](content/profile.ts): the jobs (one sticky note each on the cork
board), the skills (one book each), the links, and the music the bottom bar plays (a file in `public/audio/`). Both the
room and the plain page read from it.

Still to do:
- if you want your name with diacritics on the site, change `profile.name`

## How the 3D movement works

All in [`components/room/camera/`](components/room/camera/):

- **Home turns all the way round.** In the middle of the room the orbit target sits 15 cm in front of the eye, so a
  drag turns the head instead of circling an object, with no limit on the turn. A scroll turns it too. The view
  stays level: it never tilts up to the ceiling or down to the floor. The drag grabs the room, as in a
  panorama, and the lens widens. Coming back from a station, you face the thing you just left.
- **Stations, not hand-placed cameras.** Each page registers its object (`registerStation`). `frameFor()` measures
  the object's bounding box and backs the camera away along the station's direction until the box fits the part of
  the screen the card leaves free. Move an object and its page re-frames itself. On a short screen (a phone, above
  the card) the bookshelf can't be seen whole at a size you can read, so the camera frames the row with the chosen
  book from side to side, and glides to another row when you pick a book on it.
- **Two cameras.** `rig` is driven by OrbitControls and by flights. The rendered camera copies it, stays inside the
  walls, slides sideways with `setViewOffset` so the object sits beside the card, and drifts a few millimetres like a
  handheld camera.
- **Flights.** Target and position ease together over 1.35 s (ease-in-out cubic), timed on the wall clock. A big turn
  (say, from facing the desk to the board) uses two overlapping moves on one clock: the head turns first, then the
  camera walks over (2.6 s).
- **Limits.** Each station allows a little orbiting around its pose. Limits loosen during a flight and settle on
  landing, so nothing snaps.
- **Deep links.** `/#work` starts in the middle of the room, then flies to the board. With *prefers-reduced-motion*,
  every move is an instant cut.

## The view

[`components/room/scene/Outside.tsx`](components/room/scene/Outside.tsx) paints it in shaders and instanced meshes. Everything sits
within 215 m, so the depth buffer stays precise; from that far, walking round the room moves it by less than a degree,
which reads as far away.
- the time and the season: [`components/room/lib/sky.ts`](components/room/lib/sky.ts) keeps Sài Gòn's clock, works out
  where the sun and the moon are, and blends keyframed looks (night, before dawn, sunrise, morning, noon, afternoon,
  golden hour, sunset, dusk) into the colours of the sky, the lake, the mountains and the light in the room
- the sky: a gradient, a glow toward the sun and along the horizon as it rises and sets, the sun's disc, stars and a
  moon at night, and streaks of cloud on a layer overhead
- mountains and hills: ridgelines drawn on cylinders around the room, with snow above a wandering snowline and haze
  low down
- the lake: glints where the sun, or the moon, would reflect
- a hillside running down from a bluff, so the treetops sit below the window line, and a town on the shore
- the trees, in [`components/room/scene/Trees.tsx`](components/room/scene/Trees.tsx): spruces with tiers of drooping
  branches, each a card of needles round a dark core, and maples whose crowns are clumps of leaf cards (in winter, bare
  twigs with snow along them), all drawn on canvases, lit through when the sun is behind them, swaying slowly. A click
  on the glass shakes the tree behind it. Their colours, the hillside's, the snowline and the snow on the roofs and the
  branches follow the season
- the air: falling snow, leaves or blossom, or fireflies on summer nights, as points drawn in a shader

## Map

| Where | What |
|---|---|
| `app/layout.tsx` | fonts, the title and link-preview tags, and the boot script that picks the room or the plain page before first paint |
| `public/og.jpg` | the picture link previews show (1200 × 630: the profile photo, name and role) |
| `components/StaticSite.tsx` | the plain (lo-fi) page |
| `components/room/Experience.tsx` | the canvas, keyboard, back/forward |
| `components/room/store.ts` | page state, selection, lamps |
| `components/room/hud/Hud.tsx` | menu, cards, hover labels, the welcome gate |
| `components/room/hud/Music.tsx` | the music's button in the bottom bar, and its `<audio>` element |
| `components/room/scene/` | the room and its glass roof, the desk and its things, the cat, the board, the bookshelf, the wall calendar (a picture of the lake for every month), the paintings and the record player, the view outside |
| `components/room/lib/sky.ts` | the room's clock and season, the sun and the moon, and the colours of the hour |
| `components/room/lib/weather.ts` | Sài Gòn's weather now, for the welcome line: one call to Open-Meteo a visit, kept for 15 minutes, left out if it fails |
| `components/room/lib/audio.ts` | wind in the trees, birds, the lake, the cat's purr and meow, the needle on the record, a shaken tree's rustle and the birds it flushes, all made with Web Audio |
| `components/room/lib/music.ts` | the music: starts on ENTER with sound on, fades with the sound switch, paused by its button or the record player |

## Keys and URLs

`1`–`4` sections · `Esc`, or a click anywhere outside the thing you're looking at, back to the room ·
`←` `→` turn round in the room, look along the view from the window, or flip through notes, books and the calendar's year ahead ·
`+` `−` zoom in and out (or pinch, ctrl/⌘ + scroll, or the − + buttons in the bottom bar), `0` back to 1× ·
`/#about` `/#work` `/#stack` `/#online` open a section, `/#calendar` the calendar close-up · `?lofi=1` plain page (remembered) · `?room=1` the 3D room ·
`?time=7:30` (or `dawn`, `morning`, `noon`, `afternoon`, `evening`, `sunset`, `dusk`, `night`) another time of day ·
`?season=spring` (`summer`, `autumn`, `winter`) another season · `?speed=600` the day going by 600 times as fast.

Without WebGL 2, or with a software renderer, visitors get the plain page with a link into the room.
