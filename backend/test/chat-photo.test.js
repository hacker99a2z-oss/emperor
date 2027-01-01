import assert from "node:assert/strict";
import { test } from "node:test";
import { createChatPhotos } from "../src/chat-photo.js";
import { createApp } from "../src/server.js";

const TOKEN = "1:test";
const json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
/** A stand-in Telegram that knows one channel with a picture and one without. */
function telegram(calls = []) {
  return async (address) => {
    const url = new URL(address);
    calls.push(url.pathname.replace(`/bot${TOKEN}`, "").replace(`/file/bot${TOKEN}`, "/file") + url.search);
    if (url.pathname.endsWith("/getChat")) {
      const chat = url.searchParams.get("chat_id");
      if (chat === "@empire_war_grp") return json({ ok: true, result: { photo: { small_file_id: "s", big_file_id: "big1" } } });
      if (chat === "@emperors_grp") return json({ ok: true, result: {} });
      return json({ ok: false, description: "Bad Request: chat not found" });
    }
    if (url.pathname.endsWith("/getFile")) return json({ ok: true, result: { file_path: "profile_photos/file_1.jpg" } });
    if (url.pathname.includes("/file/")) return new Response(new Uint8Array([1, 2, 3]));
    throw new Error("unexpected " + address);
  };
}

test("a task chat's real picture comes from Telegram and is kept for an hour", async () => {
  const calls = []; let now = 1_000_000;
  const photo = createChatPhotos({ botToken: TOKEN, fetch: telegram(calls), now: () => now });
  const first = await photo("empire_war_grp");
  assert.deepEqual([[...first.bytes], first.type], [[1, 2, 3], "image/jpeg"]);
  assert.equal(calls.length, 3);
  now += 59 * 60_000;
  await photo("Empire_War_Grp");
  assert.equal(calls.length, 3);
  now += 2 * 60_000;
  await photo("empire_war_grp");
  assert.equal(calls.length, 6);
});
test("a chat without a picture, or one that is not ours, gives nothing", async () => {
  const calls = [];
  const photo = createChatPhotos({ botToken: TOKEN, fetch: telegram(calls) });
  assert.equal(await photo("emperors_grp"), null);
  assert.equal(await photo("someone_else"), null);
  assert.deepEqual(calls, ["/getChat?chat_id=%40emperors_grp"]);
});
test("the last picture stays when Telegram stops answering", async () => {
  let now = 0, down = false;
  const up = telegram();
  const photo = createChatPhotos({ botToken: TOKEN, now: () => now, fetch: (a) => down ? Promise.reject(new Error("offline")) : up(a) });
  await photo("empire_war_grp");
  now += 2 * 3600_000; down = true;
  assert.deepEqual([...(await photo("empire_war_grp")).bytes], [1, 2, 3]);
});
test("the backend serves the picture without sign-in and never for other chats", async () => {
  const app = createApp({ collection: {}, botToken: TOKEN, origins: [], telegramFetch: telegram() });
  await new Promise((r) => app.listen(0, "127.0.0.1", r));
  try {
    const url = `http://127.0.0.1:${app.address().port}`;
    const ok = await fetch(`${url}/chat-photo/empire_war_grp`);
    assert.deepEqual([ok.status, ok.headers.get("content-type"), [...new Uint8Array(await ok.arrayBuffer())]], [200, "image/jpeg", [1, 2, 3]]);
    assert.equal((await fetch(`${url}/chat-photo/someone_else`)).status, 404);
  } finally { app.close(); }
});
