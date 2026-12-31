import { MongoClient } from "mongodb";
import { createApp } from "./server.js";

const { BOT_TOKEN, MONGODB_URI, MONGODB_DB = "neno_mining", FRONTEND_ORIGIN, ADSGRAM_REWARD_SECRET, PORT = "3000" } = process.env;
const missing = Object.entries({ BOT_TOKEN, MONGODB_URI, FRONTEND_ORIGIN }).filter(([, value]) => !value).map(([name]) => name);
if (missing.length) {
  console.error(`Set these variables first: ${missing.join(", ")}`);
  process.exit(1);
}

const client = new MongoClient(MONGODB_URI);
await client.connect();
const app = createApp({
  collection: client.db(MONGODB_DB).collection("players"),
  botToken: BOT_TOKEN,
  origins: FRONTEND_ORIGIN.split(",").map((origin) => origin.trim().replace(/\/$/, "")),
  adsgramSecret: ADSGRAM_REWARD_SECRET,
});
app.listen(Number(PORT), "0.0.0.0", () => console.log(`Backend listening on ${PORT}`));

process.on("SIGTERM", () => app.close(() => void client.close().then(() => process.exit(0))));
