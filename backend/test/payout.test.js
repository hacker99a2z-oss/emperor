import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { createPayout } from "../src/payout.js";

const hex = (n) => `0x${BigInt(n).toString(16)}`;
const word = (n) => `0x${BigInt(n).toString(16).padStart(64, "0")}`;
/** A stand-in chain node: the wallet holds `usdt` and `bnb` (both in 18 decimals); gas is 50000 at 1 gwei. */
const chain = async ({ usdt, bnb }) => {
  const answers = {
    eth_chainId: () => hex(56), eth_call: () => word(usdt), eth_getBalance: () => hex(bnb), eth_getTransactionCount: () => "0x0",
    eth_estimateGas: () => hex(50_000), eth_gasPrice: () => hex(1e9), eth_maxPriorityFeePerGas: () => hex(1e9),
    eth_getBlockByNumber: () => ({ number: "0x1", hash: word(1), parentHash: word(0), timestamp: "0x1", nonce: "0x0000000000000000", difficulty: "0x0", gasLimit: hex(3e7), gasUsed: "0x0", miner: `0x${"0".repeat(40)}`, extraData: "0x", transactions: [] }),
  };
  const server = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    const asked = JSON.parse(text);
    const one = (q) => ({ jsonrpc: "2.0", id: q.id, result: answers[q.method]?.() ?? null });
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(Array.isArray(asked) ? asked.map(one) : one(asked)));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { server, payout: createPayout({ privateKey: `0x${"11".repeat(32)}`, rpcUrl: `http://127.0.0.1:${server.address().port}` }) };
};
const TO = "0xCAA791AddF133E51347136F2CF4Bd9C772c50Ef1";

test("a wallet with too little USDT or too little BNB for the fee signs nothing and says what it holds", async () => {
  for (const [held, said] of [
    [{ usdt: 10n ** 16n, bnb: 10n ** 18n }, "The wallet has 0.01 USDT and 1.0 BNB. This payment needs 0.02 USDT and BNB for the fee."],
    [{ usdt: 10n ** 18n, bnb: 10n ** 13n }, "The wallet has 1.0 USDT and 0.00001 BNB. This payment needs 0.02 USDT and about 0.00005 BNB for the fee."],
  ]) {
    const { server, payout } = await chain(held);
    try { await assert.rejects(payout.sign(TO, 20_000), (error) => error.code === "wallet_low" && error.detail === said ? true : assert.fail(error.detail ?? error)); }
    finally { server.close(); }
  }
});
test("a wallet with the USDT and the fee signs the payment", async () => {
  const { server, payout } = await chain({ usdt: 10n ** 18n, bnb: 10n ** 18n });
  try {
    const signed = await payout.sign(TO, 20_000);
    assert.match(signed.rawTx, /^0x[0-9a-f]+$/);
    assert.equal(signed.nonce, 0);
  } finally { server.close(); }
});
