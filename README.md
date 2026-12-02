# Mandate Settlement for Agent Payments

An agent-to-agent payment flow for HSK Chain Horizon Track 2 (Agent
Payments & A2A Settlement), built during the hackathon window from the
organizer's flow description: the Payment Agent takes the receiving
agent's payment terms, creates a Payment Mandate, and after wallet
signature uses HSP's Gateway to verify and execute the payment.

## What it implements

Agent payments fail in predictable ways: the amount drifts between quote
and execution, a retry settles twice, or the delivered result cannot be
tied back to the payment that bought it. This project implements the
Track 2 flow with fail-closed checks at each step:

- Receiver terms validation (exact integer minor-unit amount, payTo,
  asset, request id).
- Payment Mandate creation binding payer, terms hash, exact amount,
  expiry, and an idempotency key; a payer spend cap refuses over-cap
  mandates before any signature step.
- Mandate checks: hash integrity, terms/request-id/amount/payTo/asset
  match, idempotency key recomputed from payer and request id, expiry.
  Any drift fails closed.
- Gateway verify/execute: refuses unsigned execution, settles once per
  idempotency key, and replays same-mandate retries without
  double-settling; a different mandate reusing the key is an idempotency
  conflict, not a success. A settlement status query lets the receiving
  agent confirm settlement independently.
- A quote step locks the mandate amount, payTo, and asset exactly and
  expires; executing against an expired or mismatched quote fails closed.
- Agent orchestration (`src/agent.mjs`): terms → mandate → quote →
  execute → delivery → receipt, with delivery produced only after
  settlement; any refusal stops before delivery and writes no receipt.
- Hash-chained settlement receipts binding mandate hash, request hash,
  response hash, settlement id, idempotency key, and the settlement's
  mandate hash, amount, payTo, and asset; pairing a receipt with another
  mandate's settlement fails verification, and changing one byte of the
  delivered response breaks verification. The canonical hash rejects
  non-finite numbers. The receipt ledger (`src/ledger.mjs`) chains
  appends and exports JSONL.

## Honest boundaries

- The Gateway and wallet signature in this repository are local mocks
  (`mock-…` ids) pending HSP QA access and manual wallet setup; no HSP
  API call, wallet signature, or chain transaction is claimed, and mock
  ids are never chain evidence.
- Demo data is synthetic (`examples/payment-terms.json`).
- The integration point is a single Gateway module (`src/gateway.mjs`),
  replaced once HSP QA access clears.

## Run

```bash
npm test   # 20 tests
npm run demo
```

Requires Node.js >= 18. No dependencies.

## Layout

- `src/mandate.mjs` — receiver-terms validation and Payment Mandate
  creation/checks.
- `src/gateway.mjs` — mock Gateway quote, verify/execute, and settlement
  status.
- `src/agent.mjs` — end-to-end agent payment orchestration.
- `src/receipts.mjs`, `src/ledger.mjs`, `src/hash.mjs` — hash-chained
  settlement receipts and JSONL ledger export.
- `src/signature.mjs` — local Ed25519 mandate-hash proof; tampering and
  wrong-key verification fail closed. This is a local proof, not a wallet
  signature or HSP evidence.
- `EVIDENCE_MATRIX.md` — claim-by-claim evidence status.
- `src/demo.mjs` — runnable end-to-end demo.
- `test/` — `node:test` suites for mandate settlement and the agent flow.
- `examples/payment-terms.json` — synthetic receiver terms for the demo.

## Sources

- Organizer page: https://dorahacks.io/hackathon/hskchainseoul/detail
- HSP API documentation: https://hashkey-merchant.github.io/en/index.html#/
- HSP Agentic Payment Setup and Execution Guide:
  https://dorahacks.io/hackathon/hskchainseoul/agentic-payment-guide
