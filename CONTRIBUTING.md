# Contributing

1. `npm install`, then `npm run dev`.
2. Before opening a PR: `npm run lint && npm run typecheck && npm test` (and `npm run test:e2e` for UI changes).
3. Keep the app 100% local: no network calls, no telemetry. The CSP forbids remote content on purpose.
4. Deletion safety lives in `src/main/safety.ts` and `src/main/deletion.ts`; changes there need tests.
5. UI strings go in both `src/renderer/src/i18n/en.json` and `fr.json` (a unit test checks they match).
6. Colours come from the tokens in `src/renderer/src/styles.css`; avoid hard-coded colours in components.
