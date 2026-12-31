import * as rules from "./rules.js";

/** A refusal the app can act on; anything else thrown is a server fault. */
export class Refused extends Error {
  constructor(code, status = 409) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const wholeNumber = (value) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new Refused("bad_request", 400);
  return value;
};

/** What the app gets to see of a saved player. */
export function view(p) {
  const plan = p.mining && rules.MINING_PLANS[p.mining.plan];
  const left = plan ? rules.planPops(plan) - p.mining.popped : 0;
  return {
    name: p.name,
    photoUrl: p.photoUrl,
    nenoMilli: p.nenoMilli,
    usdtMicro: p.usdtMicro,
    coins: p.coins,
    mining: left > 0 ? { plan: p.mining.plan, popped: p.mining.popped, remainingMs: left * rules.popEveryMs(plan) } : null,
    boost: p.boost,
  };
}

/**
 * Every change is one atomic update whose filter holds the rule it depends on,
 * so two taps or two phones at once can never spend or be paid twice.
 */
export function createPlayers(players, { adsConfirmed = false, now = Date.now } = {}) {
  const change = (filter, update) => players.findOneAndUpdate(filter, update, { returnDocument: "after" });
  const must = (player, code) => {
    if (!player) throw new Refused(code);
    return player;
  };

  return {
    load: (user) =>
      players.findOneAndUpdate(
        { _id: user.id },
        {
          $set: { name: user.name, photoUrl: user.photoUrl, seenAt: new Date(now()) },
          $setOnInsert: {
            nenoMilli: 0, minedMilli: 0, usdtMicro: 0, coins: rules.START_COINS,
            mining: null, boost: null, fight: null, adsWatched: 0, createdAt: new Date(now()),
          },
        },
        { upsert: true, returnDocument: "after" },
      ),

    async buyMining(id, planIndex) {
      const plan = rules.MINING_PLANS[wholeNumber(planIndex)];
      if (!plan) throw new Refused("bad_request", 400);
      return must(
        await change(
          { _id: id, mining: null, coins: { $gte: plan.coins } },
          { $inc: { coins: -plan.coins }, $set: { mining: { plan: planIndex, boughtAt: now(), popped: 0 } } },
        ),
        "cannot_buy",
      );
    },

    /** The app reports how many +0.01 its plan has given; only what the time since buying allows is paid. */
    async mine(id, reported) {
      wholeNumber(reported);
      const p = await players.findOne({ _id: id });
      const plan = p?.mining && rules.MINING_PLANS[p.mining.plan];
      if (!plan) throw new Refused("no_plan");
      const popped = Math.min(reported, rules.popsAllowed(plan, p.mining.boughtAt, now()));
      if (popped <= p.mining.popped) return p;
      const milli = (popped - p.mining.popped) * rules.MINE_STEP_MILLI;
      const done = popped >= rules.planPops(plan);
      const saved = await change(
        { _id: id, "mining.boughtAt": p.mining.boughtAt, "mining.popped": p.mining.popped },
        { $inc: { nenoMilli: milli, minedMilli: milli }, $set: done ? { mining: null } : { "mining.popped": popped } },
      );
      // Another report got in first and paid; the next one carries on from it.
      return saved ?? must(await players.findOne({ _id: id }), "no_player");
    },

    async buyBoost(id) {
      return must(
        await change(
          { _id: id, boost: null, coins: { $gte: rules.BOOST_PLAN.coins } },
          { $inc: { coins: -rules.BOOST_PLAN.coins }, $set: { boost: { remainingMs: rules.BOOST_PLAN.minutes * 60_000, running: false } } },
        ),
        "cannot_buy",
      );
    },

    /** Boost time only ever goes down. */
    async setBoost(id, remainingMs, running) {
      wholeNumber(remainingMs);
      return must(
        await change(
          { _id: id, "boost.remainingMs": { $gte: remainingMs } },
          { $set: { boost: remainingMs > 0 ? { remainingMs, running: running === true } : null } },
        ),
        "no_boost",
      );
    },

    startFight: async (id) => must(await change({ _id: id }, { $set: { fight: { startedAt: now() } } }), "no_player"),

    /** Pays a won fight once. A double needs a watched ad on record when AdsGram confirms ads itself. */
    async claimFight(id, double) {
      const over = { _id: id, "fight.startedAt": { $lte: now() - rules.MIN_FIGHT_MS } };
      const useAd = double && adsConfirmed;
      const milli = rules.FIGHT_REWARD_MILLI * (double ? rules.AD_MULTIPLIER : 1);
      const paid = await change(
        useAd ? { ...over, adsWatched: { $gte: 1 } } : over,
        { $inc: { nenoMilli: milli, ...(useAd && { adsWatched: -1 }) }, $set: { fight: null } },
      );
      if (paid) return paid;
      throw new Refused(useAd && (await players.findOne(over)) ? "ad_not_confirmed" : "no_fight");
    },

    adWatched: (id) => players.updateOne({ _id: id }, { $inc: { adsWatched: 1 } }),

    async exchange(id, milli) {
      if (wholeNumber(milli) === 0) throw new Refused("bad_request", 400);
      return must(
        await change(
          { _id: id, nenoMilli: { $gte: milli } },
          { $inc: { nenoMilli: -milli, usdtMicro: milli * rules.USDT_MICRO_PER_NENO_MILLI } },
        ),
        "not_enough",
      );
    },
  };
}
