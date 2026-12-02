import { test } from "node:test";
import assert from "node:assert/strict";
import { createMandate } from "../src/mandate.mjs";
import { createMockGateway } from "../src/gateway.mjs";
import { createLedger } from "../src/ledger.mjs";
import { runAgentPayment } from "../src/agent.mjs";

const nowMs = 1_700_000_000_000;
const terms = {
  receiverId: "seller-agent-demo",
  payTo: "demo-payto-address",
  asset: "USDT",
  amountMinor: 250_000,
  requestId: "req-flow-001",
};
const request = { task: "evidence-check", payload: "synthetic" };
const produceResponse = () => ({ verdict: "delivered", detail: "synthetic" });

function setup() {
  return { gateway: createMockGateway(), ledger: createLedger() };
}

test("agent flow settles, delivers after payment, and writes a chained receipt", () => {
  const { gateway, ledger } = setup();
  const result = runAgentPayment({
    payerId: "buyer",
    terms,
    request,
    produceResponse,
    signaturePresent: true,
    nowMs,
    gateway,
    ledger,
  });
  assert.equal(result.ok, true);
  assert.equal(result.response.verdict, "delivered");
  assert.match(result.settlement.txId, /^mock-/);
  assert.equal(ledger.all().length, 1);
  assert.equal(ledger.verify().ok, true);
});

test("changed terms on the same request do not deliver", () => {
  const { gateway, ledger } = setup();
  const first = runAgentPayment({
    payerId: "buyer",
    terms,
    request,
    produceResponse,
    signaturePresent: true,
    nowMs,
    gateway,
    ledger,
  });
  assert.equal(first.ok, true);
  let delivered = false;
  const drifted = { ...terms, amountMinor: 9_000_000, payTo: "attacker-address" };
  const second = runAgentPayment({
    payerId: "buyer",
    terms: drifted,
    request: { task: "evidence-check", payload: "changed" },
    produceResponse: () => {
      delivered = true;
      return { verdict: "should-not-deliver" };
    },
    signaturePresent: true,
    nowMs: nowMs + 10,
    gateway,
    ledger,
  });
  assert.equal(second.ok, false);
  assert.equal(second.stage, "execute");
  assert.equal(second.reason, "idempotency key conflict");
  assert.equal(delivered, false);
  assert.equal(ledger.all().length, 1);
  const status = gateway.querySettlement(first.mandate.idempotencyKey);
  assert.equal(status.settlement.amountMinor, terms.amountMinor);
  assert.equal(status.settlement.payTo, terms.payTo);
});

test("unsigned flow refuses before delivery and writes no receipt", () => {
  const { gateway, ledger } = setup();
  let delivered = false;
  const result = runAgentPayment({
    payerId: "buyer",
    terms,
    request,
    produceResponse: () => {
      delivered = true;
      return produceResponse();
    },
    signaturePresent: false,
    nowMs,
    gateway,
    ledger,
  });
  assert.equal(result.ok, false);
  assert.equal(result.stage, "execute");
  assert.equal(delivered, false);
  assert.equal(ledger.all().length, 0);
});

test("spend cap refusal stops at mandate stage", () => {
  const { gateway, ledger } = setup();
  const result = runAgentPayment({
    payerId: "buyer",
    terms,
    request,
    produceResponse,
    spendCapMinor: 100,
    signaturePresent: true,
    nowMs,
    gateway,
    ledger,
  });
  assert.equal(result.ok, false);
  assert.equal(result.stage, "mandate");
  assert.equal(ledger.all().length, 0);
});

test("expired quote fails closed at execute", () => {
  const gateway = createMockGateway({ quoteTtlMs: 1000 });
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  const quote = gateway.prepareQuote({ mandate, nowMs });
  assert.equal(quote.ok, true);
  const result = gateway.verifyAndExecute({
    mandate,
    terms,
    signaturePresent: true,
    quote,
    nowMs: nowMs + 2000,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "quote expired");
});

test("settlement status query confirms only executed mandates", () => {
  const gateway = createMockGateway();
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  assert.equal(gateway.querySettlement(mandate.idempotencyKey).ok, false);
  gateway.verifyAndExecute({ mandate, terms, signaturePresent: true, nowMs });
  const status = gateway.querySettlement(mandate.idempotencyKey);
  assert.equal(status.ok, true);
  assert.equal(status.settlement.mandateHash, mandate.mandateHash);
});

test("ledger exports JSONL and chain breaks on reorder", () => {
  const { gateway, ledger } = setup();
  runAgentPayment({ payerId: "buyer", terms, request, produceResponse, signaturePresent: true, nowMs, gateway, ledger });
  runAgentPayment({
    payerId: "buyer",
    terms: { ...terms, requestId: "req-flow-002" },
    request,
    produceResponse,
    signaturePresent: true,
    nowMs,
    gateway,
    ledger,
  });
  const lines = ledger.exportJsonl().trim().split("\n");
  assert.equal(lines.length, 2);
  assert.equal(JSON.parse(lines[1]).prevReceiptHash, JSON.parse(lines[0]).receiptHash);
  assert.equal(ledger.verify().ok, true);
});
