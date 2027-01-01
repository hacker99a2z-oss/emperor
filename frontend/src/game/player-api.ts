import type { Withdrawal } from "./withdrawals";
import { launchData, telegramScriptLoaded } from "./telegram-launch";

// The player's saved record on the owner's own backend (backend/, MongoDB). Without VITE_API_URL
// (the Lovable preview) there is no record: nothing is shown and nothing is paid.
const API_URL = ((import.meta.env["VITE_API_URL"] as string | undefined) ?? "").replace(/\/+$/, "");
export const hasBackend = API_URL !== "";

/** Where the backend serves a Telegram channel's or group's current picture; null without a backend. */
export const chatPhotoUrl = (chat: string): string | null => hasBackend ? `${API_URL}/chat-photo/${encodeURIComponent(chat)}` : null;

export type SavedPlayer = {
  name: string; photoUrl: string | null;
  nenoMilli: number; usdtMicro: number; coins: number;
  /** Task rewards already paid, and (only when counted) the invited friends that count. */
  claimed?: string[]; friends?: number;
  /** Everyone who joined through this player's link (only when the player is loaded). */
  referrals?: { name: string; photoUrl: string | null; nenoMilli: number }[];
  /** The player's own withdrawals, newest first. */
  withdrawals?: Withdrawal[];
};

export class ApiError extends Error {
  constructor(readonly code: string, readonly status: number) { super(code); }
}

const WAIT_MS = 10_000;

/** Telegram's signed launch data: at once inside Telegram; "" in a plain browser once its script is in. */
async function whenLaunchData(): Promise<string> {
  for (const end = Date.now() + WAIT_MS; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
    const data = launchData();
    if (data || telegramScriptLoaded()) return data;
  }
  return "";
}

async function send(path: string, body: object): Promise<SavedPlayer> {
  const initData = hasBackend ? await whenLaunchData() : "";
  if (!initData) throw new ApiError("not_in_telegram", 401);
  const response = await fetch(API_URL + path, {
    method: "POST",
    headers: { authorization: `tma ${initData}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const data = await response.json() as SavedPlayer & { error?: string };
  if (!response.ok) throw new ApiError(data.error ?? "server_error", response.status);
  return data;
}

// One at a time, in the order they were made: a fight is started before it is claimed.
let last: Promise<unknown> = Promise.resolve();
export function callApi(path: string, body: object = {}): Promise<SavedPlayer> {
  const next = last.then(() => send(path, body));
  last = next.catch(() => {});
  return next;
}
