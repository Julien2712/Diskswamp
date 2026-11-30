# DiskSweep

Open-source, **100% local** disk space manager. See which drives, folders and files take the most space, then clean up safely. No telemetry, no network access: nothing leaves your computer.

> Status: early development (step 1: project foundation).

## Stack

Electron · Vite (electron-vite) · React 19 · TypeScript (strict) · Tailwind CSS v4 · HashRouter · i18next (FR/EN) · Vitest · Playwright · GitHub Actions

## Planned features

1. Automatic detection of all drives and partitions (used/free space)
2. Fast recursive scan in worker threads with live progress
3. Folder view sorted by size: expandable tree and clickable treemap
4. Delete from the app, with confirmation and Recycle Bin by default
5. Highlights: biggest files and folders, known caches, old downloads

## Development

```bash
npm install
npm run dev        # run the app
npm run lint
npm run typecheck
npm test           # unit tests (Vitest)
npm run test:e2e   # end-to-end tests (Playwright + Electron)
npm run dist       # package the app
```

Windows is the primary target; the code is kept portable for macOS and Linux.

## License

[MIT](LICENSE)
