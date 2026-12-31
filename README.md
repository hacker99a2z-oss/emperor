# Emperor

Telegram mini app game. `src/` is the site, `backend/` is the server, `pages-assets/` holds the pictures and models.

## Hosting: Cloudflare Pages + SKYHOST + MongoDB

Do it in this order; the two addresses need each other.

1. **MongoDB**: create a database (MongoDB Atlas, or SKYHOST's own MongoDB) and copy its connection string.
2. **Backend on SKYHOST**: new project from this GitHub repository, Root directory `backend`. Variables: see `backend/.env.example` (`BOT_TOKEN`, `MONGODB_URI`, `FRONTEND_ORIGIN`). `https://<backend address>/health` answers `{"ok":true}` when it runs.
3. **Frontend on Cloudflare Pages**: new project from the same repository.
   - Build command: `bun run build:pages`
   - Build output directory: `dist/client`
   - Variable: `VITE_API_URL` = the backend address (used while building, so rebuild after changing it)
4. Put the Cloudflare address into the backend's `FRONTEND_ORIGIN`.
5. In @BotFather set the Mini App address to the Cloudflare address, and use the same address in AdsGram.

Pictures: the site carries its own copies in `pages-assets/`. After changing a picture, run `bun run build:pages` in Lovable once and commit that folder.
