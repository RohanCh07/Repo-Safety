# Landing page and report page

Plain HTML, CSS and TypeScript. `pnpm build` writes `dist/`: files with a hash in their name, already compressed, about 95 KB for a first visit including fonts. No framework and no inline code, so the server can send a strict content security policy.

| Path | What it is |
|---|---|
| `src/pages` | HTML. `{{...}}` is filled in by `build.mjs`, `__...__` by the server. |
| `src/styles` | `base.css` has the colours and type, `home.css` and `report.css` one page each |
| `src/scripts` | `home.ts` (forms, tabs, scanner picture) and `report.ts` |
| `src/example` | The made-up project behind `/example`. The report is produced by the real scanner at build time. |
| `site.config.mjs` | Store links. Fill one in when a listing goes live and the page starts linking to it. |

## Design

The idea comes from airport baggage X-ray machines: they show what is in a bag without opening it. Their colours keep their meaning on every page.

| Colour | Meaning |
|---|---|
| Blue `#2a6db0` | Ordinary contents |
| Green `#2f9463` | Code, and "no known traps" |
| Orange `#f08a24` | Starts by itself, or worth a closer look |
| Red `#c81e34` | A detected trap. Never used for decoration. |
| Ink `#0c2340`, tray `#e6eef4` | Text and backgrounds |

Type is Sofia Sans, drawn for the signs of the city of Sofia, with Commit Mono for code and nothing else. The scanner on the first screen is the one showpiece. Everything around it stays quiet.
