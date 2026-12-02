import { test } from "node:test";
import assert from "node:assert/strict";
import { createMandate, checkMandate } from "../src/mandate.mjs";
import { createMockGateway } from "../src/gateway.mjs";
import { createReceipt, verifyReceipt, verifyChain } from "../src/receipts.mjs";
import { hashObject } from "../src/hash.mjs";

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

test("changed terms on the same request id are an idempotency conflict", () => {
  const gateway = createMockGateway();
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  const first = gateway.verifyAndExecute({ mandate, terms, signaturePresent: true, nowMs });
  assert.equal(first.ok, true);

  const drifted = { ...terms, amountMinor: 9_000_000, payTo: "attacker-address" };
  const other = createMandate({ payerId: "buyer", terms: drifted, nowMs: nowMs + 10 });
  assert.equal(other.idempotencyKey, mandate.idempotencyKey);
  const replay = gateway.verifyAndExecute({
    mandate: other,
    terms: drifted,
    signaturePresent: true,
    nowMs: nowMs + 10,
  });
  assert.equal(replay.ok, false);
  assert.equal(replay.reason, "idempotency key conflict");
  const status = gateway.querySettlement(mandate.idempotencyKey);
  assert.equal(status.settlement.txId, first.settlement.txId);
  assert.equal(status.settlement.amountMinor, terms.amountMinor);
  assert.equal(status.settlement.payTo, terms.payTo);
});

test("rewritten idempotency key does not double-settle", () => {
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  const gateway = createMockGateway();
  const first = gateway.verifyAndExecute({ mandate, terms, signaturePresent: true, nowMs });
  assert.equal(first.ok, true);

  const forged = { ...mandate };
  delete forged.mandateHash;
  forged.idempotencyKey = hashObject({ payerId: "buyer", requestId: terms.requestId, nonce: "2" });
  forged.mandateHash = hashObject(forged);
  const check = checkMandate(forged, { terms, nowMs });
  assert.equal(check.ok, false);
  assert.equal(check.reason, "idempotency key mismatch");
  const second = gateway.verifyAndExecute({ mandate: forged, terms, signaturePresent: true, nowMs });
  assert.equal(second.ok, false);
  assert.equal(second.reason, "idempotency key mismatch");
  assert.equal(gateway.querySettlement(forged.idempotencyKey).ok, false);
  assert.equal(gateway.querySettlement(mandate.idempotencyKey).settlement.txId, first.settlement.txId);

  const swapped = { ...mandate };
  delete swapped.mandateHash;
  swapped.requestId = "req-other";
  swapped.idempotencyKey = hashObject({ payerId: "buyer", requestId: "req-other" });
  swapped.mandateHash = hashObject(swapped);
  const swappedCheck = checkMandate(swapped, { terms, nowMs });
  assert.equal(swappedCheck.ok, false);
  assert.equal(swappedCheck.reason, "requestId mismatch");
});

test("receipt detects response tampering and chain links verify", () => {
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  const gateway = createMockGateway();
  const { settlement } = gateway.verifyAndExecute({ mandate, terms, signaturePresent: true, nowMs });
  const request = { task: "evidence-check" };
  const response = { verdict: "delivered" };
  const receipt = createReceipt({ mandate, request, response, settlement });
  assert.equal(verifyReceipt(receipt, { request, response, mandate, settlement }).ok, true);
  assert.equal(
    verifyReceipt(receipt, { request, response: { verdict: "tampered" }, mandate, settlement }).ok,
    false,
  );
  const second = createReceipt({
    mandate,
    request,
    response,
    settlement,
    prevReceiptHash: receipt.receiptHash,
  });
  assert.equal(verifyChain([receipt, second]).ok, true);
  assert.equal(verifyChain([second, receipt]).ok, false);
});

test("receipt rejects a settlement from another mandate", () => {
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  const otherTerms = { ...terms, requestId: "req-other" };
  const other = createMandate({ payerId: "buyer", terms: otherTerms, nowMs });
  const gateway = createMockGateway();
  const { settlement } = gateway.verifyAndExecute({ mandate, terms, signaturePresent: true, nowMs });
  const request = { task: "evidence-check" };
  const response = { verdict: "delivered" };
  assert.throws(() => createReceipt({ mandate: other, request, response, settlement }));
  const receipt = createReceipt({ mandate, request, response, settlement });
  assert.equal(verifyReceipt(receipt, { request, response, mandate, settlement }).ok, true);
  const wrongMandate = verifyReceipt(receipt, { request, response, mandate: other, settlement });
  assert.equal(wrongMandate.ok, false);
  assert.equal(wrongMandate.reason, "mandate hash mismatch");
  const wrongSettlement = {
    ...settlement,
    mandateHash: other.mandateHash,
    amountMinor: 1,
    payTo: "attacker-address",
    asset: "ETH",
  };
  const mismatched = verifyReceipt(receipt, { request, response, mandate, settlement: wrongSettlement });
  assert.equal(mismatched.ok, false);
  assert.equal(mismatched.reason, "settlement mandate mismatch");
});

test("receipt binds the idempotency key", () => {
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  const gateway = createMockGateway();
  const { settlement } = gateway.verifyAndExecute({ mandate, terms, signaturePresent: true, nowMs });
  const request = { task: "evidence-check" };
  const response = { verdict: "delivered" };
  const receipt = createReceipt({ mandate, request, response, settlement });
  assert.equal(receipt.idempotencyKey, mandate.idempotencyKey);
  assert.equal(settlement.idempotencyKey, mandate.idempotencyKey);
  assert.equal(verifyReceipt(receipt, { request, response, mandate, settlement }).ok, true);

  const { receiptHash, ...rest } = receipt;
  const swapped = { ...rest, idempotencyKey: hashObject({ payerId: "buyer", requestId: "other" }) };
  swapped.receiptHash = hashObject(swapped);
  const result = verifyReceipt(swapped, { request, response, mandate, settlement });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "idempotency key mismatch");
});

test("canonical hash rejects non-finite numbers", () => {
  assert.throws(() => hashObject({ v: NaN }), /non-finite number/);
  assert.throws(() => hashObject({ v: Infinity }), /non-finite number/);
  assert.equal(typeof hashObject({ v: null }), "string");
});
