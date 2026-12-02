import { createReceipt, verifyChain } from "./receipts.mjs";

// In-memory receipt ledger: appends hash-chained settlement receipts and
// exports them as JSONL for the demo. Local prep only; nothing here is
// anchored on-chain and exported lines must never be presented as chain
// evidence.
export function createLedger() {
  const receipts = [];
  return {
    append({ mandate, request, response, settlement }) {
      const prevReceiptHash = receipts.length ? receipts[receipts.length - 1].receiptHash : "genesis";
      const receipt = createReceipt({ mandate, request, response, settlement, prevReceiptHash });
      receipts.push(receipt);
      return receipt;
    },
    all() {
      return [...receipts];
    },
    verify() {
      return verifyChain(receipts);
    },
    exportJsonl() {
      return receipts.map((r) => JSON.stringify(r)).join("\n") + (receipts.length ? "\n" : "");
    },
  };
}
