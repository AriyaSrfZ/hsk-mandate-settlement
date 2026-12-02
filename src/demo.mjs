import { createMandate } from "./mandate.mjs";
import { createMockGateway } from "./gateway.mjs";
import { createReceipt, verifyReceipt, verifyChain } from "./receipts.mjs";

// Local demo of the HSK Track 2 flow shape from the organizer page:
// receiver terms -> Payment Mandate -> wallet signature -> Gateway
// verify/execute -> settlement receipt. Signature and Gateway are mocked;
// no wallet, network, or chain calls happen here.
const nowMs = 1_700_000_000_000;
const terms = {
  receiverId: "seller-agent-demo",
  payTo: "demo-payto-address",
  asset: "USDT",
  amountMinor: 250_000, // 0.25 USDT in 6-decimal minor units, demo only
  requestId: "req-demo-001",
};
const request = { task: "evidence-check", payload: "synthetic demo input" };
const response = { verdict: "delivered", detail: "synthetic demo output" };

const mandate = createMandate({ payerId: "buyer-agent-demo", terms, nowMs, spendCapMinor: 1_000_000 });
console.log("mandate created:", mandate.mandateHash.slice(0, 16));

const gateway = createMockGateway();
const unsigned = gateway.verifyAndExecute({ mandate, terms, signaturePresent: false, nowMs });
console.log("unsigned execute refused:", !unsigned.ok, unsigned.reason);

const settled = gateway.verifyAndExecute({ mandate, terms, signaturePresent: true, nowMs });
console.log("settled:", settled.ok, "tx:", settled.settlement.txId);

const replay = gateway.verifyAndExecute({ mandate, terms, signaturePresent: true, nowMs });
console.log("retry replayed, no double settle:", replay.replayed === true);

const receipt = createReceipt({ mandate, request, response, settlement: settled.settlement });
console.log("receipt valid:", verifyReceipt(receipt, { request, response, mandate, settlement: settled.settlement }).ok);

const tampered = verifyReceipt(receipt, {
  request,
  response: { ...response, verdict: "tampered" },
  mandate,
  settlement: settled.settlement,
});
console.log("tampered response rejected:", !tampered.ok, tampered.reason);

console.log("chain valid:", verifyChain([receipt]).ok);

// Full agent flow: delivery happens only after settlement; the ledger
// chains the receipt and exports JSONL for inspection.
import { createLedger } from "./ledger.mjs";
import { runAgentPayment } from "./agent.mjs";

const ledger = createLedger();
const flow = runAgentPayment({
  payerId: "buyer-agent-demo",
  terms: { ...terms, requestId: "req-demo-002" },
  request,
  produceResponse: () => response,
  spendCapMinor: 1_000_000,
  signaturePresent: true,
  nowMs,
  gateway: createMockGateway(),
  ledger,
});
console.log("agent flow settled + delivered:", flow.ok, flow.response.verdict);
console.log("ledger chain valid:", ledger.verify().ok);
console.log("ledger JSONL lines:", ledger.exportJsonl().trim().split("\n").length);
