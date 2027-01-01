import { setAccount } from "./account";
import { setNeno } from "./neno-balance";
import { callApi, hasBackend, type SavedPlayer } from "./player-api";
import { setReferrals } from "./referrals";
import { setTaskProgress } from "./task-claims";
import { launchUser } from "./telegram-launch";
import { setTelegramUser, whenTelegramUser, type TelegramUser } from "./telegram-user";
import { setUsdtMicro } from "./usdt-balance";
import { setWithdrawals } from "./withdrawals";

function show(p: SavedPlayer) {
  setNeno(p.nenoMilli);
  setUsdtMicro(p.usdtMicro);
  setWithdrawals(p.withdrawals);
  setAccount({ signedIn: true, displayName: p.name || null, avatarUrl: p.photoUrl });
  setTaskProgress({ claimed: p.claimed, friends: p.friends });
  if (p.referrals) setReferrals(p.referrals.map((f) => ({ name: f.name, avatar: f.photoUrl, balance: f.nenoMilli / 1000 })));
}

/** The screen before anybody's record is in: no name, nothing owned. */
function showNobody() {
  setNeno(0);
  setUsdtMicro(0);
  setWithdrawals([]);
  setAccount({ signedIn: false, displayName: null, avatarUrl: null });
  setTaskProgress({ claimed: [], friends: 0 });
  setReferrals([]);
}

// What this player's record last said, kept on the device so the next opening shows their own
// name and balances at once instead of waiting for the backend. Display only: the backend's
// answer replaces it, and every payment is decided there.
const LAST_SEEN = "emperor-player-v1";
type LastSeen = { user: TelegramUser; player: SavedPlayer };

export function readLastSeen(): LastSeen | null {
  try {
    const kept = JSON.parse(window.localStorage.getItem(LAST_SEEN) ?? "null") as Partial<LastSeen> | null;
    const { user, player } = kept ?? {};
    if (!user || !Number.isSafeInteger(user.id) || !player || typeof player.nenoMilli !== "number" || typeof player.usdtMicro !== "number") return null;
    return { user, player };
  } catch { return null; }
}
function keepLastSeen(user: TelegramUser | null, player: SavedPlayer, before: LastSeen | null) {
  if (!user) return;
  // Answers that leave the friends list out keep the one already known for this player.
  const referrals = player.referrals ?? (before?.user.id === user.id ? before.player.referrals : undefined);
  try { window.localStorage.setItem(LAST_SEEN, JSON.stringify({ user, player: { ...player, ...(referrals && { referrals }) } })); } catch { /* private mode: nothing kept */ }
}
const forgetLastSeen = () => { try { window.localStorage.removeItem(LAST_SEEN); } catch { /* nothing kept */ } };

/** Shows the backend's answer and keeps it for the next opening. */
function showSaved(p: SavedPlayer) {
  show(p);
  void whenTelegramUser().then((user) => keepLastSeen(user, p, readLastSeen()));
}

/**
 * Opening the game: the player's own last known record is on screen at once. A record kept for
 * somebody else is never shown: it is wiped as soon as Telegram says who opened the game.
 */
export function showLastSeen() {
  const kept = readLastSeen();
  if (!kept) return;
  const opener = launchUser();
  if (opener && opener.id !== kept.user.id) { forgetLastSeen(); return; }
  show(kept.player);
  if (opener) return;
  setTelegramUser(kept.user);
  void whenTelegramUser().then((user) => {
    if (user?.id !== kept.user.id) { forgetLastSeen(); showNobody(); if (!user) setTelegramUser(null); }
  });
}

/** Shows what is saved for this player, replacing whatever the screen says. */
export const loadPlayer = async () => showSaved(await callApi("/me"));

/** Asks the backend for something only it can grant (a task reward) and shows what it saved; throws its refusal. */
export const request = async (path: string, body: object = {}) => showSaved(await callApi(path, body));

/** Makes a change that is already on screen permanent; when it is refused the screen goes back to what is saved. */
export function save(path: string, body: object = {}) {
  if (!hasBackend) return;
  callApi(path, body).catch(async (reason: unknown) => {
    console.warn("Not saved", path, reason);
    await loadPlayer().catch(() => {});
  });
}

/** Opening the game: the last known record at once, then the backend's own. `onFail` runs when that load fails. */
export function startPlayerSync(onFail: () => void) {
  if (!hasBackend) return;
  showLastSeen();
  loadPlayer().catch((reason: unknown) => { console.warn("Player not loaded", reason); onFail(); });
}
