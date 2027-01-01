import { useSyncExternalStore } from "react";
import { openExternalLink } from "@/lib/open-telegram-link";
import { checksumAddress } from "./checksum-address";
import { launchUser } from "./telegram-launch";

/** The owner's WalletConnect (Reown) project ID: a public ID, not a secret. No wallet can connect without it. */
export const WALLETCONNECT_PROJECT_ID = "8df66e6bf2e1c61a7d768ace2fd908fc";
/** BNB Smart Chain, where USDT (BEP20) lives. */
const BSC = "eip155:56";
const KEPT = "emperor-wallet-v1";

/** First six and last six characters with five dots between, capital and small letters as the address has them. */
export const shortAddress = (address: string) => address.length <= 12 ? address : `${address.slice(0, 6)}.....${address.slice(-6)}`;
const isAddress = (text: unknown): text is string => typeof text === "string" && /^0x[0-9a-fA-F]{40}$/.test(text);

/** The address kept on this device for the Telegram user who connected it; nobody else's is shown. */
function keptAddress(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEPT) ?? "null") as { user?: unknown; address?: unknown } | null;
    return kept && kept.user === (launchUser()?.id ?? null) && isAddress(kept.address) ? checksumAddress(kept.address) : null;
  } catch { return null; }
}

// The player's own USDT (BEP20) withdrawal address, once their wallet has given it. Display only.
let address = keptAddress();
const subs = new Set<() => void>();

/** Wallets often hand the address over in small letters only; it is kept with its proper capitals. */
export function setWalletAddress(given: string | null) {
  const next = given && isAddress(given) ? checksumAddress(given) : given;
  address = next;
  try {
    if (next) window.localStorage.setItem(KEPT, JSON.stringify({ user: launchUser()?.id ?? null, address: next }));
    else window.localStorage.removeItem(KEPT);
  } catch { /* private mode: nothing kept */ }
  subs.forEach((f) => f());
}
export function useWalletAddress() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => address, () => null);
}

export class WalletError extends Error {
  constructor(readonly code: "not_set_up" | "no_address") { super(code); }
}

type Client = InstanceType<typeof import("@walletconnect/sign-client").default>;
let client: Promise<Client> | null = null;

// Loaded on first need: the wallet library is large and the map does not need it.
function loadClient(): Promise<Client> {
  client ??= import("@walletconnect/sign-client").then(({ default: SignClient }) => SignClient.init({
    projectId: WALLETCONNECT_PROJECT_ID,
    metadata: { name: "Emperor", description: "Emperor Telegram game", url: window.location.origin, icons: [`${window.location.origin}/favicon.png`] },
  }));
  client.catch(() => { client = null; });
  return client;
}

/** Gets the wallet library ready before the tap, so Trust Wallet opens while the phone still counts the tap as the player's. */
export function prepareWallet() {
  if (WALLETCONNECT_PROJECT_ID) void loadClient().catch(() => undefined);
}

const OPEN_WAIT_MS = 2000;

/**
 * Hands the connection request to Trust Wallet. On a phone the app's own link opens the app
 * itself; when nothing took the player out of the game, Trust Wallet's web link is the fallback
 * (it is all a computer has, and it offers the app or its download).
 */
function openTrustWallet(uri: string) {
  const query = `wc?uri=${encodeURIComponent(uri)}`;
  const web = () => openExternalLink(`https://link.trustwallet.com/${query}`);
  if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return web();
  let left = false;
  const leave = () => { if (document.visibilityState === "hidden") left = true; };
  const blur = () => { left = true; };
  document.addEventListener("visibilitychange", leave);
  window.addEventListener("blur", blur);
  // A new window, never this one: a phone that cannot open the link must not replace the game with an error page.
  try { window.open(`trust://${query}`, "_blank"); } catch { /* refused: the web link follows */ }
  window.setTimeout(() => {
    document.removeEventListener("visibilitychange", leave);
    window.removeEventListener("blur", blur);
    if (!left) web();
  }, OPEN_WAIT_MS);
}

// The request still waiting for the player's answer in Trust Wallet, so a second tap reopens it instead of starting another.
let waiting: { uri: string; address: Promise<string> } | null = null;

/**
 * Opens Trust Wallet to approve the connection and takes the wallet's BNB Smart Chain address,
 * which is where its USDT (BEP20) arrives. Throws when the player refuses or nothing usable comes back.
 */
export async function connectTrustWallet(): Promise<string> {
  if (!WALLETCONNECT_PROJECT_ID) throw new WalletError("not_set_up");
  if (waiting) { openTrustWallet(waiting.uri); return waiting.address; }
  const { uri, approval } = await (await loadClient()).connect({
    optionalNamespaces: { eip155: { chains: [BSC], methods: ["personal_sign"], events: ["accountsChanged", "chainChanged"] } },
  });
  const answer = approval().then((session) => {
    const accounts = session.namespaces["eip155"]?.accounts ?? [];
    // "eip155:56:0x…"; a wallet's address is the same on every EVM chain, so any of its accounts names it.
    const found = (accounts.find((a) => a.startsWith(`${BSC}:`)) ?? accounts[0])?.split(":")[2];
    if (!isAddress(found)) throw new WalletError("no_address");
    setWalletAddress(found);
    return found;
  });
  if (!uri) return answer;
  waiting = { uri, address: answer };
  void answer.catch(() => undefined).then(() => { waiting = null; });
  openTrustWallet(uri);
  return answer;
}

/** Forgets the address on this device and tells Trust Wallet the connection is over. Only the player's tap on Connected does this. */
export function disconnectWallet() {
  setWalletAddress(null);
  if (!WALLETCONNECT_PROJECT_ID) return;
  void loadClient().then((c) => Promise.all(c.session.getAll().map((s) => c.disconnect({ topic: s.topic, reason: { code: 6000, message: "User disconnected." } })))).catch(() => undefined);
}
