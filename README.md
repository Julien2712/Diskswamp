# DiskSweep

Open-source, **100% local** disk space manager. See which drives, folders and files take the most space, then clean up safely. No telemetry, no network access: nothing leaves your computer.

> Status: first complete version — drives, fast scan, explorer + treemap, safe deletion, insights, light/dark theme, FR/EN.

## Stack

Electron · Vite (electron-vite) · React 19 · TypeScript (strict) · Tailwind CSS v4 · HashRouter · i18next (FR/EN) · Vitest · Playwright · GitHub Actions

## Features

1. Automatic detection of all drives and partitions (used/free space)
2. Fast recursive scan in worker threads with live progress
3. Folder view sorted by size: expandable tree and clickable treemap
4. Delete from the app, with confirmation and Recycle Bin by default
5. Highlights: biggest files and folders, known caches, old downloads

## Your own logo

Put `logo.svg`, `logo.png`, `icon.svg` and `icon.png` (≥ 512×512) in the `logo/` folder and run `npm run logo`
(done automatically by `dev`, `build` and `dist`). See [`logo/README.md`](logo/README.md). The brand colour is
the `--accent` token in `src/renderer/src/styles.css`.

## Development

```bash
npm install
npm run dev        # run the app
npm run lint
npm run typecheck
npm test           # unit tests (Vitest)
npm run test:e2e   # end-to-end tests (Playwright + Electron)
npm run logo       # sync logo/ into the app and installers
npm run dist       # package the app
```

Windows is the primary target; the code is kept portable for macOS and Linux.

## Scan modes

- **Standard** (all platforms, no special rights): parallel folder-by-folder walk in worker threads. Unreadable folders (permissions) are counted and listed, never fatal.
- **Fast** (Windows, NTFS drives, administrator): reads the NTFS Master File Table directly, like WizTree, so a whole drive is scanned in a few seconds. DiskSweep offers to restart as administrator when it detects it would help; the volume is only ever opened read-only, and nothing leaves your computer. If anything goes wrong it silently falls back to the standard mode.

Set `DISKSWEEP_WORKERS=<n>` to tune the number of workers of the standard mode.

Known limits of the fast mode: files whose data attribute is stored in an extension record use the size cached in the directory entry; alternate data streams are ignored; hard links are counted once.

## License

[MIT](LICENSE)
