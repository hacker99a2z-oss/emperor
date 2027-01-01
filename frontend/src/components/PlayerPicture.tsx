import { useState, type CSSProperties } from "react";

/** A player's own Telegram picture; without one, the first letter of their own name. Nothing until either is known. */
export function PlayerPicture({ url, name, className = "", style }: { url: string | null | undefined; name: string; className?: string; style?: CSSProperties }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (url && failed !== url) {
    return <img src={url} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => setFailed(url)}
      data-testid="player-picture" className={`rounded-full object-cover ${className}`} style={style} />;
  }
  const letter = [...name.trim()][0]?.toUpperCase() ?? "";
  return (
    <span aria-hidden data-testid="player-picture"
      className={`flex items-center justify-center rounded-full font-extrabold leading-none text-[var(--refer-field)] ${letter ? "bg-[var(--refer-track)]" : ""} ${className}`} style={style}>
      {letter}
    </span>
  );
}
