import { randomBytes } from "node:crypto";
import { Refused } from "./players.js";
import * as rules from "./rules.js";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
/** The most withdrawals the Withdraw page is sent, newest first. */
export const HISTORY_MAX = 50;

/** What the player's own history may show of each withdrawal. */
export const historyOf = (p) => (p.withdrawals ?? []).slice(-HISTORY_MAX).reverse().map((w) => ({
  id: w.id, micro: w.micro, address: w.address, status: w.status, at: w.at, ...(w.postUrl && { postUrl: w.postUrl }),
}));

/**
 * A withdrawal lives inside its player's record, so taking the USDT and writing the request are one
 * update. It goes pending -> waiting (an admin has it) -> paying -> paid, or -> rejected; every step
 * is an update whose filter names the step before, so two taps can never pay or reject twice.
 * `notify(w)` tells the admins and answers whether one got it; `post(w)` posts a paid one and answers its link.
 */
export function createWithdrawals(players, { now = Date.now, payout = null, notify = async () => false, post = async () => null } = {}) {
  const at = (player, id, status) => ({ _id: player, withdrawals: { $elemMatch: { id, status: { $in: [status].flat() } } } });
  const set = (fields) => ({ $set: Object.fromEntries(Object.entries(fields).map(([key, value]) => [`withdrawals.$.${key}`, value])) });
  const read = async (player, id) => {
    const found = await players.findOne({ _id: player, "withdrawals.id": id }, { projection: { name: 1, withdrawals: { $elemMatch: { id } } } });
    if (!found) throw new Refused("not_found", 404);
    return { ...found.withdrawals[0], player, name: found.name ?? "" };
  };
  /** Tells the admins; once one has it the player sees "waiting for admin approval". */
  const handOver = async (w) => {
    const told = await notify(w).catch((error) => (console.error(error), false));
    return told ? players.findOneAndUpdate(at(w.player, w.id, "pending"), set({ status: "waiting" }), { returnDocument: "after" }) : null;
  };

  // Payments leave one after another: each takes the wallet's next number.
  let line = Promise.resolve();
  const inLine = (work) => {
    const next = line.then(work);
    line = next.catch(() => {});
    return next;
  };
  /** Carries an approved withdrawal as far as it can go now; safe to run again at any point. */
  const settle = (player, id) => inLine(async () => {
    let w = await read(player, id);
    if (w.status === "paying") {
      if (!payout) throw new Refused("payout_not_set_up");
      const back = () => players.updateOne(at(player, id, "paying"), {
        $set: { "withdrawals.$.status": "waiting" },
        $unset: { "withdrawals.$.rawTx": "", "withdrawals.$.hash": "", "withdrawals.$.nonce": "" },
      });
      if (!w.rawTx) {
        let signed;
        try { signed = await payout.sign(w.address, w.micro); } catch (error) {
          console.error(error);
          await back();
          // The admin is told what the wallet holds; the request stays open for another Approve.
          if (error?.code === "wallet_low") throw Object.assign(new Refused("payout_wallet_low", 502), { detail: error.detail });
          throw new Refused("payout_failed", 502);
        }
        // Saved before it is sent, so a restart sends this same payment instead of a second one.
        await players.updateOne(at(player, id, "paying"), set(signed));
        w = { ...w, ...signed };
      }
      const result = await payout.settle(w).catch((error) => (console.error(error), "unknown"));
      if (result === "unknown") return "sending";
      if (result !== "paid") {
        await back();
        return "not_sent";
      }
      await players.updateOne(at(player, id, "paying"), set({ status: "paid", paidAt: now() }));
      w = { ...w, status: "paid" };
    }
    if (w.status !== "paid") return w.status;
    if (!w.postUrl) {
      const postUrl = await post(w).catch((error) => (console.error(error), null));
      if (!postUrl) return "paid_not_posted";
      await players.updateOne(at(player, id, "paid"), set({ postUrl }));
    }
    return "paid";
  });

  return {
    read,
    /** Takes the USDT and files the request in one update, then hands it to the admins. */
    async request(player, micro, address) {
      if (!Number.isSafeInteger(micro) || micro < rules.MIN_WITHDRAW_MICRO || typeof address !== "string" || !ADDRESS.test(address) || /^0x0{40}$/.test(address)) throw new Refused("bad_request", 400);
      const w = { id: randomBytes(9).toString("base64url"), micro, address, status: "pending", at: now() };
      const saved = await players.findOneAndUpdate(
        { _id: player, usdtMicro: { $gte: micro } },
        { $inc: { usdtMicro: -micro }, $push: { withdrawals: w } },
        { returnDocument: "after" },
      );
      if (!saved) throw new Refused("not_enough");
      return (await handOver({ ...w, player, name: saved.name ?? "" })) ?? saved;
    },
    /** Requests no admin has got yet (Telegram was down) are handed over again. */
    async handOverPending() {
      for await (const p of players.find({ "withdrawals.status": "pending" }, { projection: { name: 1, withdrawals: 1 } })) {
        for (const w of p.withdrawals) if (w.status === "pending") await handOver({ ...w, player: p._id, name: p.name ?? "" });
      }
    },
    /** The admin's yes: from here the money leaves the owner's wallet. */
    async approve(player, id) {
      if (!payout) throw new Refused("payout_not_set_up");
      const claimed = await players.updateOne(at(player, id, ["pending", "waiting"]), set({ status: "paying", decidedAt: now() }));
      if (!claimed.modifiedCount) throw new Refused("not_open");
      return settle(player, id);
    },
    /** Looks again at one that is still being paid, or paid but not posted. */
    check: settle,
    /** The admin's no. The USDT stays taken: the owner's rule. */
    async reject(player, id) {
      const done = await players.updateOne(at(player, id, ["pending", "waiting"]), set({ status: "rejected", decidedAt: now() }));
      if (!done.modifiedCount) throw new Refused("not_open");
      return "rejected";
    },
  };
}
