# HSK Mandate Settlement — local Track 2 build

Local build approved by Arya ("HSK build go", 2026-11-30). Still gated, none done: DoraHacks registration/submission, HSP allowlist request send, wallet creation/signing, chain deployment, public repo/demo publish. Revenue: $0.

## What this is

A local skeleton for HSK Chain Horizon Track 2 (Agent Payments & A2A Settlement), built 2026-11-30 inside the hackathon window (opened 2026-11-20) from the organizer page's flow description: the Payment Agent takes the receiving agent's payment terms, creates a Payment Mandate, and after the wallet signature uses HSP's Gateway to verify and execute the on-chain payment.

The skeleton implements the local half of that flow with fail-closed checks:

- Receiver terms validation (exact integer minor-unit amount, payTo, asset, request id).
- Payment Mandate creation binding payer, terms hash, exact amount, expiry, and an idempotency key; payer spend-cap refusal.
- Mandate checks: hash integrity, terms/amount/payTo match, expiry. Any drift fails closed.
- Mock Gateway verify/execute: refuses unsigned execution. The idempotency key is recomputed from payer and request id, so a rewritten key cannot settle again. The same mandate replays without double-settling. A different mandate that reuses the key is an idempotency conflict and is not a success. Transaction ids are `mock-…` prefixed.
- Quote step: locks the mandate amount exactly and expires; executing against an expired or mismatched quote fails closed. A quote is still optional on the mock execute path. A settlement status query lets the receiving agent confirm settlement independently.
- Agent orchestration (`src/agent.mjs`): terms → mandate → quote → execute → delivery → receipt, with delivery produced only after settlement; any refusal, including an idempotency conflict, stops before delivery and writes no receipt.
- Hash-chained settlement receipts binding mandate, request, response, tx id, idempotency key, and the settlement's mandate hash, amount, payTo, and asset. Pairing a receipt with another mandate's settlement, or swapping the idempotency key, fails verification. Tampered responses fail verification. The canonical hash rejects non-finite numbers so NaN cannot stand in for null. The receipt ledger (`src/ledger.mjs`) chains appends and exports JSONL.

## Honest boundaries

- The Gateway and wallet signature are mocked. No HSP API call, wallet signature, or chain transaction has happened; mock ids are never chain evidence.
- Demo data is synthetic. No customer data, production payloads, or user counts.
- Real integration replaces `src/gateway.mjs` only after the gated steps below clear.

## Run

```bash
npm test   # 17 tests
npm run demo
```

Drafts in this folder (none sent/submitted): `HSP_ACCESS_EVIDENCE.md` (official-source access-gate record), `HSP_ALLOWLIST_REQUEST_DRAFT.md` (exact request text for Arya's approval), `SUBMISSION_TEXTS_DRAFT.md`, `DEMO_SCRIPT.md`.

## Gated steps after Arya's go decision (stop at each)

1. DoraHacks registration + submission — exact approval of final texts; live terms recheck at registration; stop on any explicit Iran/excluded-jurisdiction bar, KYC, linked card, payment, or seed/private-key demand.
2. HSP QA access — the official setup guide (read 2026-11-30) requires the connecting environment's public egress IP to be allowlisted by HSP Operations before connecting to the QA MCP endpoint; hackathon participants do not provide app keys (centrally managed). The allowlist request is an external contact and needs Arya's exact approval. No KYC or country restriction is stated in the guide; the only identity step is wallet login.
3. Wallet + test-token preparation — Arya-only/manual steps per the guide: payer wallet creation/login, token approvals, and test-token funding are done by the team manually, never by the agent. The agent never receives a seed phrase or private key, and signing/submission each need explicit approval at the time.
4. HSK Chain testnet/mainnet execution — the guide is QA/testnet only; mainnet deployment is required only for demo-selected teams and winners claiming prizes, under separate exact approval; gas spend needs its own approval.
5. Public Git link + demo video publish — exact approval.

## Sources read for this skeleton

- Organizer page: https://dorahacks.io/hackathon/hskchainseoul/detail (crawl 2026-11-27 07:45 UTC; link targets re-verified live 2026-11-30).
- HSP API documentation link target: https://hashkey-merchant.github.io/en/index.html#/
- HSP Agentic Payment Setup and Execution Guide: https://dorahacks.io/hackathon/hskchainseoul/agentic-payment-guide
