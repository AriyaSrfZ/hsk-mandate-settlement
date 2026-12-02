import { hashObject } from "./hash.mjs";

// Settlement must be the one executed for this mandate. A tx id alone is not
// enough: amount, payTo, asset, and mandate hash have to match.
export function settlementBindsMandate(mandate, settlement) {
  if (!mandate || !settlement) return false;
  if (typeof settlement.txId !== "string" || settlement.txId === "") return false;
  return (
    settlement.mandateHash === mandate.mandateHash &&
    settlement.idempotencyKey === mandate.idempotencyKey &&
    settlement.amountMinor === mandate.amountMinor &&
    settlement.payTo === mandate.payTo &&
    settlement.asset === mandate.asset
  );
}

// Hash-chained settlement receipts: each receipt binds the mandate hash,
// request hash, response hash, and the settlement itself to the previous
// receipt hash. Changing one byte of the delivered response, or pairing the
// receipt with a different settlement or a different idempotency key, breaks verification.
// Local prep only; no chain anchoring is claimed.
export function createReceipt({ mandate, request, response, settlement, prevReceiptHash = "genesis" }) {
  if (!settlementBindsMandate(mandate, settlement)) {
    throw new Error("settlement does not bind mandate");
  }
  const receipt = {
    version: "hsk-receipt-prep/2",
    mandateHash: mandate.mandateHash,
    requestHash: hashObject(request),
    responseHash: hashObject(response),
    txId: settlement.txId,
    idempotencyKey: mandate.idempotencyKey,
    settlementMandateHash: settlement.mandateHash,
    amountMinor: settlement.amountMinor,
    payTo: settlement.payTo,
    asset: settlement.asset,
    prevReceiptHash,
  };
  receipt.receiptHash = hashObject(receipt);
  return receipt;
}

export function verifyReceipt(receipt, { request, response, mandate, settlement }) {
  if (!receipt || receipt.version !== "hsk-receipt-prep/2") {
    return { ok: false, reason: "receipt version mismatch" };
  }
  const { receiptHash, ...rest } = receipt;
  if (receiptHash !== hashObject(rest)) return { ok: false, reason: "receipt hash mismatch" };
  if (!request || receipt.requestHash !== hashObject(request)) return { ok: false, reason: "request hash mismatch" };
  if (!response || receipt.responseHash !== hashObject(response)) return { ok: false, reason: "response hash mismatch" };
  if (!mandate || receipt.mandateHash !== mandate.mandateHash) return { ok: false, reason: "mandate hash mismatch" };
  if (!settlementBindsMandate(mandate, settlement)) return { ok: false, reason: "settlement mandate mismatch" };
  if (receipt.txId !== settlement.txId) return { ok: false, reason: "tx mismatch" };
  if (receipt.idempotencyKey !== mandate.idempotencyKey) return { ok: false, reason: "idempotency key mismatch" };
  if (receipt.idempotencyKey !== settlement.idempotencyKey) return { ok: false, reason: "idempotency key mismatch" };
  if (receipt.settlementMandateHash !== settlement.mandateHash) return { ok: false, reason: "settlement mandate mismatch" };
  if (receipt.amountMinor !== settlement.amountMinor) return { ok: false, reason: "amount mismatch" };
  if (receipt.payTo !== settlement.payTo) return { ok: false, reason: "payTo mismatch" };
  if (receipt.asset !== settlement.asset) return { ok: false, reason: "asset mismatch" };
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
