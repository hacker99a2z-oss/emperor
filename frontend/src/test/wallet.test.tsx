import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WithdrawPage } from "@/components/WithdrawPage";
import { setWalletAddress, shortAddress } from "@/game/wallet";

// No real wallet network in tests: a client with no open sessions.
vi.mock("@walletconnect/sign-client", () => ({ default: { init: async () => ({ session: { getAll: () => [] }, disconnect: async () => undefined }) } }));

const ADDRESS = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";
afterEach(() => { cleanup(); setWalletAddress(null); });

it("an address is shortened to its first six and last six characters, letters kept as they are", () => {
  expect(shortAddress(ADDRESS)).toBe("0xAbCd.....CdEf01");
});

it("the button reads Withdraw until a wallet is connected, then names the connected address", () => {
  render(<WithdrawPage />);
  expect(screen.getByTestId("usdt-withdraw")).toHaveTextContent(/^Withdraw$/);
  cleanup();
  setWalletAddress(ADDRESS);
  render(<WithdrawPage />);
  expect(screen.getByTestId("usdt-withdraw")).toHaveTextContent("Withdraw to 0xAbCd.....CdEf01");
});

it("a connected wallet reads Connected and stays kept on the device until the player taps Connected", () => {
  render(<WithdrawPage />);
  expect(screen.getByTestId("wallet-connect")).toHaveTextContent(/^Connect$/);
  cleanup();
  setWalletAddress(ADDRESS);
  expect(window.localStorage.getItem("emperor-wallet-v1")).toContain(ADDRESS);
  // Leaving the page and coming back changes nothing.
  render(<WithdrawPage />);
  cleanup();
  render(<WithdrawPage />);
  expect(screen.getByTestId("wallet-connect")).toHaveTextContent(/^Connected$/);
  fireEvent.click(screen.getByTestId("wallet-connect"));
  expect(screen.getByTestId("wallet-connect")).toHaveTextContent(/^Connect$/);
  expect(screen.getByTestId("usdt-withdraw")).toHaveTextContent(/^Withdraw$/);
  expect(window.localStorage.getItem("emperor-wallet-v1")).toBeNull();
});
