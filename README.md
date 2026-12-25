# jake-sans

Static frontend built with Vite, React and TypeScript, served from GitHub Pages at
https://mcoppolino.github.io/jake-sans/.

The page is a browser terminal (`@xterm/xterm`) with a Leaflet map view. It holds no
secrets: every command runs on a private API, and the browser only receives command
output and content that has already been unlocked.

## Develop

```sh
npm install
npm run dev
```

`npm run dev` serves a mock API from the Vite dev server (`mock/`), with fictional
placeholder data and the placeholder login `user` / `mock`. The mock is server middleware only and never
ships in the bundle.

## Test

```sh
npm test               # unit tests (API client, line editor)
npx playwright install chromium
npm run test:e2e       # headless end-to-end run against a mock-mode production build
```

## Build

```sh
npm run lint
VITE_API_BASE=https://<api-host> npm run build   # outputs dist/
npm run check:dist                               # fails if mock content reached dist/
# Optionally add private strings to check for, one per line:
# CHECK_DIST_FORBID="$(cat ~/private-strings.txt)" npm run check:dist
```

Without `VITE_API_BASE` the build shows the offline splash.

Every push to `main` builds and deploys through `.github/workflows/deploy.yml`, which
reads `VITE_API_BASE` from the repository's Actions variables.
