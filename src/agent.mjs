import { createMandate } from "./mandate.mjs";

// Agent-to-agent payment orchestration for HSK Track 2's flow shape:
// receiver terms -> Payment Mandate -> wallet signature -> Gateway
// verify/execute -> seller delivery -> settlement receipt.
//
// Fail-closed ordering: the seller response is produced only after the
// Gateway reports a settled (or idempotently replayed) payment. Any
// refusal — spend cap, unsigned mandate, expired quote, terms drift —
// stops the flow before delivery and writes no receipt.
//
// `signaturePresent` stands in for the wallet signature step, which is
// performed by the wallet in real integration; this module never signs.
export function runAgentPayment({
  payerId,
  terms,
  request,
  produceResponse,
  spendCapMinor,
  signaturePresent,
  nowMs,
  gateway,
  ledger,
}) {
  let mandate;
  try {
    mandate = createMandate({ payerId, terms, nowMs, spendCapMinor });
  } catch (err) {
    return { ok: false, stage: "mandate", reason: err.message };
  }

  const quote = gateway.prepareQuote({ mandate, nowMs });
  if (!quote.ok) return { ok: false, stage: "quote", reason: quote.reason };

  const executed = gateway.verifyAndExecute({
    mandate,
    terms,
    signaturePresent,
    quote,
    nowMs,
  });
  if (!executed.ok) return { ok: false, stage: "execute", reason: executed.reason };

  const response = produceResponse(request);
  const receipt = ledger.append({ mandate, request, response, settlement: executed.settlement });
  return {
    ok: true,
    mandate,
    settlement: executed.settlement,
    replayed: executed.replayed,
    response,
    receipt,
  };
}
