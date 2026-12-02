import { hashObject } from "./hash.mjs";

// Hash-chained settlement receipts: each receipt binds the mandate hash,
// request hash, response hash, and settlement tx id to the previous
// receipt hash. Changing one byte of the delivered response breaks
// verification. Local prep only; no chain anchoring is claimed.
export function createReceipt({ mandate, request, response, settlement, prevReceiptHash = "genesis" }) {
  const receipt = {
    version: "hsk-receipt-prep/1",
    mandateHash: mandate.mandateHash,
    requestHash: hashObject(request),
    responseHash: hashObject(response),
    txId: settlement.txId,
    prevReceiptHash,
  };
  receipt.receiptHash = hashObject(receipt);
  return receipt;
}

export function verifyReceipt(receipt, { request, response }) {
  const { receiptHash, ...rest } = receipt;
  if (receiptHash !== hashObject(rest)) return { ok: false, reason: "receipt hash mismatch" };
  if (receipt.requestHash !== hashObject(request)) return { ok: false, reason: "request hash mismatch" };
  if (receipt.responseHash !== hashObject(response)) return { ok: false, reason: "response hash mismatch" };
  return { ok: true };
}

export function verifyChain(receipts) {
  let prev = "genesis";
  for (const receipt of receipts) {
    if (receipt.prevReceiptHash !== prev) return { ok: false, reason: "chain link mismatch" };
    const { receiptHash, ...rest } = receipt;
    if (receiptHash !== hashObject(rest)) return { ok: false, reason: "receipt hash mismatch" };
    prev = receiptHash;
  }
  return { ok: true };
}
