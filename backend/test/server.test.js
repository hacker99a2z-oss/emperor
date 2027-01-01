import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { openDatabase } from "../database/index.js";
import { createApp } from "../src/server.js";

const TOKEN = "1:test", ORIGIN = "https://game.pages.dev";
let mongo, database, players, now, open, confirmed;

export function sign(user, time, token = TOKEN) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(time / 1000)), user: JSON.stringify(user) });
  const text = [...p].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  p.set("hash", createHmac("sha256", createHmac("sha256", "WebAppData").update(token).digest()).update(text).digest("hex"));
  return p.toString();
}
const listen = async (extra) => {
  const app = createApp({ collection: players, botToken: TOKEN, origins: [ORIGIN], now: () => now, ...extra });
  await new Promise((r) => app.listen(0, "127.0.0.1", r));
  return { app, url: `http://127.0.0.1:${app.address().port}` };
};
const post = async (path, body = {}, { at = open, auth = sign({ id: 7, first_name: "Rafi" }, now) } = {}) => {
  const r = await fetch(at.url + path, { method: "POST", headers: { authorization: `tma ${auth}`, origin: ORIGIN }, body: JSON.stringify(body) });
  return { status: r.status, cors: r.headers.get("access-control-allow-origin"), ...(await r.json()) };
};

before(async () => {
  mongo = process.env.TEST_MONGODB_URI ? null : await MongoMemoryServer.create();
  const uri = process.env.TEST_MONGODB_URI ?? mongo.getUri();
  await (await openDatabase(uri, "neno_test")).close(); // a second start finds the collection already there
  database = await openDatabase(uri, "neno_test");
  players = database.players;
  open = await listen();
  confirmed = await listen({ adsgramSecret: "word" });
});
after(async () => { open.app.close(); confirmed.app.close(); await database.close(); await mongo?.stop(); });
beforeEach(async () => { now = Date.now(); await players.deleteMany({}); await post("/me"); });
const give = (fields) => players.updateOne({ _id: "7" }, { $set: fields });

test("a new player starts with no coins and no tokens", async () => {
  const me = await post("/me");
  assert.deepEqual([me.status, me.name, me.coins, me.nenoMilli, me.usdtMicro, me.cors], [200, "Rafi", 0, 0, 0, ORIGIN]);
});
test("forged and day-old Telegram data is refused", async () => {
  assert.equal((await post("/me", {}, { auth: sign({ id: 7 }, now, "2:other") })).status, 401);
  assert.equal((await post("/me", {}, { auth: sign({ id: 7 }, now - 25 * 3600_000) })).status, 401);
  assert.equal((await post("/me", {}, { auth: "x" })).status, 401);
});
test("a won fight pays 2 tokens once, also when claimed twice at the same time", async () => {
  assert.equal((await post("/fight/claim")).error, "no_fight");
  await post("/fight/start");
  assert.equal((await post("/fight/claim")).error, "no_fight");
  now += 11_000;
  const both = await Promise.all([post("/fight/claim"), post("/fight/claim")]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await post("/me")).nenoMilli, 2000);
});
test("Double pays 4, and with AdsGram's own confirmation only after it", async () => {
  await post("/fight/start"); now += 11_000;
  assert.equal((await post("/fight/claim", { double: true })).nenoMilli, 4000);
  await post("/fight/start"); now += 11_000;
  assert.equal((await post("/fight/claim", { double: true }, { at: confirmed })).error, "ad_not_confirmed");
  assert.equal((await fetch(`${confirmed.url}/adsgram/reward/wrong?userid=7`)).status, 403);
  assert.equal((await fetch(`${confirmed.url}/adsgram/reward/word?userid=7`)).status, 200);
  assert.equal((await post("/fight/claim", { double: true }, { at: confirmed })).nenoMilli, 8000);
});
test("exchange takes the Neno and gives 0.01 USDT for each", async () => {
  await give({ nenoMilli: 3000 });
  const r = await post("/exchange", { milli: 2000 });
  assert.deepEqual([r.nenoMilli, r.usdtMicro], [1000, 20_000]);
  assert.equal((await post("/exchange", { milli: 2000 })).error, "not_enough");
  assert.equal((await post("/exchange", { milli: -5 })).status, 400);
});
test("the database itself refuses a balance below zero", async () => {
  await assert.rejects(give({ nenoMilli: -1 }), /failed validation/);
  await assert.rejects(give({ coins: -1 }), /failed validation/);
});

// ----- Task page rewards
/** A stand-in Telegram where only the listed "chat user" pairs are members. */
const members = (...pairs) => async (address) => {
  const q = new URL(address).searchParams;
  return new Response(JSON.stringify({ ok: true, result: { status: pairs.includes(`${q.get("chat_id")} ${q.get("user_id")}`) ? "member" : "left" } }));
};
const invited = (id, inviter) => {
  const p = new URLSearchParams({ auth_date: String(Math.floor(now / 1000)), start_param: `ref_${inviter}`, user: JSON.stringify({ id }) });
  const text = [...p].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  p.set("hash", createHmac("sha256", createHmac("sha256", "WebAppData").update(TOKEN).digest()).update(text).digest("hex"));
  return p.toString();
};

test("a new player has claimed nothing and has no counting friends", async () => {
  const me = await post("/me");
  assert.deepEqual([me.claimed, me.friends], [[], 0]);
});
test("a chat task pays 200 coins to a member, once for life, also when claimed twice at once", async () => {
  const at = await listen({ telegramFetch: members("@empire_war_grp 7") });
  try {
    assert.equal((await post("/task/chat", { task: 1 }, { at })).error, "not_member");
    assert.equal((await post("/task/chat", { task: 9 }, { at })).status, 400);
    const both = await Promise.all([post("/task/chat", { task: 0 }, { at }), post("/task/chat", { task: 0 }, { at })]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
    const again = await post("/task/chat", { task: 0 }, { at });
    assert.deepEqual([again.status, again.error], [409, "already_claimed"]);
    const me = await post("/me");
    assert.deepEqual([me.coins, me.claimed], [200, ["chat:empire_war_grp"]]);
  } finally { at.app.close(); }
});
test("only friends who joined through the player's link and hold 20 Neno count, and each reward pays once", async () => {
  for (let id = 100; id < 111; id++) await post("/me", {}, { auth: invited(id, 7) });
  await post("/me", {}, { auth: invited(7, 7) }); // inviting yourself does nothing
  await post("/me", {}, { auth: invited(100, 999) }); // an existing player's inviter never changes
  assert.equal((await post("/me")).friends, 0);
  assert.equal((await post("/task/friends", { goal: 10 })).error, "not_enough_friends");
  await players.updateMany({ referredBy: "7", _id: { $ne: "110" } }, { $set: { nenoMilli: 20_000 } });
  await players.updateOne({ _id: "110" }, { $set: { nenoMilli: 19_999 } });
  assert.equal((await post("/me")).friends, 10);
  assert.equal((await post("/task/friends", { goal: 100 })).error, "not_enough_friends");
  assert.equal((await post("/task/friends", { goal: 11 })).status, 400);
  const both = await Promise.all([post("/task/friends", { goal: 10 }), post("/task/friends", { goal: 10 })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  const me = await post("/me");
  assert.deepEqual([me.nenoMilli, me.claimed], [5000, ["friends:10"]]);
});
test("the Refer page gets the player's own invited friends, oldest first, and nobody else's", async () => {
  assert.deepEqual((await post("/me")).referrals, []);
  const join = (id, name, inviter) => {
    const p = new URLSearchParams({ auth_date: String(Math.floor(now / 1000)), start_param: `ref_${inviter}`, user: JSON.stringify({ id, first_name: name }) });
    const text = [...p].map(([k, v]) => `${k}=${v}`).sort().join("\n");
    p.set("hash", createHmac("sha256", createHmac("sha256", "WebAppData").update(TOKEN).digest()).update(text).digest("hex"));
    return post("/me", {}, { auth: p.toString() });
  };
  await join(201, "Karim", 7);
  now += 1000;
  await join(202, "Salma", 7);
  await join(203, "Other", 999);
  await players.updateOne({ _id: "202" }, { $set: { nenoMilli: 12_500 } });
  assert.deepEqual((await post("/me")).referrals, [
    { name: "Karim", photoUrl: null, nenoMilli: 0 },
    { name: "Salma", photoUrl: null, nenoMilli: 12_500 },
  ]);
  // Only loading the player sends the list; other answers leave the page as it is.
  assert.equal((await post("/fight/start")).referrals, undefined);
});

// ----- Withdrawals
const ADDRESS = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";
/** A stand-in Telegram that keeps what the bot sent; `down` makes every call fail. */
const telegram = () => {
  const sent = [];
  const fetch = async (address, init) => {
    const call = { method: new URL(address).pathname.split("/").pop(), ...JSON.parse(init.body) };
    if (fetch.down) return new Response(JSON.stringify({ ok: false, description: "down" }));
    sent.push(call);
    return new Response(JSON.stringify({ ok: true, result: { message_id: sent.length } }));
  };
  return { sent, fetch };
};
/** A stand-in wallet that counts the payments it signed and sent. */
const wallet = (result = "paid") => {
  const w = { signed: 0, sent: 0, result, sign: async () => ({ rawTx: `0xraw${++w.signed}`, hash: `0xhash${w.signed}`, nonce: w.signed }), settle: async () => (w.sent++, w.result) };
  return w;
};
const { webhookSecret } = await import("../src/server.js");
/** An admin's (or anybody's) tap on a button under the bot's message, then waits until the backend has acted on it. */
const tap = async (at, tg, data, from = 9, secret = webhookSecret(TOKEN)) => {
  const edits = tg.sent.filter((c) => c.method === "editMessageText").length;
  const r = await fetch(`${at.url}/telegram/webhook`, {
    method: "POST", headers: { "x-telegram-bot-api-secret-token": secret },
    body: JSON.stringify({ callback_query: { id: "q", from: { id: from }, data, message: { message_id: 1, chat: { id: 9 } } } }),
  });
  for (let i = 0; r.ok && from === 9 && i < 100 && tg.sent.filter((c) => c.method === "editMessageText").length === edits; i++) await new Promise((done) => setTimeout(done, 20));
  return r.status;
};
const buttonOf = (message, label) => message.reply_markup.inline_keyboard[0].find((b) => b.text.includes(label)).callback_data;
const withWithdrawals = async (extra, run) => {
  const tg = telegram();
  const at = await listen({ admins: ["9"], telegramFetch: tg.fetch, ...extra });
  try { await run(at, tg); } finally { at.app.close(); }
};

test("a withdrawal takes the USDT once, needs 0.02 USDT and a wallet address, and reaches the admin with the user, amount and address", () => withWithdrawals({}, async (at, tg) => {
  await give({ usdtMicro: 50_000 });
  assert.equal((await post("/withdraw", { micro: 19_999, address: ADDRESS }, { at })).status, 400);
  assert.equal((await post("/withdraw", { micro: 20_000, address: "0x12" }, { at })).status, 400);
  assert.equal((await post("/withdraw", { micro: 60_000, address: ADDRESS }, { at })).error, "not_enough");
  const both = await Promise.all([post("/withdraw", { micro: 30_000, address: ADDRESS }, { at }), post("/withdraw", { micro: 30_000, address: ADDRESS }, { at })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  const me = await post("/me", {}, { at });
  assert.equal(me.usdtMicro, 20_000);
  assert.deepEqual(me.withdrawals.map((w) => [w.micro, w.address, w.status]), [[30_000, ADDRESS, "waiting"]]);
  const [message] = tg.sent;
  assert.equal(message.chat_id, "9");
  for (const part of ["Rafi", "ID <code>7</code>", "0.03 USDT", ADDRESS]) assert.ok(message.text.includes(part), part);
}));
test("a request stays pending until an admin has it", () => withWithdrawals({}, async (at, tg) => {
  await give({ usdtMicro: 20_000 });
  tg.fetch.down = true;
  assert.equal((await post("/withdraw", { micro: 20_000, address: ADDRESS }, { at })).withdrawals[0].status, "pending");
  tg.fetch.down = false;
  await at.app.withdrawals.handOverPending();
  assert.equal((await post("/me", {}, { at })).withdrawals[0].status, "waiting");
  assert.equal(tg.sent.length, 1);
}));
test("Approve pays once from the wallet, posts the details in the payment channel and gives the player the post's link", async () => {
  const payout = wallet();
  await withWithdrawals({ payout }, async (at, tg) => {
    await give({ usdtMicro: 20_000 });
    await post("/withdraw", { micro: 20_000, address: ADDRESS }, { at });
    const approve = buttonOf(tg.sent[0], "Approve");
    assert.equal(await tap(at, tg, approve, 7), 200); // the player is no admin
    assert.equal(await tap(at, tg, approve, 9, "wrong"), 403);
    assert.equal(payout.signed, 0);
    await tap(at, tg, approve);
    await tap(at, tg, approve);
    assert.deepEqual([payout.signed, payout.sent], [1, 1]);
    const posts = tg.sent.filter((c) => c.chat_id === "@emperors_payment");
    assert.equal(posts.length, 1);
    for (const part of ["Rafi", "ID <code>7</code>", "0.02 USDT", ADDRESS, "0xhash1"]) assert.ok(posts[0].text.includes(part), part);
    const [mine] = (await post("/me", {}, { at })).withdrawals;
    assert.deepEqual([mine.status, mine.postUrl], ["paid", `https://t.me/emperors_payment/${tg.sent.indexOf(posts[0]) + 1}`]);
    assert.equal(await tap(at, tg, buttonOf(tg.sent[0], "Reject")), 200);
    assert.equal((await post("/me", {}, { at })).withdrawals[0].status, "paid");
  });
});
test("a payment still on its way is never signed twice, and one that failed goes back to the admin", async () => {
  const payout = wallet("unknown");
  await withWithdrawals({ payout }, async (at, tg) => {
    await give({ usdtMicro: 20_000 });
    await post("/withdraw", { micro: 20_000, address: ADDRESS }, { at });
    await tap(at, tg, buttonOf(tg.sent[0], "Approve"));
    assert.equal((await post("/me", {}, { at })).withdrawals[0].status, "paying");
    const check = buttonOf(tg.sent.at(-1), "Check");
    payout.result = "paid";
    await tap(at, tg, check);
    assert.deepEqual([payout.signed, payout.sent, (await post("/me", {}, { at })).withdrawals[0].status], [1, 2, "paid"]);

    await give({ usdtMicro: 20_000 });
    await post("/withdraw", { micro: 20_000, address: ADDRESS }, { at });
    payout.result = "failed";
    await tap(at, tg, buttonOf(tg.sent.findLast((c) => c.method === "sendMessage" && c.chat_id === "9"), "Approve"));
    const me = await post("/me", {}, { at });
    assert.deepEqual([me.withdrawals[0].status, me.usdtMicro], ["waiting", 0]);
    assert.ok(buttonOf(tg.sent.at(-1), "Approve"));
  });
});
test("Reject marks it rejected, pays nothing and gives no USDT back; without a wallet Approve leaves it waiting", () => withWithdrawals({}, async (at, tg) => {
  await give({ usdtMicro: 20_000 });
  await post("/withdraw", { micro: 20_000, address: ADDRESS }, { at });
  await tap(at, tg, buttonOf(tg.sent[0], "Approve"));
  assert.equal((await post("/me", {}, { at })).withdrawals[0].status, "waiting");
  await tap(at, tg, buttonOf(tg.sent[0], "Reject"));
  const me = await post("/me", {}, { at });
  assert.deepEqual([me.withdrawals[0].status, me.usdtMicro], ["rejected", 0]);
  assert.equal(tg.sent.some((c) => c.chat_id === "@emperors_payment"), false);
}));
test("the wallet is looked at only on Approve: when it is low the admin is told what it holds and the request stays open", async () => {
  const payout = wallet();
  const detail = "The wallet has 0.0 USDT and 0.0 BNB. This payment needs 0.02 USDT and BNB for the fee.";
  payout.sign = async () => { throw Object.assign(new Error("low"), { code: "wallet_low", detail }); };
  await withWithdrawals({ payout }, async (at, tg) => {
    await give({ usdtMicro: 20_000 });
    assert.equal((await post("/withdraw", { micro: 20_000, address: ADDRESS }, { at })).withdrawals[0].status, "waiting");
    await tap(at, tg, buttonOf(tg.sent[0], "Approve"));
    const edit = tg.sent.findLast((c) => c.method === "editMessageText");
    assert.ok(edit.text.includes(detail), edit.text);
    assert.ok(buttonOf(edit, "Approve"));
    assert.equal((await post("/me", {}, { at })).withdrawals[0].status, "waiting");
    assert.equal(tg.sent.filter((c) => c.chat_id === "@emperors_payment").length, 0);
  });
});
