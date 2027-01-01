import { useLayoutEffect } from "react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { startPlayerSync } from "@/game/player-sync";

/** Loads the player's own record, before the first paint when the device has it; shows only a message when that fails. */
export function PlayerAccount() {
  useLayoutEffect(() => startPlayerSync(() => toast.error("Could not load your saved balance. Open the game again from Telegram.")), []);
  return <Toaster position="top-center" />;
}
