# Emperor

Telegram mini app game.

| Folder | What it is | Runs on |
| --- | --- | --- |
| `frontend/` | The game players see | Cloudflare |
| `backend/` | Checks players and keeps balances | SKYHOST |
| `backend/database/` | The MongoDB connection and what is saved ([details](backend/database/README.md)) | MongoDB |

The two folders share nothing and are deployed separately, both from this repository.

## Going live

Do it in this order; the two addresses need each other.

1. **MongoDB**: create a database (MongoDB Atlas, or SKYHOST's own MongoDB) and copy its connection string.
2. **Backend on SKYHOST**: new project from this repository, Root directory `backend`. Variables: see `backend/.env.example` (`BOT_TOKEN`, `MONGODB_URI`, `FRONTEND_ORIGIN`). `https://<backend address>/health` answers `{"ok":true}` when it runs.
3. **Frontend on Cloudflare**: new project from the same repository.
   - Root directory (also called Path): `frontend`
   - Build command: `bun run build:pages`
   - Deploy command: `npx wrangler deploy` (its settings are in `frontend/wrangler.jsonc`; `name` there must equal the Cloudflare project name)
   - The screen asks for a Build output directory instead of a Deploy command? Use `dist/client`.
   - Build variable: `VITE_API_URL` = the backend address (used while building, so rebuild after changing it)
4. Put the Cloudflare address into the backend's `FRONTEND_ORIGIN`.
5. In @BotFather set the Mini App address to the Cloudflare address, and use the same address in AdsGram.

Pictures: the site carries its own copies in `frontend/pages-assets/`.
