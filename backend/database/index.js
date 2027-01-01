import { MongoClient } from "mongodb";
import { PLAYER_RULES } from "./players.js";

/** Connects to MongoDB and gets it ready: a new, empty database needs no setup by hand. */
export async function openDatabase(uri, name) {
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(name);
  const exists = await db.listCollections({ name: "players" }, { nameOnly: true }).hasNext();
  if (exists) await db.command({ collMod: "players", validator: PLAYER_RULES });
  else await db.createCollection("players", { validator: PLAYER_RULES });
  // Counting a player's invited friends looks them up by who invited them.
  await db.collection("players").createIndex({ referredBy: 1 }, { sparse: true });
  // Requests still waiting to be handed to the admins are looked up by their state.
  await db.collection("players").createIndex({ "withdrawals.status": 1 }, { sparse: true });
  return { players: db.collection("players"), close: () => client.close() };
}
