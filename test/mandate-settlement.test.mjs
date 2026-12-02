import { test } from "node:test";
import assert from "node:assert/strict";
import { createMandate, checkMandate } from "../src/mandate.mjs";
import { createMockGateway } from "../src/gateway.mjs";
import { createReceipt, verifyReceipt, verifyChain } from "../src/receipts.mjs";
import { createLedger } from "../src/ledger.mjs";
import { runAgentPayment } from "../src/agent.mjs";

const nowMs = 1_700_000_000_000;
const terms = {
  receiverId: "seller-agent-demo",
  payTo: "demo-payto-address",
  asset: "USDT",
  amountMinor: 250_000,
  requestId: "req-test-001",
};

test("mandate binds exact terms and fails closed on amount drift", () => {
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  assert.equal(checkMandate(mandate, { terms, nowMs }).ok, true);
  const drifted = { ...terms, amountMinor: terms.amountMinor + 1 };
  assert.equal(checkMandate(mandate, { terms: drifted, nowMs }).ok, false);
});

test("spend cap refuses mandates above the payer cap", () => {
  assert.throws(() => createMandate({ payerId: "buyer", terms, nowMs, spendCapMinor: 100 }));
});

test("expired mandate is rejected", () => {
  const mandate = createMandate({ payerId: "buyer", terms, nowMs, ttlMs: 1000 });
  const result = checkMandate(mandate, { terms, nowMs: nowMs + 2000 });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "mandate expired");
});

test("gateway refuses unsigned execution and settles idempotently", () => {
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  const gateway = createMockGateway();
  assert.equal(gateway.verifyAndExecute({ mandate, terms, signaturePresent: false, nowMs }).ok, false);
  const first = gateway.verifyAndExecute({ mandate, terms, signaturePresent: true, nowMs });
  assert.equal(first.ok, true);
  assert.match(first.settlement.txId, /^mock-/);
  const retry = gateway.verifyAndExecute({ mandate, terms, signaturePresent: true, nowMs });
  assert.equal(retry.replayed, true);
  assert.equal(retry.settlement.txId, first.settlement.txId);
});

test("receipt detects response tampering and chain links verify", () => {
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  const gateway = createMockGateway();
  const { settlement } = gateway.verifyAndExecute({ mandate, terms, signaturePresent: true, nowMs });
  const request = { task: "evidence-check" };
  const response = { verdict: "delivered" };
  const receipt = createReceipt({ mandate, request, response, settlement });
  assert.equal(verifyReceipt(receipt, { request, response }).ok, true);
  assert.equal(verifyReceipt(receipt, { request, response: { verdict: "tampered" } }).ok, false);
  const second = createReceipt({ mandate, request, response, settlement, prevReceiptHash: receipt.receiptHash });
  assert.equal(verifyChain([receipt, second]).ok, true);
  assert.equal(verifyChain([second, receipt]).ok, false);
});
