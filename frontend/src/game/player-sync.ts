import { setAccount } from "./account";
import { setNeno } from "./neno-balance";
import { plans } from "./plans";
import { callApi, hasBackend, type SavedPlayer } from "./player-api";
import { setReferrals } from "./referrals";
import { setTaskProgress } from "./task-claims";
import { setUsdtMicro } from "./usdt-balance";

const SAVE_EVERY_MS = 5000;

function show(p: SavedPlayer) {
  setNeno(p.nenoMilli);
  setUsdtMicro(p.usdtMicro);
  plans.restore({ coins: p.coins, mining: p.mining, boost: p.boost });
  setAccount({ signedIn: true, displayName: p.name || null, avatarUrl: p.photoUrl });
  setTaskProgress({ claimed: p.claimed, friends: p.friends });
  if (p.referrals) setReferrals(p.referrals.map((f) => ({ name: f.name, avatar: f.photoUrl, balance: f.nenoMilli / 1000 })));
}

/** Shows what is saved for this player, replacing whatever the screen says. */
export const loadPlayer = async () => show(await callApi("/me"));

/** Asks the backend for something only it can grant (a task reward) and shows what it saved; throws its refusal. */
export const request = async (path: string, body: object = {}) => show(await callApi(path, body));

/** Makes a change that is already on screen permanent; when it is refused the screen goes back to what is saved. */
export function save(path: string, body: object = {}) {
  if (!hasBackend) return;
  callApi(path, body).catch(async (reason: unknown) => {
    console.warn("Not saved", path, reason);
    await loadPlayer().catch(() => {});
  });
}

/** Loads the player and keeps saving what their plans give. `onFail` runs when the first load fails. */
export function startPlayerSync(onFail: () => void): () => void {
  if (!hasBackend) return () => {};
  let ready = false, popped = 0, boost = "";
  const send = () => {
    if (!ready) return;
    const { mining, boost: b } = plans.state;
    if (!mining) popped = 0;
    else if (mining.popped !== popped) {
      popped = mining.popped;
      if (popped > 0) save("/mining/progress", { popped });
    }
    const left = b && { remainingMs: Math.floor(b.remainingMs), running: b.running };
    const key = JSON.stringify(left);
    if (left && key !== boost) save("/boost", left);
    boost = key;
  };
  loadPlayer().then(() => { ready = true; }, (reason: unknown) => { console.warn("Player not loaded", reason); onFail(); });
  const id = setInterval(send, SAVE_EVERY_MS);
  document.addEventListener("visibilitychange", send);
  return () => { clearInterval(id); document.removeEventListener("visibilitychange", send); };
}
