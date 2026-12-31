import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FightReward } from "@/components/FightReward";
import { setNeno, takePendingNeno } from "@/game/neno-balance";
import { splitPayout } from "@/game/fight-reward";

const show = vi.fn();
const onClose = vi.fn();
const finished = { done: true, description: "", state: "destroy", error: false };

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  show.mockReset(); onClose.mockReset();
  setNeno(0); takePendingNeno();
  window.Adsgram = { init: () => ({ show, destroy() {}, addEventListener() {}, removeEventListener() {} }) };
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); delete window.Adsgram; });

const open = (won: boolean) => render(<><div data-testid="neno-balance" /><FightReward won={won} onClose={onClose} /></>);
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
    expect(takePendingNeno()).toBe(2000);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(show).not.toHaveBeenCalled();
  });
  it("Double gives 4 tokens after an ad watched to the end", async () => {
    open(true);
    show.mockResolvedValue(finished);
    await tap(/Double/);
    expect(takePendingNeno()).toBe(4000);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("a skipped or missing ad gives nothing, and the 2 tokens can still be claimed", async () => {
    open(true);
    show.mockRejectedValue({ ...finished, done: false });
    await tap(/Double/);
    expect(takePendingNeno()).toBe(0);
    expect(onClose).not.toHaveBeenCalled();
    await tap(/Claim/);
    expect(takePendingNeno()).toBe(2000);
  });
  it("a lost fight says You Lose and pays nothing", async () => {
    open(false);
    expect(screen.getByRole("dialog", { name: "You Lose" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Double|Claim/ })).toBeNull();
    await tap(/OK/);
    expect(takePendingNeno()).toBe(0);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("splits a payout without losing any of it", () => {
    expect(splitPayout(2000, 7).reduce((a, b) => a + b)).toBe(2000);
  });
});
