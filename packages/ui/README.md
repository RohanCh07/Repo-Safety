# @repo-safety/ui

The look shared by the browser and VS Code extensions. It follows the landing page: an airport baggage X-ray, where colour carries meaning.

| Colour | Meaning |
|---|---|
| Blue | Ordinary, nothing found |
| Orange | Something to check, or something that starts by itself |
| Red | A detected trap, and nothing else |
| Green | No known traps |

Dark themes use the scanner's inverted view of the same colours. Put `dark` on a parent element to switch; VS Code's own body classes work too.

- `src/ui.css`: colours, type and components. Sizes are in px because the panel also lives inside other people's pages.
- `src/components.ts`: verdict, X-ray, scanning belt, command answer, tabs.
- `src/steps.ts`: turns a report into the six everyday steps.
- `fonts.mjs`: copies the two fonts into a build.

Text always goes in as text, never as HTML, because reports quote hostile files.
