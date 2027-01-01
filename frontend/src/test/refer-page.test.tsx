import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ReferPage } from "@/components/ReferPage";
import { setReferrals } from "@/game/referrals";

afterEach(() => { cleanup(); setReferrals([]); });

it("a player with no invited friends sees nobody listed", () => {
  render(<ReferPage />);
  expect(screen.queryAllByTestId("refer-friend")).toHaveLength(0);
  expect(screen.getByTestId("refer-empty")).toBeInTheDocument();
});

it("a player's own invited friends are listed with their balances, and nobody else", () => {
  setReferrals([{ name: "Karim", avatar: null, balance: 3.5 }, { name: "Salma", avatar: "https://t.me/i/salma.jpg", balance: 12 }]);
  render(<ReferPage />);
  expect(screen.getAllByTestId("refer-friend")).toHaveLength(2);
  expect(screen.getByText("Karim")).toBeInTheDocument();
  expect(screen.getByText("3.500")).toBeInTheDocument();
  expect(screen.getByText("Salma")).toBeInTheDocument();
  expect(screen.queryByTestId("refer-empty")).not.toBeInTheDocument();
});
