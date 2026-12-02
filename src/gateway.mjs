import { checkMandate } from "./mandate.mjs";
import { hashObject } from "./hash.mjs";

function sameSettlement(prior, mandate) {
  return (
    prior.mandateHash === mandate.mandateHash &&
    prior.idempotencyKey === mandate.idempotencyKey &&
    prior.amountMinor === mandate.amountMinor &&
    prior.payTo === mandate.payTo &&
    prior.asset === mandate.asset
  );
}

// Mock Gateway: stands in for HSP Gateway verify/execute during local prep.
// It performs no network, wallet, or chain calls. Transaction ids are
// "mock-…" prefixed and must never be presented as chain evidence.
// Real HSP integration replaces this module only after Arya's exact
// approvals for wallet signature and Gateway access clear.
export function createMockGateway({ quoteTtlMs = 60 * 1000 } = {}) {
  const executed = new Map(); // idempotencyKey -> settlement record

  return {
    // Quote step mirrors a prepare/quote phase: the locked amount is the
    // mandate amount exactly, and the quote expires. Executing against an
    // expired quote fails closed; the caller must re-prepare.
    prepareQuote({ mandate, nowMs }) {
      if (!mandate || mandate.version !== "hsk-mandate-prep/1") {
        return { ok: false, reason: "mandate version mismatch" };
      }
      const { mandateHash, ...rest } = mandate;
      if (mandateHash !== hashObject(rest)) return { ok: false, reason: "mandate hash mismatch" };
      if (nowMs > mandate.expiresAtMs) return { ok: false, reason: "mandate expired" };
      return {
        ok: true,
        quote: {
          mandateHash: mandate.mandateHash,
          amountMinor: mandate.amountMinor,
          asset: mandate.asset,
          payTo: mandate.payTo,
          issuedAtMs: nowMs,
          expiresAtMs: nowMs + quoteTtlMs,
        },
      };
    },

    verifyAndExecute({ mandate, terms, signaturePresent, quote, nowMs }) {
      if (!signaturePresent) return { ok: false, reason: "wallet signature missing" };
      const check = checkMandate(mandate, { terms, nowMs });
      if (!check.ok) return { ok: false, reason: check.reason };
      if (quote !== undefined) {
        const q = quote.quote ?? quote;
        if (q.mandateHash !== mandate.mandateHash) return { ok: false, reason: "quote mandate mismatch" };
        if (q.amountMinor !== mandate.amountMinor) return { ok: false, reason: "quote amount mismatch" };
        if (q.payTo !== mandate.payTo) return { ok: false, reason: "quote payTo mismatch" };
        if (q.asset !== mandate.asset) return { ok: false, reason: "quote asset mismatch" };
        if (nowMs > q.expiresAtMs) return { ok: false, reason: "quote expired" };
      }

      const prior = executed.get(mandate.idempotencyKey);
      if (prior) {
        // Same mandate retries replay. A different mandate on this key conflicts.
        if (!sameSettlement(prior, mandate)) {
          return { ok: false, reason: "idempotency key conflict" };
        }
        return { ok: true, replayed: true, settlement: prior };
      }

      const settlement = {
        txId: `mock-${hashObject({ mandateHash: mandate.mandateHash }).slice(0, 16)}`,
        mandateHash: mandate.mandateHash,
        idempotencyKey: mandate.idempotencyKey,
        amountMinor: mandate.amountMinor,
        asset: mandate.asset,
        payTo: mandate.payTo,
        executedAtMs: nowMs,
      };
      executed.set(mandate.idempotencyKey, settlement);
      return { ok: true, replayed: false, settlement };
    },

    // Status query: lets the receiving agent independently confirm a
    // settlement before treating delivery as payment-safe.
    querySettlement(idempotencyKey) {
      const settlement = executed.get(idempotencyKey);
      if (!settlement) return { ok: false, reason: "settlement not found" };
      return { ok: true, settlement };
    },
  };
}
