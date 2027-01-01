import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { WithdrawPage } from "@/components/WithdrawPage";
import { setWalletAddress, shortAddress } from "@/game/wallet";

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
