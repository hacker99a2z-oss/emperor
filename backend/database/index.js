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
  return { players: db.collection("players"), close: () => client.close() };
}
