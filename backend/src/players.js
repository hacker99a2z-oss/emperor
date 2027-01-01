import { newPlayer } from "../database/players.js";
import * as rules from "./rules.js";
import { historyOf } from "./withdrawals.js";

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
  return {
    name: p.name,
    photoUrl: p.photoUrl,
    nenoMilli: p.nenoMilli,
    usdtMicro: p.usdtMicro,
    coins: p.coins,
    claimed: p.taskClaims ?? [],
    // The Withdraw page's history, newest first.
    withdrawals: historyOf(p),
    // Only counted when the Task page needs it; absent otherwise.
    ...(p.friends !== undefined && { friends: p.friends }),
    // The Refer page's list, only when the player is loaded: what the inviter may see of each friend.
    ...(p.referrals && { referrals: p.referrals.map((f) => ({ name: f.name ?? "", photoUrl: f.photoUrl ?? null, nenoMilli: f.nenoMilli ?? 0 })) }),
  };
}

/** The most invited friends the Refer page is sent, oldest first. */
export const REFERRAL_LIST_MAX = 500;

/**
 * Every change is one atomic update whose filter holds the rule it depends on,
 * so two taps or two phones at once can never spend or be paid twice.
 */
export function createPlayers(players, { adsConfirmed = false, now = Date.now, isMember = async () => false } = {}) {
  const change = (filter, update) => players.findOneAndUpdate(filter, update, { returnDocument: "after" });
  const must = (player, code) => {
    if (!player) throw new Refused(code);
    return player;
  };

  /** Invited friends whose balance has reached the goal. */
  const friends = (id) => players.countDocuments({ referredBy: id, nenoMilli: { $gte: rules.REFERRAL_BALANCE_GOAL_MILLI } });
  const withFriends = async (player) => ({ ...player, friends: await friends(player._id) });
  /** Everyone who joined through this player's link, whatever their balance. */
  const invited = (id) => players.find({ referredBy: id }, { projection: { _id: 0, name: 1, photoUrl: 1, nenoMilli: 1 } })
    .sort({ createdAt: 1, _id: 1 }).limit(REFERRAL_LIST_MAX).toArray();
  /** Pays a task reward unless this player already had it: the filter and the payment are one update. */
  const payOnce = async (id, key, inc) =>
    withFriends(must(await change({ _id: id, taskClaims: { $ne: key } }, { $addToSet: { taskClaims: key }, $inc: inc }), "already_claimed"));

  return {
    /** The inviter is recorded only when the record is created, so it can never be changed or added later. */
    load: async (user) => {
      const player = await withFriends(await players.findOneAndUpdate(
        { _id: user.id },
        {
          $set: { name: user.name, photoUrl: user.photoUrl, seenAt: new Date(now()) },
          $setOnInsert: { ...newPlayer(now()), referredBy: user.inviter && user.inviter !== user.id ? user.inviter : null },
        },
        { upsert: true, returnDocument: "after" },
      ));
      return { ...player, referrals: await invited(user.id) };
    },

    /** 200 coins for being in one of the owner's chats, once per chat for life. */
    async claimChat(id, index) {
      const chat = rules.TASK_CHATS[wholeNumber(index)];
      if (!chat) throw new Refused("bad_request", 400);
      const key = `chat:${chat}`;
      if (await players.findOne({ _id: id, taskClaims: key }, { projection: { _id: 1 } })) throw new Refused("already_claimed");
      if (!(await isMember(chat, id))) throw new Refused("not_member");
      return payOnce(id, key, { coins: rules.CHANNEL_REWARD_COINS });
    },

    /** The Neno for reaching a number of counting friends, once per number for life. */
    async claimFriends(id, goal) {
      const milestone = rules.REFERRAL_MILESTONES.find((m) => m.goal === wholeNumber(goal));
      if (!milestone) throw new Refused("bad_request", 400);
      if ((await friends(id)) < milestone.goal) throw new Refused("not_enough_friends");
      return payOnce(id, `friends:${milestone.goal}`, { nenoMilli: milestone.reward * 1000 });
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
