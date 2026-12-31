import { useEffect, useRef, useState } from "react";
import { CirclePlay, LoaderCircle } from "lucide-react";
import token from "@/assets/neno-token-round.png.asset.json";
import { showRewardAd } from "@/game/adsgram";
import { AD_MULTIPLIER, FIGHT_REWARD_TOKENS, fightRewardMilli } from "@/game/fight-reward";
import { ApiError, callApi, hasBackend } from "@/game/player-api";
import { loadPlayer } from "@/game/player-sync";
import { flyTokensToBalance } from "@/game/token-flight";

/**
 * The pop-up after a fight. Won: claim the tokens, or watch an ad to double them. Lost: no tokens, only OK.
 * Not the Radix dialog: that one switches off pointer events on everything outside itself,
 * and the ad opens outside it.
 */
export function FightReward({ won, onClose }: { /** The five palace models won. */ won: boolean; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null), coin = useRef<HTMLImageElement>(null);
  const paid = useRef(false);
  const [loading, setLoading] = useState(false);
  const watched = useRef(false);
  const [note, setNote] = useState("");
  useEffect(() => { panel.current?.focus(); }, []);

  const pay = async (adWatched: boolean) => {
    if (paid.current) return;
    paid.current = true;
    if (hasBackend) {
      setLoading(true);
      setNote("");
      try {
        await callApi("/fight/claim", { double: adWatched });
      } catch (reason) {
        if (reason instanceof ApiError && reason.code === "no_fight") {
          // Already paid (an earlier answer got lost) or never started: show what is really saved.
          void loadPlayer().catch(() => {});
          onClose();
          return;
        }
        paid.current = false;
        setLoading(false);
        setNote(reason instanceof ApiError && reason.code === "ad_not_confirmed" ? "The ad is not confirmed yet. Tap Double again." : "Could not save. Try again.");
        return;
      }
    }
    const box = coin.current?.getBoundingClientRect();
    flyTokensToBalance(
      box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 },
      fightRewardMilli(adWatched),
    );
    onClose();
  };
  const double = async () => {
    if (loading || paid.current) return;
    setLoading(true);
    setNote("");
    // An ad already watched counts even when saving failed after it.
    watched.current ||= await showRewardAd();
    if (watched.current) { await pay(true); return; }
    setLoading(false);
    setNote("The ad was not completed. Try again or claim.");
  };

  return (
    <div className="fight-reward-shade" data-testid="fight-reward">
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="fight-reward-title" tabIndex={-1} className="fight-reward" data-result={won ? "win" : "lose"}>
        <h2 id="fight-reward-title" className="fight-reward-title">{won ? "You Win" : "You Lose"}</h2>
        <div className="fight-reward-prize">
          {won && <span className="fight-reward-rays" aria-hidden />}
          <img ref={coin} src={token.url} alt="Neno Token" draggable={false} className="fight-reward-token" />
          <p className="fight-reward-amount">{won ? `+${FIGHT_REWARD_TOKENS}` : "0"}</p>
        </div>
        {won ? <><p role="status" className="fight-reward-note">{note}</p>
        <div className="fight-reward-actions">
          <button type="button" className="fight-reward-button" data-kind="double" disabled={loading} aria-busy={loading} onClick={() => void double()}>
            {loading ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <CirclePlay className="size-5" aria-hidden />}
            Double x{AD_MULTIPLIER}
          </button>
          <button type="button" className="fight-reward-button" data-kind="claim" disabled={loading} onClick={() => void pay(false)}>Claim</button>
        </div></> : (
          <button type="button" className="fight-reward-button fight-reward-ok" data-kind="double" onClick={onClose}>OK</button>
        )}
      </div>
    </div>
  );
}
