# Database (MongoDB)

One database (`neno_mining`), one collection: `players`. One record per Telegram player. The backend creates it on its first start.

| Field | Meaning |
| --- | --- |
| `_id` | Telegram user ID, as text |
| `name`, `photoUrl` | From Telegram, refreshed on every visit |
| `nenoMilli` | Neno balance × 1000 (2 Neno = 2000) |
| `minedMilli` | All Neno ever mined × 1000 |
| `usdtMicro` | USDT balance × 1,000,000 |
| `coins` | Coins |
| `mining` | Running mining plan: `plan`, `boughtAt`, `popped`; or `null` |
| `boost` | Boost: `remainingMs`, `running`; or `null` |
| `fight` | Fight that is not paid yet: `startedAt`; or `null` |
| `adsWatched` | Ads AdsGram confirmed that are not used yet |
| `createdAt`, `seenAt` | First and last visit |

Balances are whole numbers, so nothing is lost to rounding. `index.js` connects, `players.js` holds a new player's values and the rules MongoDB checks on every save.
