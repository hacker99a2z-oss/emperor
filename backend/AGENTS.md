# backend: rules

- backend/src/rules.js holds the money rules and must equal src/game's (src/test/backend-rules.test.ts); each change is one atomic update whose filter holds its condition, and the player comes only from verified Telegram initData. Why: no double payouts or forged players.
- backend/database/ holds the MongoDB connection, record shape and validator; only the backend touches it. Why: the site is public, so it must never hold the connection string.
- The app reaches the backend only through src/game/player-api.ts and player-sync.ts; without VITE_API_URL it runs on demo values. Why: the Lovable preview has no Telegram sign-in.
- Pictures used by the static site are copied into pages-assets/ by the pages build; commit it after changing one. Why: Lovable asset addresses do not work on other hosts.
- The GitHub copy (frontend/ + backend/ folders) is made by scripts/github/push.py; the app stays at the root here. Why: Lovable runs the app from the root, the owner wants two separate folders.
