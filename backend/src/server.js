import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { createPlayers, Refused, view } from "./players.js";
import { isChatMember, verifyInitData } from "./telegram.js";
import { createChatPhotos } from "./chat-photo.js";

const MAX_BODY = 4096;
const digest = (text) => createHash("sha256").update(text).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));

async function readJson(req) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new Refused("bad_request", 413);
  }
  try {
    const body = text ? JSON.parse(text) : {};
    if (body && typeof body === "object") return body;
  } catch { /* refused below */ }
  throw new Refused("bad_request", 400);
}

export function createApp({ collection, botToken, origins, adsgramSecret = "", now = Date.now, telegramFetch }) {
  const chatPhoto = createChatPhotos({ botToken, now, ...(telegramFetch && { fetch: telegramFetch }) });
  const players = createPlayers(collection, {
    adsConfirmed: !!adsgramSecret, now,
    isMember: (chat, userId) => isChatMember(chat, userId, botToken, telegramFetch),
  });
  // Each needs a signed-in Telegram player and answers with that player's saved state.
  const routes = {
    "POST /me": (id, _body, user) => players.load(user),
    "POST /mining/buy": (id, body) => players.buyMining(id, body.plan),
    "POST /mining/progress": (id, body) => players.mine(id, body.popped),
    "POST /boost/buy": (id) => players.buyBoost(id),
    "POST /boost": (id, body) => players.setBoost(id, body.remainingMs, body.running),
    "POST /fight/start": (id) => players.startFight(id),
    "POST /fight/claim": (id, body) => players.claimFight(id, body.double === true),
    "POST /exchange": (id, body) => players.exchange(id, body.milli),
    "POST /task/chat": (id, body) => players.claimChat(id, body.task),
    "POST /task/friends": (id, body) => players.claimFriends(id, body.goal),
  };

  return createServer(async (req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(body));
    };
    try {
      const url = new URL(req.url ?? "/", "http://backend");
      const origin = req.headers.origin;
      res.setHeader("vary", "Origin");
      if (origin && origins.includes(origin)) {
        res.setHeader("access-control-allow-origin", origin);
        res.setHeader("access-control-allow-headers", "authorization, content-type");
        res.setHeader("access-control-allow-methods", "GET, POST");
        res.setHeader("access-control-max-age", "86400");
      }
      if (req.method === "OPTIONS") {
        res.writeHead(204).end();
        return;
      }
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) return reply(200, { ok: true });

      // The Task page's pictures: public, because an <img> cannot sign in, and limited to our own chats.
      const photoOf = /^\/chat-photo\/([A-Za-z0-9_]{5,32})$/.exec(url.pathname);
      if (req.method === "GET" && photoOf) {
        const photo = await chatPhoto(photoOf[1]);
        if (!photo) return reply(404, { error: "not_found" });
        res.writeHead(200, { "content-type": photo.type, "content-length": photo.bytes.length, "cache-control": "public, max-age=3600", "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin" });
        res.end(photo.bytes);
        return;
      }

      // AdsGram's own call after an ad was watched to the end.
      const ad = /^\/adsgram\/reward\/([^/]+)$/.exec(url.pathname);
      if (req.method === "GET" && ad) {
        if (!adsgramSecret || !same(ad[1], adsgramSecret)) return reply(403, { error: "forbidden" });
        await players.adWatched(url.searchParams.get("userid") ?? "");
        return reply(200, { ok: true });
      }

      const route = Object.hasOwn(routes, `${req.method} ${url.pathname}`) && routes[`${req.method} ${url.pathname}`];
      if (!route) return reply(404, { error: "not_found" });
      const signed = /^tma (.+)$/.exec(req.headers.authorization ?? "");
      const user = signed && verifyInitData(signed[1], botToken, now());
      if (!user) return reply(401, { error: "unauthorized" });
      reply(200, view(await route(user.id, await readJson(req), user)));
    } catch (error) {
      if (error instanceof Refused) return reply(error.status, { error: error.code });
      console.error(error);
      reply(500, { error: "server_error" });
    }
  });
}
