import bg from "@/assets/task-border-restored.png.asset.json";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import channel from "@/assets/task-neno-official-channel.png.asset.json";
import group from "@/assets/task-neno-official-group.png.asset.json";
import payment from "@/assets/task-neno-payment-proof.png.asset.json";
import people from "@/assets/task-people.png.asset.json";
import blue from "@/assets/task-button-blue.png.asset.json";
import green from "@/assets/task-button-green.png.asset.json";
import token from "@/assets/task-token.png.asset.json";
import { openTelegramLink } from "@/lib/open-telegram-link";
import { ApiError, chatPhotoUrl, hasBackend } from "@/game/player-api";
import { request } from "@/game/player-sync";
import { markClaimed, useTaskProgress } from "@/game/task-claims";
import { CHANNEL_REWARD_COINS, REFERRAL_MILESTONES, TASK_CHATS, chatClaim, friendsClaim, milestoneState } from "@/game/task-rules";

// Task page: the "Perform Task and Earn" picture with the marked boxes emptied out,
// so the three task rows and the reward rows sit on clean cream cards.
// The picture is 941x1490 (its own bottom tab bar was cropped off); it is scaled to
// cover the area above the app's tab row, and a flipped copy continues the ground
// behind the tabs so the page never ends on a hard edge.
const W = 941;
const H = 1490;
const BG_W = `max(100cqw, calc(100cqh * ${W} / ${H}))`;
const tasks = [
  { name: "Join Our Channel", message: "Get the latest updates", icon: channel.url, chat: TASK_CHATS[0] },
  { name: "Join Our Group", message: "Be part of our community", icon: group.url, chat: TASK_CHATS[1] },
  { name: "Payment Proof", message: "See payment updates", icon: payment.url, chat: TASK_CHATS[2] },
];
/** The chat's real Telegram picture from the backend; the drawn one until it arrives, and whenever it cannot. */
function ChatLogo({ chat, fallback }: { chat: string; fallback: string }) {
  const live = chatPhotoUrl(chat);
  const [failed, setFailed] = useState(false);
  return <img src={live && !failed ? live : fallback} alt="" className="task-logo shrink-0 rounded-full" draggable={false}
    data-testid={`task-logo-${chat}`} onError={() => setFailed(true)} />;
}
const position = (x: number, y: number, w: number, h: number) => ({ left: `${x / W * 100}%`, top: `${y / H * 100}%`, width: `${w / W * 100}%`, height: `${h / H * 100}%` });

export function TaskPage() {
  const [pending, setPending] = useState<number | null>(null);
  const [ready, setReady] = useState<readonly number[]>([]);
  const [notice, setNotice] = useState("");
  // A new player has no counting friends and nothing claimed; both come from the player's saved record.
  const { claimed, friends: count } = useTaskProgress();
  const [busy, setBusy] = useState<string | null>(null);
  /** Asks for a reward once; the button stays "Claimed" and off for good when it was paid now or before. */
  const claim = async (key: string, path: string, body: object, refused: Record<string, string>) => {
    if (busy || claimed.includes(key)) return false;
    setNotice("");
    if (!hasBackend) { markClaimed(key); return true; }
    setBusy(key);
    try { await request(path, body); return true; }
    catch (reason) {
      const code = reason instanceof ApiError ? reason.code : "";
      if (code === "already_claimed") { markClaimed(key); return true; }
      setNotice(refused[code] ?? (code === "not_in_telegram" ? "Open the game in Telegram to claim." : "Could not claim right now. Try again."));
      return false;
    } finally { setBusy(null); }
  };
  useEffect(() => {
    const returned = () => {
      if (pending === null || document.visibilityState === "hidden") return;
      setReady((old) => old.includes(pending) ? old : [...old, pending]);
      setPending(null);
    };
    window.addEventListener("focus", returned);
    document.addEventListener("visibilitychange", returned);
    return () => { window.removeEventListener("focus", returned); document.removeEventListener("visibilitychange", returned); };
  }, [pending]);
  const act = async (index: number) => {
    const task = tasks[index];
    if (!task) return;
    if (ready.includes(index)) {
      const paid = await claim(chatClaim(task.chat), "/task/chat", { task: index }, { not_member: `Join "${task.name.replace("Join ", "")}" first, then claim.` });
      // Not a member yet: back to Join.
      if (!paid) setReady((old) => old.filter((i) => i !== index));
      return;
    }
    setNotice(""); setPending(index);
    openTelegramLink(`https://t.me/${task.chat}`);
  };
  return (
    <div data-map-control data-testid="task-page" className="task-page absolute inset-0 z-40 overflow-hidden">
      <div
        className="absolute inset-x-0 top-0 [container-type:size]"
        style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 88px)" }}
      >
        <div className="absolute top-0 left-1/2 -translate-x-1/2 [container-type:inline-size]" style={{ width: BG_W }}>
          <img src={bg.url} alt="Perform Task and Earn" draggable={false} className="block w-full max-w-none" />
          {tasks.map((task, index) => <div key={index} className="task-row absolute flex items-center" style={position(115, 309 + index * 130, 715, 111)}>
            <ChatLogo chat={task.chat} fallback={task.icon} />
            <div className="min-w-0 flex-1">
              <p className="task-name truncate">{task.name}</p>
              <p className="task-message truncate">{task.message}</p>
            </div>
            {claimed.includes(chatClaim(task.chat))
              ? <Button variant="ghost" disabled className="task-action task-claimed relative shrink-0" aria-label={`Task ${index + 1} claimed`}>
                <img src={green.url} alt="" className="absolute inset-0 size-full" draggable={false} />
                <span className="task-button-label relative">Claimed</span>
              </Button>
              : <Button variant="ghost" disabled={busy !== null} className="task-action relative shrink-0" aria-label={`${ready.includes(index) ? "Claim" : "Join"} task ${index + 1}`} onClick={() => void act(index)}>
                <img src={ready.includes(index) ? green.url : blue.url} alt="" className="absolute inset-0 size-full" draggable={false} />
                <span className="task-button-label relative">{ready.includes(index) ? <>Claim {CHANNEL_REWARD_COINS}<small>coins</small></> : "Join"}</span>
              </Button>}
          </div>)}
          <div aria-label="Referral reward tasks" tabIndex={0} className="task-milestone-list absolute" style={position(116, 858, 708, 312)}>
            {REFERRAL_MILESTONES.map(({ goal, reward }) => {
              const state = milestoneState(count, goal, claimed.includes(friendsClaim(goal)));
              return <div className="task-milestone flex items-center" key={goal}>
                <img src={people.url} alt="" className="task-referral-logo shrink-0" draggable={false} />
                <span className="task-count flex-1 tabular-nums">{Math.min(count, goal)}/{goal}</span>
                <ArrowRight className="task-arrow shrink-0" aria-hidden />
                <Button variant="ghost" disabled={state !== "claim" || busy !== null} aria-label={state === "claimed" ? `${goal} friends reward claimed` : `Claim ${reward} for ${goal} friends`}
                  className={`task-reward relative shrink-0 ${state === "claimed" ? "task-claimed" : ""}`}
                  onClick={() => void claim(friendsClaim(goal), "/task/friends", { goal }, { not_enough_friends: "Not enough friends have reached 20 Neno yet." })}>
                  <img src={green.url} alt="" draggable={false} className="absolute inset-0 size-full" />
                  {state === "claimed" ? <span className="task-button-label relative">Claimed</span> : <>
                    <span className="task-button-label relative">Claim {reward}</span>
                    <img src={token.url} alt="Neno Token" draggable={false} className="task-token relative" />
                  </>}
                </Button>
              </div>;
            })}
          </div>
          {notice && <p role="status" className="task-notice absolute" style={position(118, 1220, 704, 80)}>{notice}</p>}
          <img
            src={bg.url}
            alt=""
            aria-hidden
            draggable={false}
            className="absolute top-full block w-full max-w-none"
            style={{ transform: "scaleY(-1)" }}
          />
        </div>
      </div>
    </div>
  );
}
