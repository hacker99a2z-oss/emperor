import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/game/player-api", async (original) => ({
  ...(await original<typeof import("@/game/player-api")>()),
  chatPhotoUrl: (chat: string) => `https://backend.test/chat-photo/${chat}`,
}));

import { TaskPage } from "@/components/TaskPage";

afterEach(cleanup);

it("shows each task chat's real Telegram picture, and the drawn one when it cannot load", () => {
  render(<TaskPage />);
  const channel = screen.getByTestId("task-logo-empire_war_grp");
  expect(channel).toHaveAttribute("src", "https://backend.test/chat-photo/empire_war_grp");
  expect(screen.getByTestId("task-logo-emperors_grp")).toHaveAttribute("src", "https://backend.test/chat-photo/emperors_grp");
  expect(screen.getByTestId("task-logo-emperors_payment")).toHaveAttribute("src", "https://backend.test/chat-photo/emperors_payment");

  fireEvent.error(channel);
  expect(channel.getAttribute("src")).toContain("task-neno-official-channel.webp");
});
