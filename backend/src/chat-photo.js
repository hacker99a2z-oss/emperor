// The current profile picture of the owner's own Telegram channels and groups, for the Task page.
// Only the chats named here are ever looked up, and the bot token never leaves this file's requests.
const API = "https://api.telegram.org";
const FRESH_MS = 60 * 60_000;
const RETRY_MS = 5 * 60_000;
const MAX_BYTES = 2_000_000;

export const DEFAULT_TASK_CHATS = ["empire_war_grp", "emperors_grp", "emperors_payment"];

export function createChatPhotos({ botToken, chats = DEFAULT_TASK_CHATS, fetch = globalThis.fetch, now = Date.now }) {
  const allowed = new Set(chats.map((chat) => chat.toLowerCase()));
  /** chat -> { at, photo: { bytes, type } | null, pending } */
  const kept = new Map();

  const call = async (method, params) => {
    const response = await fetch(`${API}/bot${botToken}/${method}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(15_000) });
    const data = await response.json();
    if (!data.ok) throw new Error(`Telegram ${method} failed: ${data.description ?? response.status}`);
    return data.result;
  };

  async function load(chat) {
    const info = await call("getChat", { chat_id: `@${chat}` });
    const fileId = info.photo?.big_file_id;
    if (!fileId) return null;
    const file = await call("getFile", { file_id: fileId });
    const response = await fetch(`${API}/file/bot${botToken}/${file.file_path}`, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`Telegram file download failed: ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_BYTES) return null;
    return { bytes, type: /\.png$/i.test(file.file_path) ? "image/png" : "image/jpeg" };
  }

  /** The picture, or null when the chat is not one of ours, has no picture or Telegram cannot give it. */
  return async function chatPhoto(name) {
    const chat = String(name).toLowerCase();
    if (!allowed.has(chat)) return null;
    const entry = kept.get(chat);
    if (entry?.pending) return entry.pending;
    if (entry && now() - entry.at < (entry.photo ? FRESH_MS : RETRY_MS)) return entry.photo;
    const pending = load(chat)
      .then((photo) => { kept.set(chat, { at: now(), photo }); return photo; })
      .catch((error) => {
        console.error(`chat photo ${chat}: ${error.message}`);
        // Telegram is briefly unreachable: keep showing the last picture we had.
        const photo = entry?.photo ?? null;
        kept.set(chat, { at: now() - (photo ? FRESH_MS - RETRY_MS : 0), photo });
        return photo;
      });
    kept.set(chat, { ...(entry ?? { at: 0, photo: null }), pending });
    return pending;
  };
}
