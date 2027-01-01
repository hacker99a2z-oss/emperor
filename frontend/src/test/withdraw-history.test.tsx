import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WithdrawHistory } from "@/components/WithdrawHistory";
import { setWithdrawals, type Withdrawal } from "@/game/withdrawals";

const row = (id: string, status: Withdrawal["status"], postUrl?: string): Withdrawal =>
  ({ id, status, micro: 1_500_000, address: "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01", at: 0, ...(postUrl && { postUrl }) });
afterEach(() => { cleanup(); setWithdrawals([]); vi.restoreAllMocks(); });

it("each withdrawal shows where it stands, and a paid one opens its post in the payment channel", () => {
  setWithdrawals([row("a", "pending"), row("b", "waiting"), row("c", "rejected"), row("d", "paid", "https://t.me/emperors_payment/12")]);
  render(<WithdrawHistory />);
  const rows = screen.getAllByTestId("withdraw-row");
  expect(rows[0]).toHaveTextContent("1.5 USDT");
  expect(rows[0]).toHaveTextContent("Pending");
  expect(rows[1]).toHaveTextContent("Waiting for admin approval");
  expect(rows[2]).toHaveTextContent("Rejected");
  expect(screen.getAllByRole("button")).toHaveLength(1);
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  fireEvent.click(screen.getByRole("button", { name: "View" }));
  expect(open).toHaveBeenCalledWith("https://t.me/emperors_payment/12", "_blank", "noopener,noreferrer");
});

it("with no withdrawal the history says so", () => {
  render(<WithdrawHistory />);
  expect(screen.getByTestId("withdraw-history-empty")).toBeInTheDocument();
});
