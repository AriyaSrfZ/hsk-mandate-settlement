# Evidence Matrix

| Claim | Evidence | Status |
| --- | --- | --- |
| Mandate binds payer, receiver terms hash, exact amount, payTo, asset, expiry, and idempotency key | `src/mandate.mjs`; mandate tests | verified local |
| Amount/payTo/asset drift fails closed | `checkMandate` tests | verified local |
| Spend cap refuses over-cap mandates before execution | mandate test | verified local |
| Expired mandate is rejected | mandate test | verified local |
| Unsigned execution is refused | mock gateway test | verified local |
| Same-mandate retry replays without double-settling | mock gateway test | verified local |
| Changed terms on the same request id are an idempotency conflict | mock gateway test | verified local |
| Rewritten idempotency key cannot double-settle | mandate/gateway tests | verified local |
| Delivery happens only after settlement | `src/agent.mjs`; agent-flow tests | verified local |
| Receipt detects response tampering and chain order errors | receipt tests | verified local |
| Receipt rejects another mandate's settlement | receipt tests | verified local |
| Local Ed25519 proof signs the mandate hash and rejects tampering/wrong key | `src/signature.mjs`; signature-proof tests | verified local proof |
| HSP Gateway execution | No HSP API call has been made | not done |
| Wallet signature | No wallet signature has been made | not done |
| Chain transaction / `payment-finalized` | No chain transaction exists; mock ids are `mock-…` | not done |

The local signature proof is deliberately labeled as a local proof. It does not replace a wallet signature, HSP Gateway verification, or chain finality.
