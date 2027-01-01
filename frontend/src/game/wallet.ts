import { useSyncExternalStore } from "react";
import { openExternalLink } from "@/lib/open-telegram-link";
import { launchUser } from "./telegram-launch";

/** The owner's WalletConnect (Reown) project ID: a public ID, not a secret. No wallet can connect without it. */
export const WALLETCONNECT_PROJECT_ID = "8df66e6bf2e1c61a7d768ace2fd908fc";
/** BNB Smart Chain, where USDT (BEP20) lives. */
const BSC = "eip155:56";
const KEPT = "emperor-wallet-v1";

/** First six and last six characters with five dots between, letters exactly as the wallet gave them. */
export const shortAddress = (address: string) => address.length <= 12 ? address : `${address.slice(0, 6)}.....${address.slice(-6)}`;
const isAddress = (text: unknown): text is string => typeof text === "string" && /^0x[0-9a-fA-F]{40}$/.test(text);

/** The address kept on this device for the Telegram user who connected it; nobody else's is shown. */
function keptAddress(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEPT) ?? "null") as { user?: unknown; address?: unknown } | null;
    return kept && kept.user === (launchUser()?.id ?? null) && isAddress(kept.address) ? kept.address : null;
  } catch { return null; }
}

// The player's own USDT (BEP20) withdrawal address, once their wallet has given it. Display only.
let address = keptAddress();
const subs = new Set<() => void>();

export function setWalletAddress(next: string | null) {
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

/**
 * Opens Trust Wallet to approve the connection and takes the wallet's BNB Smart Chain address,
 * which is where its USDT (BEP20) arrives. Throws when the player refuses or nothing usable comes back.
 */
export async function connectTrustWallet(): Promise<string> {
  if (!WALLETCONNECT_PROJECT_ID) throw new WalletError("not_set_up");
  // Loaded on the first tap: the wallet library is large and the map does not need it.
  client ??= import("@walletconnect/sign-client").then(({ default: SignClient }) => SignClient.init({
    projectId: WALLETCONNECT_PROJECT_ID,
    metadata: { name: "Emperor", description: "Emperor Telegram game", url: window.location.origin, icons: [`${window.location.origin}/favicon.png`] },
  }));
  client.catch(() => { client = null; });
  const { uri, approval } = await (await client).connect({
    optionalNamespaces: { eip155: { chains: [BSC], methods: ["personal_sign"], events: ["accountsChanged", "chainChanged"] } },
  });
  if (uri) openExternalLink(`https://link.trustwallet.com/wc?uri=${encodeURIComponent(uri)}`);
  const accounts = (await approval()).namespaces["eip155"]?.accounts ?? [];
  // "eip155:56:0x…"; a wallet's address is the same on every EVM chain, so any of its accounts names it.
  const found = (accounts.find((a) => a.startsWith(`${BSC}:`)) ?? accounts[0])?.split(":")[2];
  if (!isAddress(found)) throw new WalletError("no_address");
  setWalletAddress(found);
  return found;
}
