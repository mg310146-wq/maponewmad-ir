# PROJECT NEWMAD

Static showcase for **maponewmad.com** — Mapo Newmad, Mapo-daero 26, Seoul.

Three pages, each self-contained (no CDN, web fonts, or external requests):

- `/` — entry: choose institutional or private (Korean / English)
- `/institutional/` — 145-unit bulk sale, seven languages, floor explorer, `plans/`
- `/private/` — unit-by-unit sale for private buyers: available units, plans, prices
  (English / Korean / Simplified & Traditional Chinese / Japanese)

- `/preview/3d/` — internal concept draft (noindex): drone hero film + interactive
  Three.js tower (B7–20F), day / dusk / night lighting, click a floor to zoom in and read
  the 145-unit register. Three.js r160 is vendored under `preview/3d/vendor/`; no CDN.

- Custom domain is declared in `CNAME`
- No build step; the repository root is the site
