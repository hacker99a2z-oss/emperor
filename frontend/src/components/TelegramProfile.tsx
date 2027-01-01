import { useEffect } from "react";
import plank from "@/assets/profile_plank.png.asset.json";
import { useNenoBalance } from "@/game/neno-balance";
import { useAccount } from "@/game/account";
import { useTelegramUser, whenTelegramUser } from "@/game/telegram-user";
import { PlayerPicture } from "./PlayerPicture";
import neno from "@/assets/neno_balance.png.asset.json";

// Display-only client data. Never use initDataUnsafe for authorization or payouts.
export function TelegramProfile() {
  const user = useTelegramUser();
  useEffect(() => { void whenTelegramUser(); }, []);
  const balance = useNenoBalance();
  const account = useAccount();
  // The player's saved name, else the one Telegram gives; empty until one of them is known.
  const name = (account.signedIn && account.displayName) || [user?.first_name, user?.last_name].filter(Boolean).join(" ");
  // No balance is shown until the player's own is in.
  const known = account.signedIn;
  return (
    <>
      <section aria-label="Telegram profile" data-testid="telegram-profile" className="telegram-profile pointer-events-none absolute z-50 [container-type:inline-size]">
        <img src={plank.url} alt="" draggable={false} className="absolute inset-0 size-full" />
        {/* The player's own Telegram picture, else the first letter of their name. */}
        <PlayerPicture url={account.avatarUrl ?? user?.photo_url} name={name} className="absolute" style={{ left: "7.4%", top: "11%", width: "20.8%", aspectRatio: "1", fontSize: "11cqw" }} />
        <div className="hud-text absolute flex flex-col justify-center" style={{ left: "35%", right: "12%", top: "12%", bottom: "12%" }}>
          <p className="truncate font-extrabold leading-tight" style={{ fontSize: "8.5cqw" }} title={name}>{name}</p>
          <p className="truncate font-extrabold leading-tight tabular-nums" style={{ fontSize: "6.4cqw" }}>{user ? `ID: ${user.id}` : ""}</p>
        </div>
      </section>
      <section aria-label="Neno Token balance" data-testid="neno-balance" className="neno-balance pointer-events-none absolute z-50 [container-type:inline-size]">
        <img src={neno.url} alt="" draggable={false} className="absolute inset-0 size-full" />
        <span className="neno-balance-value hud-text absolute flex items-center justify-center font-extrabold tabular-nums">
          {known ? balance.toFixed(3) : ""}
        </span>
      </section>
    </>
  );
}
