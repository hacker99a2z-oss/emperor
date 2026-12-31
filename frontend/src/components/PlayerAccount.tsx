import { useEffect } from "react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { startPlayerSync } from "@/game/player-sync";

/** Keeps the player's balance, coins and plans saved on the backend; shows only a message when that fails. */
export function PlayerAccount() {
  useEffect(() => startPlayerSync(() => toast.error("Could not load your saved balance. Open the game again from Telegram.")), []);
  return <Toaster position="top-center" />;
}
