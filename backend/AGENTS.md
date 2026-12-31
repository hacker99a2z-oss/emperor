# backend: rules

- backend/src/rules.js holds the money rules and must equal src/game's (src/test/backend-rules.test.ts); each change is one atomic update whose filter holds its condition, and the player comes only from verified Telegram initData. Why: no double payouts or forged players.
- The app reaches the backend only through src/game/player-api.ts and player-sync.ts; without VITE_API_URL it runs on demo values. Why: the Lovable preview has no Telegram sign-in.
- Pictures used by the static site are copied into pages-assets/ by the pages build; commit it after changing one. Why: Lovable asset addresses do not work on other hosts.
