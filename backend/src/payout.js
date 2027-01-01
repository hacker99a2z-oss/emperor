import { Contract, JsonRpcProvider, Wallet, formatEther, keccak256 } from "ethers";

/** USDT on BNB Smart Chain (BEP20); it counts in 18 decimals there. */
export const USDT_BEP20 = "0x55d398326f99059fF775485246999027B3197955";
const TOKEN = ["function transfer(address to, uint256 amount) returns (bool)", "function balanceOf(address owner) view returns (uint256)"];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * Pays USDT (BEP20) from the owner's wallet. A payment is signed first and kept by the caller, then
 * sent: sending the same signed payment again can never pay twice, because it is the same transaction.
 */
export function createPayout({ privateKey, rpcUrl = "https://bsc-dataseed.binance.org", token = USDT_BEP20, waitMs = 45_000 }) {
  const provider = new JsonRpcProvider(rpcUrl, 56, { staticNetwork: true });
  const wallet = new Wallet(privateKey, provider);
  const usdt = new Contract(token, TOKEN, wallet);
  return {
    address: wallet.address,
    /**
     * Throws without anything being sent; code "wallet_low" when the wallet lacks the USDT or the BNB
     * for the fee, and then `detail` says what the wallet holds and what this payment needs.
     */
    async sign(to, micro) {
      const amount = BigInt(micro) * 10n ** 12n;
      const [usdtHeld, bnbHeld] = await Promise.all([usdt.balanceOf(wallet.address), provider.getBalance(wallet.address)]);
      const low = (fee) => Object.assign(new Error("Payout wallet is low"), {
        code: "wallet_low",
        detail: `The wallet has ${formatEther(usdtHeld)} USDT and ${formatEther(bnbHeld)} BNB. This payment needs ${formatEther(amount)} USDT${fee === undefined ? " and BNB for the fee" : ` and about ${formatEther(fee)} BNB for the fee`}.`,
      });
      if (usdtHeld < amount) throw low();
      let filled;
      try { filled = await wallet.populateTransaction(await usdt.transfer.populateTransaction(to, amount)); }
      catch (error) { throw error?.code === "INSUFFICIENT_FUNDS" ? low() : error; }
      const fee = BigInt(filled.gasLimit) * BigInt(filled.gasPrice ?? filled.maxFeePerGas);
      if (bnbHeld < fee) throw low(fee);
      const rawTx = await wallet.signTransaction(filled);
      return { rawTx, hash: keccak256(rawTx), nonce: Number(filled.nonce) };
    },
    /** "paid", "failed" (the chain refused it), "dead" (it can never go through any more) or "unknown" (not in a block yet). */
    async settle({ rawTx, hash, nonce }) {
      let receipt = await provider.getTransactionReceipt(hash);
      if (!receipt) {
        // "already known" and "nonce too low" are answered by the receipt and the count below.
        await provider.broadcastTransaction(rawTx).catch(() => {});
        receipt = await provider.waitForTransaction(hash, 1, waitMs).catch(() => null);
      }
      if (!receipt && (await provider.getTransactionCount(wallet.address, "latest")) > nonce) {
        // Its number was used up: either by this payment (the receipt is just late) or by another one.
        await sleep(6000);
        receipt = await provider.getTransactionReceipt(hash);
        if (!receipt) return "dead";
      }
      return receipt ? (receipt.status === 1 ? "paid" : "failed") : "unknown";
    },
  };
}
