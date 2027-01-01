import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const callApi = vi.hoisted(() => vi.fn());
vi.mock("@/game/player-api", async (real) => ({ ...(await real<typeof import("@/game/player-api")>()), callApi }));

import { FightReward } from "@/components/FightReward";
import { setNeno, useNenoBalance } from "@/game/neno-balance";
import { ApiError } from "@/game/player-api";
import { splitPayout } from "@/game/fight-reward";

const show = vi.fn();
const onClose = vi.fn();
const finished = { done: true, description: "", state: "destroy", error: false };

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  show.mockReset(); onClose.mockReset(); callApi.mockReset(); callApi.mockResolvedValue({});
  setNeno(0);
  window.Adsgram = { init: () => ({ show, destroy() {}, addEventListener() {}, removeEventListener() {} }) };
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); delete window.Adsgram; });

const Balance = () => <div data-testid="neno-balance">{useNenoBalance().toFixed(3)}</div>;
const open = (won: boolean) => render(<><Balance /><FightReward won={won} onClose={onClose} /></>);
const balance = () => screen.getByTestId("neno-balance").textContent;
const tap = async (name: RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
};

describe("the reward after a fight", () => {
  it("Claim gives 2 tokens and closes, once", async () => {
    open(true);
    expect(screen.getByRole("dialog", { name: "You Win" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Claim/ }));
    await tap(/Claim/);
    expect(balance()).toBe("2.000");
    expect(callApi).toHaveBeenCalledTimes(1);
    expect(callApi).toHaveBeenCalledWith("/fight/claim", { double: false });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(show).not.toHaveBeenCalled();
  });
  it("Double gives 4 tokens after an ad watched to the end", async () => {
    open(true);
    show.mockResolvedValue(finished);
    await tap(/Double/);
    expect(balance()).toBe("4.000");
    expect(callApi).toHaveBeenCalledWith("/fight/claim", { double: true });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("a skipped or missing ad gives nothing, and the 2 tokens can still be claimed", async () => {
    open(true);
    show.mockRejectedValue({ ...finished, done: false });
    await tap(/Double/);
    expect(balance()).toBe("0.000");
    expect(onClose).not.toHaveBeenCalled();
    await tap(/Claim/);
    expect(balance()).toBe("2.000");
  });
  it("a lost fight says You Lose and pays nothing", async () => {
    open(false);
    expect(screen.getByRole("dialog", { name: "You Lose" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Double|Claim/ })).toBeNull();
    await tap(/OK/);
    expect(balance()).toBe("0.000");
    expect(callApi).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("nothing is added on screen when the backend has not paid", async () => {
    callApi.mockRejectedValue(new ApiError("not_in_telegram", 401));
    open(true);
    await tap(/Claim/);
    expect(balance()).toBe("0.000");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Could not save. Try again.");
  });
  it("splits a payout without losing any of it", () => {
    expect(splitPayout(2000, 7).reduce((a, b) => a + b)).toBe(2000);
  });
});
