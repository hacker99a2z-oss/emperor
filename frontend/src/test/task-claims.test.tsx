import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/open-telegram-link", () => ({ openTelegramLink: vi.fn() }));

import { TaskPage } from "@/components/TaskPage";
import { setTaskProgress } from "@/game/task-claims";

afterEach(() => { cleanup(); setTaskProgress({ claimed: [], friends: 0 }); });

it("a new player sees no friends in More task and cannot claim any referral reward", () => {
  render(<TaskPage />);
  expect(screen.getByText("0/10")).toBeInTheDocument();
  expect(screen.getByText("0/1000")).toBeInTheDocument();
  expect(screen.queryByText(/^2\//)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Claim 5 for 10 friends" })).toBeDisabled();
});

it("a chat task is claimed once, then its button reads Claimed and is off", async () => {
  render(<TaskPage />);
  fireEvent.click(screen.getByRole("button", { name: "Join task 1" }));
  fireEvent.focus(window); // back from Telegram
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Claim task 1" })); });
  const done = screen.getByRole("button", { name: "Task 1 claimed" });
  expect(done).toBeDisabled();
  expect(done).toHaveTextContent("Claimed");
  expect(screen.queryByRole("button", { name: "Join task 1" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Join task 2" })).toBeEnabled();
});

it("a referral reward already paid shows Claimed and stays off even with enough friends", () => {
  setTaskProgress({ claimed: ["friends:10"], friends: 12 });
  render(<TaskPage />);
  expect(screen.getByText("10/10")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "10 friends reward claimed" })).toBeDisabled();
});
