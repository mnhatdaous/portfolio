# Dao Minh Nhat · portfolio

A portfolio as a 3D room: a study on a hill above a lake, on Sài Gòn time. The iMac is **About**, the cork board
**Work**, the bookshelf **Stack** and the iPhone **Online**, and most other things do something when clicked. The day
follows Sài Gòn's clock, the view follows the seasons, the room dresses up for the year's occasions as the calendar marks
them (a Christmas tree in December), and the welcome line gives the city's real weather. A plain page
(**LO-FI**) has the same content for search engines, screen readers and slow GPUs.

**Live:** https://mnhatdaous.github.io/portfolio/

Next.js 16 (static export), React Three Fiber and three.js. There are no 3D models: everything is drawn in code, apart
from three public-domain paintings. The sounds are made with Web Audio, except the music in `public/audio/`.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run build      # static site in out/
```

Every push to `main` deploys to GitHub Pages under `/portfolio/` ([`pages.yml`](.github/workflows/pages.yml)). To try
that build locally, run `PAGES_BASE_PATH=/portfolio npm run build` and serve `out/` at `/portfolio/`.

## Edit it

- **Content:** [`content/profile.ts`](content/profile.ts) holds everything the site says (name, about, jobs, skills,
  links) and the music. The room and the plain page both read it.
- **Code:** the room is in `components/room/`: `scene/` (a file for each thing), `camera/` (stations and flights),
  `hud/` (menu, cards, welcome screen) and `lib/` (clock and seasons, weather, sound). The plain page is
  `components/StaticSite.tsx`, and `app/layout.tsx` picks which one to show before first paint.

## URLs and keys

| Add to the address | To see |
|---|---|
| `#about` `#work` `#stack` `#online` | a section |
| `#calendar` `#window` | the calendar, or the view, close up |
| `?lofi=1`, `?room=1` | the plain page (remembered), or the room again |
| `?time=7:30`, `?time=dusk` | another time of day |
| `?season=winter` | another season |
| `?date=03-15` | another day of the year, with its season and occasions |
| `?occasion=kites` | one of the occasions (`christmas`, `tet`, `kites`, `rainbow`, `boats`, `balloons`, `midautumn`, `halloween`) |
| `?speed=600` | the day going by 600 times as fast |

Keys: `1`–`4` sections, `Esc` back to the room, `←` `→` turn or flip through, `+` `−` `0` zoom.

## Credits

Paintings: public-domain scans from Wikimedia Commons. Weather: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0).
Fonts: Be Vietnam Pro, JetBrains Mono and Patrick Hand (SIL Open Font License).
