import { Refused } from "./players.js";

const safe = (text) => String(text).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
export const usdtText = (micro) => (micro / 1e6).toFixed(6).replace(/\.?0+$/, "");
const details = (w) => `User: ${safe(w.name || "No name")} (ID <code>${safe(w.player)}</code>)\nAmount: <b>${usdtText(w.micro)} USDT</b> (BEP20)\nAddress: <code>${safe(w.address)}</code>`;

const WHY = {
  payout_not_set_up: "The payout wallet is not set up on the server (PAYOUT_PRIVATE_KEY).",
  payout_wallet_low: "Not paid: the payout wallet has too little USDT, or too little BNB for the fee. Top it up and tap Approve again.",
  payout_failed: "The payment could not be made. Try again.",
  not_sent: "The payment did not go through. Try again.",
};

/**
 * The admin's side of a withdrawal, all inside Telegram: the bot sends each request to the admins
 * with Approve and Reject under it, and posts every paid one in the payment channel.
 * `telegram(method, body)` calls the Bot API and answers its result.
 */
export function createWithdrawBot({ telegram, admins, channel }) {
  const keys = (w, ...buttons) => ({ inline_keyboard: [buttons.map(([text, act]) => ({ text, callback_data: `w:${act}:${w.player}:${w.id}` }))] });
  const message = (text, reply_markup) => ({ text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...(reply_markup && { reply_markup }) });
  const decide = (w) => keys(w, ["✅ Approve", "a"], ["❌ Reject", "r"]);

  /** What the admin's message says for the state the withdrawal is in now. */
  const state = (w, outcome, detail) => {
    if (w.status === "rejected") return message(`${details(w)}\n\n❌ Rejected`);
    if (w.status === "paid" && w.postUrl) return message(`${details(w)}\n\n✅ Paid. Post: ${w.postUrl}`);
    if (w.status === "paid") return message(`${details(w)}\n\n✅ Paid, but the channel post failed.`, keys(w, ["📣 Post again", "c"]));
    if (w.status === "paying") return message(`${details(w)}\n\n⏳ Sent, waiting for the network.`, keys(w, ["🔄 Check again", "c"]));
    return message(`🆕 Withdrawal request\n${details(w)}${WHY[outcome] ? `\n\n⚠️ ${WHY[outcome]}${detail ? `\n${safe(detail)}` : ""}` : ""}`, decide(w));
  };

  return {
    /** Sends the request to every admin; true when at least one got it. */
    async notify(w) {
      const sent = await Promise.allSettled(admins.map((chat_id) => telegram("sendMessage", { chat_id, ...state(w) })));
      sent.forEach((s) => s.status === "rejected" && console.error(s.reason));
      return sent.some((s) => s.status === "fulfilled");
    },
    /** Posts a paid withdrawal in the payment channel and answers the post's link. */
    async post(w) {
      const text = `✅ Withdrawal paid\n${details(w)}${w.hash ? `\nTransaction: https://bscscan.com/tx/${w.hash}` : ""}`;
      const posted = await telegram("sendMessage", { chat_id: `@${channel}`, ...message(text) });
      return `https://t.me/${channel}/${posted.message_id}`;
    },
    /** A tap on a button under a request. Only the admins' taps count. */
    async handle(update, withdrawals) {
      const tap = update?.callback_query;
      const asked = /^w:([arc]):(\d{1,20}):([\w-]{1,24})$/.exec(tap?.data ?? "");
      if (!asked || !admins.includes(String(tap.from?.id))) return;
      const [, act, player, id] = asked;
      await telegram("answerCallbackQuery", { callback_query_id: tap.id, text: act === "r" ? "Rejecting" : "Working on it" }).catch(() => {});
      let outcome, detail;
      try {
        outcome = await (act === "a" ? withdrawals.approve(player, id) : act === "r" ? withdrawals.reject(player, id) : withdrawals.check(player, id));
      } catch (error) {
        if (!(error instanceof Refused)) console.error(error);
        outcome = error instanceof Refused ? error.code : "payout_failed";
        detail = error instanceof Refused ? error.detail : undefined;
      }
      const w = await withdrawals.read(player, id).catch(() => null);
      if (!w || !tap.message) return;
      // "message is not modified" when nothing changed: nothing to do about it.
      await telegram("editMessageText", { chat_id: tap.message.chat.id, message_id: tap.message.message_id, ...state(w, outcome, detail) }).catch(() => {});
    },
  };
}
