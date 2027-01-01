// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { createRequire } from "node:module";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// `bun run build:pages` (Cloudflare Pages): the pages are browser-only, so the site is
// plain files (every address opens index.html) and needs no server. The API lives in backend/, reached at VITE_API_URL.
const staticSite = process.env["STATIC_SITE"] === "1";
const npmEvents = createRequire(import.meta.url).resolve("events/events.js");

export default defineConfig({
  // The wallet library imports "events". The build points that at Node's built-in, which the
  // browser gets as an empty module ("EventEmitter is not a constructor"), so in the browser
  // build it is sent to the npm package of the same name instead.
  plugins: [{
    name: "npm-events-in-browser",
    enforce: "pre",
    resolveId(source) {
      return this.environment.name === "client" && (source === "events" || source === "node:events") ? npmEvents : null;
    },
  }],
  tanstackStart: {
    ...(staticSite && {
      pages: [{ path: "/" }],
      prerender: { enabled: true, autoStaticPathsDiscovery: false },
    }),
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
