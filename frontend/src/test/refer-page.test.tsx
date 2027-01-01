import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ReferPage } from "@/components/ReferPage";
import { DEMO_REFERRALS } from "@/game/demo-referrals";
import { setReferrals, startingReferrals } from "@/game/referrals";

afterEach(() => { cleanup(); setReferrals(startingReferrals(false)); });

it("the live game starts with no friends listed; only the preview starts with the example friends", () => {
  expect(startingReferrals(true)).toEqual([]);
  expect(startingReferrals(false)).toBe(DEMO_REFERRALS);
});

it("a player with no invited friends sees none, and no example friend", () => {
  setReferrals(startingReferrals(true));
  render(<ReferPage />);
  expect(screen.queryAllByTestId("refer-friend")).toHaveLength(0);
  expect(screen.getByTestId("refer-empty")).toBeInTheDocument();
  for (const demo of DEMO_REFERRALS) expect(screen.queryByText(demo.name)).not.toBeInTheDocument();
});

it("a player's own invited friends are listed with their balances, and no example friend", () => {
  setReferrals([{ name: "Karim", avatar: null, balance: 3.5 }, { name: "Salma", avatar: "https://t.me/i/salma.jpg", balance: 12 }]);
  render(<ReferPage />);
  expect(screen.getAllByTestId("refer-friend")).toHaveLength(2);
  expect(screen.getByText("Karim")).toBeInTheDocument();
  expect(screen.getByText("3.500")).toBeInTheDocument();
  expect(screen.getByText("Salma")).toBeInTheDocument();
  expect(screen.queryByTestId("refer-empty")).not.toBeInTheDocument();
  for (const demo of DEMO_REFERRALS) expect(screen.queryByText(demo.name)).not.toBeInTheDocument();
});
