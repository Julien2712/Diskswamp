# Logo & icon

Drop your own files here, keeping these names, then run `npm run logo`:

| File          | Used for                                                    |
| ------------- | ----------------------------------------------------------- |
| `logo.svg`    | Logo shown in the app sidebar (square mark works best)      |
| `logo.png`    | Optional PNG version of the logo (README, website…)         |
| `icon.svg`    | Application icon source                                     |
| `icon.png`    | Application icon, **at least 512×512** — window + installers |

`npm run logo` copies them where the app expects them (`src/renderer/src/assets/brand/`
and `build/`). `npm run dev`, `npm run build` and `npm run dist` call it automatically.
electron-builder derives the `.ico` / `.icns` files from `build/icon.png`.
If `icon.png` is missing but `icon.svg` exists, a PNG is rendered from the SVG.
