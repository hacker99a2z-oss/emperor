import { START_COINS } from "../src/rules.js";

/** What a player's record holds the first time they open the game. */
export const newPlayer = (time) => ({
  nenoMilli: 0, minedMilli: 0, usdtMicro: 0, coins: START_COINS,
  mining: null, boost: null, fight: null, adsWatched: 0, createdAt: new Date(time),
  // Task rewards already paid ("chat:<name>", "friends:<goal>"): each is paid once for life.
  taskClaims: [],
});

const amount = { bsonType: "number", minimum: 0 };

/** MongoDB itself refuses a record that breaks these, so no mistake in the code can save a balance below zero. */
export const PLAYER_RULES = {
  $jsonSchema: {
    bsonType: "object",
    required: ["_id", "nenoMilli", "minedMilli", "usdtMicro", "coins", "adsWatched"],
    properties: {
      _id: { bsonType: "string" },
      nenoMilli: amount, minedMilli: amount, usdtMicro: amount, coins: amount, adsWatched: amount,
      mining: { bsonType: ["object", "null"] },
      boost: { bsonType: ["object", "null"] },
      fight: { bsonType: ["object", "null"] },
      taskClaims: { bsonType: "array", uniqueItems: true, items: { bsonType: "string" } },
      referredBy: { bsonType: ["string", "null"] },
    },
  },
};
