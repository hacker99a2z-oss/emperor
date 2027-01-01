import { createHmac, timingSafeEqual } from "node:crypto";

const MAX_AGE_S = 24 * 60 * 60;

/**
 * The player behind Telegram's signed launch data, or null when it is forged or old.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifyInitData(initData, botToken, now = Date.now()) {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  params.delete("hash");
  const text = [...params].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const key = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", key).update(text).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, "hex"))) return null;
  const age = now / 1000 - Number(params.get("auth_date"));
  if (!(age < MAX_AGE_S)) return null;
  try {
    const user = JSON.parse(params.get("user") ?? "");
    if (!Number.isSafeInteger(user.id)) return null;
    return {
      id: String(user.id),
      name: [user.first_name, user.last_name].filter(Boolean).join(" "),
      photoUrl: typeof user.photo_url === "string" ? user.photo_url : null,
      // Signed with the rest, so an invite cannot be forged: "ref_<inviter id>" from the Refer page's link.
      inviter: /^ref_(\d{1,20})$/.exec(params.get("start_param") ?? "")?.[1] ?? null,
    };
  } catch {
    return null;
  }
}

const MEMBER = new Set(["creator", "administrator", "member"]);
/** Whether this player is in the chat right now. The bot must be an admin of a channel to see its members. */
export async function isChatMember(chat, userId, botToken, fetch = globalThis.fetch) {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/getChatMember?${new URLSearchParams({ chat_id: `@${chat}`, user_id: userId })}`, { signal: AbortSignal.timeout(15_000) });
  const data = await response.json();
  if (!data.ok) throw new Error(`Telegram getChatMember failed for ${chat}: ${data.description ?? response.status}`);
  const { status, is_member } = data.result;
  return MEMBER.has(status) || (status === "restricted" && is_member === true);
}

/** Calls a Bot API method and answers its result; throws Telegram's own reason when it refuses. */
export async function callTelegram(method, body, botToken, fetch = globalThis.fetch) {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json();
  if (!data.ok) throw new Error(`Telegram ${method} failed: ${data.description ?? response.status}`);
  return data.result;
}
