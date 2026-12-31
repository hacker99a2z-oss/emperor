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
    };
  } catch {
    return null;
  }
}
