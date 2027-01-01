import { openDatabase } from "../database/index.js";
import { createApp, webhookSecret } from "./server.js";
import { callTelegram } from "./telegram.js";

const { BOT_TOKEN, MONGODB_URI, MONGODB_DB = "neno_mining", FRONTEND_ORIGIN, ADSGRAM_REWARD_SECRET, PORT = "3000", ADMIN_IDS = "", PAYOUT_PRIVATE_KEY, BSC_RPC_URL, BACKEND_URL } = process.env;
const missing = Object.entries({ BOT_TOKEN, MONGODB_URI, FRONTEND_ORIGIN }).filter(([, value]) => !value).map(([name]) => name);
if (missing.length) {
  console.error(`Set these variables first: ${missing.join(", ")}`);
  process.exit(1);
}

const database = await openDatabase(MONGODB_URI, MONGODB_DB);
const admins = ADMIN_IDS.split(",").map((id) => id.trim()).filter(Boolean);
// The wallet library is loaded only when there is a wallet to pay from.
const payout = PAYOUT_PRIVATE_KEY
  ? (await import("./payout.js")).createPayout({ privateKey: PAYOUT_PRIVATE_KEY, ...(BSC_RPC_URL && { rpcUrl: BSC_RPC_URL }) })
  : null;
const app = createApp({
  admins, payout,
  collection: database.players,
  botToken: BOT_TOKEN,
  origins: FRONTEND_ORIGIN.split(",").map((origin) => origin.trim().replace(/\/$/, "")),
  adsgramSecret: ADSGRAM_REWARD_SECRET,
});
app.listen(Number(PORT), "0.0.0.0", () => console.log(`Backend listening on ${PORT}`));

// Withdrawals: the admin's Approve and Reject taps reach this backend through Telegram's webhook.
if (!admins.length) console.warn("ADMIN_IDS is not set: withdrawal requests reach nobody.");
if (!payout) console.warn("PAYOUT_PRIVATE_KEY is not set: an approved withdrawal cannot be paid.");
else console.log(`Withdrawals are paid from ${payout.address}`);
if (BACKEND_URL) {
  await callTelegram("setWebhook", {
    url: `${BACKEND_URL.replace(/\/+$/, "")}/telegram/webhook`, secret_token: webhookSecret(BOT_TOKEN), allowed_updates: ["callback_query"],
  }, BOT_TOKEN).catch((error) => console.error(error));
} else console.warn("BACKEND_URL is not set: the Approve and Reject buttons will not answer.");
// A request Telegram could not deliver is sent to the admins again.
setInterval(() => void app.withdrawals.handOverPending().catch((error) => console.error(error)), 60_000).unref();

process.on("SIGTERM", () => app.close(() => void database.close().then(() => process.exit(0))));
