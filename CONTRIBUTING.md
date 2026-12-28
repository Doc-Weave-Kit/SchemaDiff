# Contributing

Use synthetic, minimal fixtures only. Read docs/architecture.md and docs/coverage.md. Run `npm ci`, `npm run check` and `npm test`. Keep application sources in strict TypeScript under `src/`. Tests consume the freshly built ES modules in `dist/`. Include failure cases for every parser change. Never mark a generator verified without independent live integration evidence. Record unsupported cases in TODO.md and test evidence in PROGRESS.md.
