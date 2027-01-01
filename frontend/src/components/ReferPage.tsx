import { useEffect, useState } from "react";
import { openTelegramLink } from "@/lib/open-telegram-link";
import board from "@/assets/refer-board-wide.png.asset.json";
import copyBtn from "@/assets/refer_copy_button.png.asset.json";
import telegramBtn from "@/assets/refer_telegram_button.png.asset.json";
import avatar1 from "@/assets/avatar_1.png.asset.json";
import { useReferrals } from "@/game/referrals";
import { REFERRAL_BALANCE_GOAL, referralRewardState } from "@/game/task-rules";

// Refer page: the whole Refer & Earn picture (forest extended on both sides), unblurred.
// It is sized by height so the title always shows, and the "Your Referral" box's bottom
// wood edge (row 1228 of 1370) is pinned to the top of the tab row (12px gap + 76px tabs).
// Wider screens grow it to full width; narrower ones only trim forest at the sides.
// Overlays are placed in board-pixel percentages so they stay on the painted boxes.
const W = 1148, H = 1370, BOX_END = 1228 / H;
const BOARD_W = `max(100cqw, calc(100cqh / ${BOX_END.toFixed(5)} * ${W} / ${H}))`;
const pct = (x: number, y: number, w: number, h: number) => ({
  left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%`,
});

// The owner's bot. A player's own Telegram id rides along as the startapp parameter, which
// opens the game itself (not the bot chat) and reaches it as start_param, so the inviter is
// known; outside Telegram the plain bot link is shown.
const BOT_LINK = "https://t.me/empire_warbot";
type TelegramWindow = Window & { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } };
// Everyone who joined through the player's link is listed, oldest first, so the panel scrolls
// down through the whole list. The preview, which has no backend, lists example friends.

export function ReferPage() {
  const [copied, setCopied] = useState(false);
  const [link, setLink] = useState(BOT_LINK);
  const referrals = useReferrals();
  // Display only: a claimed friend stays claimed for this visit.
  const [claimed, setClaimed] = useState<ReadonlySet<number>>(new Set());
  useEffect(() => {
    const id = (window as TelegramWindow).Telegram?.WebApp?.initDataUnsafe?.user?.id;
    if (id) setLink(`${BOT_LINK}?startapp=ref_${id}`);
  }, []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); } catch {
      const t = document.createElement("textarea"); t.value = link; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };
  const share = () => {
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("Join me and mine coins!")}`;
    openTelegramLink(url);
  };
  return (
    <div data-map-control data-testid="refer-page" className="absolute inset-0 z-40 overflow-hidden bg-[#8fd0f5]">
      <div className="absolute inset-x-0 top-0 [container-type:size]" style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 88px)" }}>
        {/* Flipped copy continues the board's ground to the screen edge on short screens. */}
        <div
          aria-hidden
          className="pointer-events-none absolute bottom-0 left-1/2"
          style={{ width: BOARD_W, transform: `translate(-50%, calc(${(2 - BOX_END).toFixed(5)} * 100% - 1px))` }}
        >
          <img src={board.url} alt="" draggable={false} className="block w-full max-w-none" style={{ transform: "scaleY(-1)" }} />
        </div>
        <div
          className="absolute bottom-0 left-1/2 [container-type:inline-size]"
          style={{ width: BOARD_W, transform: `translate(-50%, ${((1 - BOX_END) * 100).toFixed(3)}%)` }}
        >
          <img src={board.url} alt="Refer & Earn" draggable={false} className="block w-full max-w-none" />

          {/* Your Referral Link: link text on the left, Copy button on the right inside the box */}
          <div className="absolute flex items-center gap-[1cqw] pl-[2.4cqw] pr-[0.8cqw]" style={pct(250, 332, 662, 86)}>
            <span data-testid="refer-link" className="min-w-0 flex-1 truncate font-bold text-[var(--refer-ink)]" style={{ fontSize: "2.6cqw" }}>
              {link}
            </span>
            <button type="button" onClick={copy} aria-label="Copy referral link" className="relative h-[82%] shrink-0 transition-transform active:scale-95">
              <img src={copyBtn.url} alt="" draggable={false} className="h-full w-auto rounded-[1.6cqw]" />
              {copied && (
                <span className="absolute -top-[4.5cqw] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--refer-ink)] px-[1.5cqw] py-[0.4cqw] font-bold text-[var(--refer-field)]" style={{ fontSize: "2.2cqw" }}>
                  Copied!
                </span>
              )}
            </button>
          </div>

          {/* Share on Telegram */}
          <button
            type="button"
            onClick={share}
            aria-label="Share on Telegram"
            className="absolute flex items-center justify-center transition-transform active:scale-95"
            style={pct(330, 432, 490, 90)}
          >
            <img src={telegramBtn.url} alt="" draggable={false} className="h-full w-auto rounded-[4cqw]" />
          </button>

          {/* Reward rule, drawn over the painted one: a cream patch in the panel's own colour. */}
          <p
            className="absolute flex items-center justify-center whitespace-nowrap text-center font-extrabold text-[var(--refer-rule)]"
            style={{ ...pct(344, 620, 460, 74), fontSize: "2.45cqw", lineHeight: 1.2, background: "var(--refer-panel)", boxShadow: "0 0 1cqw 0.6cqw var(--refer-panel)" }}
          >
            When your friend's balance<br />reaches {REFERRAL_BALANCE_GOAL} Neno Token, you get:
          </p>

          {/* Your Referral list: everyone, scrolled down inside the cream panel.
              avatar · name · balance progress toward the goal (fixed column) */}
          <ul
            className="absolute flex flex-col justify-start gap-[1cqw] overflow-y-auto overscroll-contain px-[2.5cqw] py-[2cqw] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            style={pct(228, 936, 696, 262)}
          >
            {referrals.length === 0 && (
              <li data-testid="refer-empty" className="m-auto text-center font-extrabold text-[var(--refer-ink)]" style={{ fontSize: "3cqw" }}>
                No friends yet. Share your link!
              </li>
            )}
            {referrals.map((r, i) => (
              <li key={i} data-testid="refer-friend" className="flex shrink-0 items-center gap-[2cqw]" style={{ height: "6.4cqw" }}>
                <img src={r.avatar ?? avatar1.url} alt="" draggable={false} referrerPolicy="no-referrer"
                  onError={(e) => { if (!e.currentTarget.src.endsWith(avatar1.url)) e.currentTarget.src = avatar1.url; }}
                  className="aspect-square h-full w-auto shrink-0 rounded-full object-cover" />
                <span className="min-w-0 flex-1 truncate font-extrabold text-[var(--refer-ink)]" style={{ fontSize: "3.2cqw" }}>{r.name}</span>
                <div className="flex shrink-0 items-center" style={{ width: "14.5cqw" }}>
                  <BalanceBar balance={r.balance} claimed={claimed.has(i)} onClaim={() => setClaimed((done) => new Set(done).add(i))} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// Balance bar: brown track, blue fill while the friend's profile balance grows, green
// Claim at the goal, and a flat "Claimed" once taken, since each friend pays out once.
const GOAL = REFERRAL_BALANCE_GOAL;
function BalanceBar({ balance, claimed, onClaim }: { balance: number; claimed: boolean; onClaim: () => void }) {
  const state = referralRewardState(balance, claimed);
  const pctDone = state === "progress" ? Math.min(100, (balance / GOAL) * 100) : 100;
  const fill = state === "claim" ? "var(--refer-fill)" : state === "claimed" ? "var(--refer-track)" : "var(--refer-blue)";
  const glow = state === "claim" ? "var(--refer-fill-glow)" : state === "claimed" ? "var(--refer-track-edge)" : "var(--refer-blue-glow)";
  return (
    <div className="relative h-[3.4cqw] flex-1 overflow-hidden rounded-full bg-[var(--refer-track)]" style={{ boxShadow: "inset 0 0 0 1px var(--refer-track-edge)" }}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pctDone}%`, backgroundImage: `linear-gradient(180deg, rgba(255,255,255,0.6) 0%, rgba(255,255,255,0.15) 45%, rgba(255,255,255,0) 50%), linear-gradient(180deg, ${fill}, ${glow})` }} />
      {state === "claim" ? (
        <button type="button" onClick={onClaim} className="absolute inset-0 flex items-center justify-center font-extrabold leading-none text-[var(--refer-field)] active:scale-95" style={{ fontSize: "2.2cqw", textShadow: "0 1px 0 var(--refer-bar-edge)" }}>
          Claim
        </button>
      ) : (
        <span className="absolute inset-0 flex items-center justify-center font-extrabold leading-none text-[var(--refer-field)]" style={{ fontSize: "2cqw", textShadow: "0 1px 1px var(--refer-ink)" }}>
          {state === "claimed" ? "Claimed" : balance.toFixed(3)}
        </span>
      )}
    </div>
  );
}
