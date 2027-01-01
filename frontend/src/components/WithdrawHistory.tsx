import { ExternalLink } from "lucide-react";
import { useWithdrawals, type Withdrawal } from "@/game/withdrawals";
import { shortAddress } from "@/game/wallet";
import { openTelegramLink } from "@/lib/open-telegram-link";

const note = "max-w-[7.5rem] text-right text-[11px] leading-tight font-extrabold";

/** The right side of a row: where the withdrawal stands. */
function Status({ w }: { w: Withdrawal }) {
  if (w.status === "pending") return <span className={`${note} text-[#b26a00]`}>Pending</span>;
  if (w.status === "waiting") return <span className={`${note} text-[#b26a00]`}>Waiting for admin approval</span>;
  if (w.status === "paying") return <span className={`${note} text-[#1565d8]`}>Approved, sending</span>;
  if (w.status === "rejected") return <span className={`${note} text-red-600`}>Rejected</span>;
  // Paid: the button opens its post in the payment channel.
  const { postUrl } = w;
  if (!postUrl) return <span className={`${note} text-[#24901a]`}>Paid</span>;
  return (
    <button type="button" onClick={() => openTelegramLink(postUrl)} className="flex shrink-0 items-center gap-1 rounded-full border-2 border-[#1f7a12] bg-linear-to-b from-[#7ee04a] via-[#3fb51f] to-[#24901a] px-3 py-1 text-xs font-extrabold text-white shadow-[inset_0_2px_0_rgba(255,255,255,.5),0_2px_0_#1a6a10] [text-shadow:0_1px_0_#1a6a10] transition-transform duration-75 active:translate-y-[2px] active:scale-95">
      View <ExternalLink aria-hidden className="size-3.5" strokeWidth={3} />
    </button>
  );
}

const usdt = (micro: number) => (micro / 1e6).toFixed(6).replace(/\.?0+$/, "");
const day = (at: number) => new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function WithdrawHistory() {
  const list = useWithdrawals();
  if (!list.length) return <p data-testid="withdraw-history-empty" className="m-auto px-3 text-center text-sm font-extrabold text-[#5a2a0a]">No withdrawals yet</p>;
  return (
    <ul className="min-h-0 flex-1 divide-y-2 divide-[#f0d78a] overflow-y-auto overscroll-contain px-3 pb-1">
      {list.map((w) => (
        <li key={w.id} data-testid="withdraw-row" data-status={w.status} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold tabular-nums text-[#3a2a00]">{usdt(w.micro)} USDT</p>
            <p className="truncate text-[11px] font-bold text-[#7a5a2a]">{day(w.at)} · {shortAddress(w.address)}</p>
          </div>
          <Status w={w} />
        </li>
      ))}
    </ul>
  );
}
