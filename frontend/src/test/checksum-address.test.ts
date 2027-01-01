import { expect, it } from "vitest";
import { checksumAddress } from "@/game/checksum-address";

it("an address the wallet gave in small letters is shown with its own capital letters", () => {
  expect(checksumAddress("0xcaa791addf133e51347136f2cf4bd9c772c50ef1")).toBe("0xCAA791AddF133E51347136F2CF4Bd9C772c50Ef1");
  expect(checksumAddress("0x5AAEB6053F3E94C9B9A09F33669435E7EF1BEAED")).toBe("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed");
});
