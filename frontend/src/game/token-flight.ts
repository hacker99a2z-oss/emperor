import token from "@/assets/neno-token-round.webp.asset.json";
import { addNeno } from "./neno-balance";
import { splitPayout } from "./fight-reward";

const COINS = 10;
const STAGGER_MS = 75;
const FLIGHT_MS = 850;
const COIN_PX = 34;
// The middle of the round token drawn in the balance bar, as fractions of the bar.
const ICON = { x: 0.15, y: 0.5 };

const balanceBar = () => document.querySelector<HTMLElement>('[data-testid="neno-balance"]');

/**
 * Tokens burst out of `from`, fly to the balance bar and are added as each one lands.
 * Crediting runs on timers of its own, so leaving the page mid-flight never loses a token.
 */
export function flyTokensToBalance(from: { x: number; y: number }, milli: number) {
  const bar = balanceBar();
  if (!bar || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    addNeno(milli);
    return;
  }
  const box = bar.getBoundingClientRect();
  const to = { x: box.left + box.width * ICON.x, y: box.top + box.height * ICON.y };
  splitPayout(milli, COINS).forEach((part, i) => {
    const angle = (i / COINS) * Math.PI * 2, spread = 46 + (i % 3) * 14;
    const out = { x: from.x + Math.cos(angle) * spread, y: from.y + Math.sin(angle) * spread };
    const at = (p: { x: number; y: number }, scale: number) => `translate(${p.x - COIN_PX / 2}px, ${p.y - COIN_PX / 2}px) scale(${scale})`;
    const coin = document.createElement("img");
    coin.src = token.url;
    coin.alt = "";
    coin.className = "token-flight";
    coin.width = COIN_PX;
    coin.height = COIN_PX;
    coin.style.transform = at(from, 0.4);
    document.body.appendChild(coin);
    const delay = i * STAGGER_MS;
    coin.animate?.([
      { transform: at(from, 0.4), opacity: 0, easing: "cubic-bezier(.2,.8,.3,1)" },
      { transform: at(out, 1.1), opacity: 1, offset: 0.32, easing: "cubic-bezier(.6,0,.8,.5)" },
      { transform: at(to, 0.6), opacity: 1 },
    ], { duration: FLIGHT_MS, delay, fill: "both" });
    setTimeout(() => {
      coin.remove();
      addNeno(part);
      balanceBar()?.animate?.([
        { transform: "scale(1)" }, { transform: "scale(1.09)", filter: "brightness(1.2)" }, { transform: "scale(1)" },
      ], { duration: 180, easing: "ease-out" });
    }, delay + FLIGHT_MS);
  });
}
