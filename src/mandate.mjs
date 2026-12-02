import { hashObject } from "./hash.mjs";

// The gateway recomputes this. A caller-supplied key is not trusted.
export function expectedIdempotencyKey(payerId, requestId) {
  return hashObject({ payerId, requestId });
}

// Receiver payment terms, as published by the receiving agent.
// Amounts are integer minor units (e.g. USDT 6-decimal base units as strings
// are converted by callers; this skeleton keeps integer minor units only).
export function validateTerms(terms) {
  if (!terms || typeof terms !== "object") throw new Error("terms missing");
  for (const field of ["receiverId", "payTo", "asset", "amountMinor", "requestId"]) {
    if (terms[field] === undefined || terms[field] === "") {
      throw new Error(`terms field missing: ${field}`);
    }
  }
  if (!Number.isSafeInteger(terms.amountMinor) || terms.amountMinor <= 0) {
    throw new Error("terms amountMinor must be a positive integer");
  }
  return terms;
}

// Payment Mandate: the paying agent's commitment built from receiver terms.
// The mandate binds payer, receiver terms hash, exact amount, and expiry.
// Wallet signature and Gateway execution are gated external steps; this
// skeleton only creates and checks the mandate object locally.
export function createMandate({ payerId, terms, nowMs, ttlMs = 5 * 60 * 1000, spendCapMinor }) {
  validateTerms(terms);
  if (!payerId) throw new Error("payerId missing");
  if (spendCapMinor !== undefined && terms.amountMinor > spendCapMinor) {
    throw new Error("amount exceeds payer spend cap");
  }
  const mandate = {
    version: "hsk-mandate-prep/1",
    payerId,
    receiverId: terms.receiverId,
    payTo: terms.payTo,
    asset: terms.asset,
    amountMinor: terms.amountMinor,
    requestId: terms.requestId,
    termsHash: hashObject(terms),
    issuedAtMs: nowMs,
    expiresAtMs: nowMs + ttlMs,
    // One key per (payer, request). A later mandate with different terms
    // conflicts; it must not replay the earlier settlement.
    idempotencyKey: expectedIdempotencyKey(payerId, terms.requestId),
  };
  mandate.mandateHash = hashObject(mandate);
  return mandate;
}

export function checkMandate(mandate, { terms, nowMs }) {
  validateTerms(terms);
  if (!mandate || mandate.version !== "hsk-mandate-prep/1") {
    return { ok: false, reason: "mandate version mismatch" };
  }
  const { mandateHash, ...rest } = mandate;
  if (mandateHash !== hashObject(rest)) return { ok: false, reason: "mandate hash mismatch" };
  if (mandate.termsHash !== hashObject(terms)) return { ok: false, reason: "terms hash mismatch" };
  if (mandate.requestId !== terms.requestId) return { ok: false, reason: "requestId mismatch" };
  if (!mandate.payerId) return { ok: false, reason: "payerId missing" };
  if (mandate.idempotencyKey !== expectedIdempotencyKey(mandate.payerId, terms.requestId)) {
    return { ok: false, reason: "idempotency key mismatch" };
  }
  if (mandate.amountMinor !== terms.amountMinor) return { ok: false, reason: "amount mismatch" };
  if (mandate.payTo !== terms.payTo) return { ok: false, reason: "payTo mismatch" };
  if (mandate.asset !== terms.asset) return { ok: false, reason: "asset mismatch" };
  if (nowMs > mandate.expiresAtMs) return { ok: false, reason: "mandate expired" };
  return { ok: true };
}
