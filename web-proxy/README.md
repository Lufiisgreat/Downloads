# Simple Web Proxy

1. Create the project folder and files (see repository).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start (optionally specify a port):
   ```bash
   PORT=3000 npm start
   ```
4. Open http://localhost:3000 (or your chosen port) and enter a URL.

**Cloud deployment**

- To containerize the proxy, use the provided `Dockerfile`:
  ```bash
  docker build -t web-proxy .
  docker run -p 3000:3000 web-proxy
  ```
- You can push the image to any registry (Docker Hub, ECR, GCR) and
  deploy it on Kubernetes, ECS, Cloud Run, etc.
- The app reads `PORT` from the environment (default 3000) and also
  supports `CACHE_TTL` if you want to tune caching duration in a cloud
  environment.

### Cloudflare Workers
This repository also includes a Worker script (`worker.js`) which can be
used to run the proxy on Cloudflare's edge network without needing a
Node runtime.  See the section below for Pages-specific deployment.

1. Install Wrangler: `npm install -g wrangler`.
2. Authenticate: `wrangler login` (opens browser).
3. Build & publish:
   ```bash
   cd web-proxy
   wrangler publish --env production
   ```
4. The worker will be available at `https://<your-namespace>.workers.dev`.
   You can bind a custom domain via the Cloudflare dashboard.

The Worker uses Cloudflare's `caches.default` for caching HTML pages and
rewrites links using a lightweight regex-based transformation.  It also
reuses the same header/spinner injection logic.

The provided `wrangler.toml` is a starting point; adjust `name`/`main`
fields, add KV namespaces for persistent storage, or configure routes in
`[routes]` sections.

> Note: because Workers have CPU and execution time limits (~10ms free,
> 50ms paid), the streaming/rewrite logic is intentionally minimal.

### Cloudflare Pages
This repo also contains a Pages-ready frontend in `pages/` and a
Pages Function at `pages/functions/fetch.js`. To deploy:

1. Create a new Pages project on the Cloudflare dashboard and connect
   it to this GitHub repo, or use the CLI:
   ```bash
   wrangler pages project create web-proxy-pages --branch=main
   wrangler pages publish ./pages --project-name=web-proxy-pages
   ```
2. The site will be live at `https://<random-id>.pages.dev` (set up a
   custom domain in the dashboard if you like).
3. The form on the root page submits to `/functions/fetch`, which runs
   the same proxy logic as the Worker above.
4. You can enable static asset caching in Pages and configure KV via
   `wrangler.toml` if you need persistent data.

Because Pages automatically serves the contents of `pages` and handles
`/functions/*` with Functions, this gives you a zero‑server approach with
an HTML UI plus edge logic without writing any Node code.

> If you only need the proxy and no static site, you can skip Pages and
> deploy the Worker alone as described above.
- You can also set `CACHE_TTL` (seconds) or adjust `PORT` as needed.

Other ideas:

- Use a managed cache (Redis) by replacing the in‑memory Map with a
  networked store.
- Add health-check endpoints (`/health`) for orchestration systems.

## Features
- Normal URLs are proxied and have links/resources rewritten so you stay within the proxy.
- If you type a simple term without `http://` or `https://` (e.g. `hi`), the server treats it as a Google search query and proxies the search results page.
- Subsequent visits to the same HTML URL within about a minute are served from an in-memory cache to make navigation quicker.

> **Note:** This is a demo HTML‑rewriting proxy for learning and experimentation. It is not secure or production ready.

The proxy injects a simple loading overlay into every page so you get visual feedback while the target content loads.
