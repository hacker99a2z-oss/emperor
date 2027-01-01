# Database (MongoDB)

One database (`neno_mining`), one collection: `players`. One record per Telegram player. The backend creates it on its first start.

| Field | Meaning |
| --- | --- |
| `_id` | Telegram user ID, as text |
| `name`, `photoUrl` | From Telegram, refreshed on every visit |
| `nenoMilli` | Neno balance × 1000 (2 Neno = 2000) |
| `usdtMicro` | USDT balance × 1,000,000 |
| `coins` | Coins |
| `fight` | Fight that is not paid yet: `startedAt`; or `null` |
| `adsWatched` | Ads AdsGram confirmed that are not used yet |
| `createdAt`, `seenAt` | First and last visit |
| `withdrawals` | The player's withdrawals, oldest first: `id`, `micro` (USDT × 1,000,000), `address`, `status` (`pending`, `waiting`, `paying`, `paid`, `rejected`), `at`; once paying also the signed payment (`rawTx`, `hash`, `nonce`), and once posted `postUrl` |

Balances are whole numbers, so nothing is lost to rounding. `index.js` connects, `players.js` holds a new player's values and the rules MongoDB checks on every save.
