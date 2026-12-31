// Builds the site for Cloudflare Pages into dist/client (bun run build:pages).
// The pictures and models live on Lovable's asset store, whose addresses only work on Lovable, so the
// ones the game uses are kept in pages-assets/ and copied in. After changing a picture run it once in
// the Lovable sandbox: whatever is missing is fetched from the dev server into pages-assets/.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";

const OUT = "dist/client";
const STORE = "pages-assets";
const DEV_SERVER = "http://localhost:8080";

for (const old of ["dist", ".output"]) rmSync(old, { recursive: true, force: true });
// The preset is named because the build tool otherwise sees it is on Cloudflare Pages and writes a server instead.
const built = spawnSync("bun", ["run", "build"], { stdio: "inherit", env: { ...process.env, STATIC_SITE: "1", NITRO_PRESET: "cloudflare-module" } });
// Outside Lovable the build tool puts the site in .output/public.
if (!existsSync(OUT) && existsSync(".output/public")) {
  mkdirSync(dirname(OUT), { recursive: true });
  renameSync(".output/public", OUT);
}
if (built.status !== 0 || !existsSync(join(OUT, "index.html"))) process.exit(built.status || 1);

const files = (dir: string) => readdirSync(dir, { recursive: true, encoding: "utf8" });
const used = new Set<string>();
for (const name of files(OUT)) {
  if (/\.(js|css|html)$/.test(name)) for (const [url] of readFileSync(join(OUT, name), "utf8").matchAll(/\/__l5e\/assets-v1\/[\w./-]+/g)) used.add(url);
}
for (const url of used) {
  const kept = join(STORE, url), target = join(OUT, url);
  if (!existsSync(kept)) {
    const response = await fetch(DEV_SERVER + url).catch(() => null);
    if (!response?.ok) throw new Error(`${url} is not in ${STORE}/. Run "bun run build:pages" in Lovable once and commit ${STORE}/.`);
    mkdirSync(dirname(kept), { recursive: true });
    writeFileSync(kept, new Uint8Array(await response.arrayBuffer()));
  }
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(kept, target);
}
for (const name of existsSync(STORE) ? files(STORE) : []) {
  if (/\.\w+$/.test(name) && !used.has(`/${name}`)) rmSync(join(STORE, name), { recursive: true });
}
// Worker files the build also writes; Cloudflare Pages must not pick them up.
rmSync(".wrangler/deploy", { recursive: true, force: true });
for (const server of ["dist/server", ".output"]) rmSync(server, { recursive: true, force: true });
console.log(`Cloudflare Pages site ready in ${OUT} with ${used.size} pictures and models.`);
