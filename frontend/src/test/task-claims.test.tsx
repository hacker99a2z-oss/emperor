import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/open-telegram-link", () => ({ openTelegramLink: vi.fn() }));

const callApi = vi.hoisted(() => vi.fn());
vi.mock("@/game/player-api", async (real) => ({ ...(await real<typeof import("@/game/player-api")>()), callApi }));

import { TaskPage } from "@/components/TaskPage";
import { ApiError } from "@/game/player-api";
import { setTaskProgress } from "@/game/task-claims";

const saved = { name: "Rafi", photoUrl: null, nenoMilli: 0, usdtMicro: 0, coins: 200, claimed: ["chat:empire_war_grp"], friends: 0 };
const backToClaim = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Join task 1" }));
  fireEvent.focus(window); // back from Telegram
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Claim task 1" })); });
};
afterEach(() => { cleanup(); callApi.mockReset(); setTaskProgress({ claimed: [], friends: 0 }); });

it("a new player sees no friends in More task and cannot claim any referral reward", () => {
  render(<TaskPage />);
  expect(screen.getByText("0/10")).toBeInTheDocument();
  expect(screen.getByText("0/1000")).toBeInTheDocument();
  expect(screen.queryByText(/^2\//)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Claim 5 for 10 friends" })).toBeDisabled();
});

it("a chat task is claimed once, then its button reads Claimed and is off", async () => {
  callApi.mockResolvedValue(saved);
  render(<TaskPage />);
  await backToClaim();
  expect(callApi).toHaveBeenCalledWith("/task/chat", { task: 0 });
  const done = screen.getByRole("button", { name: "Task 1 claimed" });
  expect(done).toBeDisabled();
  expect(done).toHaveTextContent("Claimed");
  expect(screen.queryByRole("button", { name: "Join task 1" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Join task 2" })).toBeEnabled();
});

it("a reward the backend did not pay is never marked Claimed", async () => {
  callApi.mockRejectedValue(new ApiError("not_in_telegram", 401));
  render(<TaskPage />);
  await backToClaim();
  expect(screen.queryByRole("button", { name: "Task 1 claimed" })).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Open the game in Telegram to claim.");
});

it("a referral reward already paid shows Claimed and stays off even with enough friends", () => {
  setTaskProgress({ claimed: ["friends:10"], friends: 12 });
  render(<TaskPage />);
  expect(screen.getByText("10/10")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "10 friends reward claimed" })).toBeDisabled();
});
