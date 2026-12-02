import { test } from "node:test";
import assert from "node:assert/strict";
import { createMandate } from "../src/mandate.mjs";
import { createLocalSigningKey, signMandate, verifyMandateSignature } from "../src/signature.mjs";

const nowMs = 1_700_000_000_000;
const terms = {
  receiverId: "seller-agent-demo",
  payTo: "demo-payto-address",
  asset: "USDT",
  amountMinor: 250_000,
  requestId: "req-signature-001",
};

test("local signature proof verifies the mandate hash", () => {
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  const key = createLocalSigningKey();
  const proof = signMandate(mandate, key.privateKeyPem);
  assert.equal(verifyMandateSignature(mandate, proof, key.publicKeyPem).ok, true);
});

test("local signature proof rejects a tampered mandate", () => {
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  const key = createLocalSigningKey();
  const proof = signMandate(mandate, key.privateKeyPem);
  const tampered = { ...mandate, amountMinor: mandate.amountMinor + 1 };
  const result = verifyMandateSignature(tampered, proof, key.publicKeyPem);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "mandate hash mismatch");
});

test("local signature proof rejects the wrong key", () => {
  const mandate = createMandate({ payerId: "buyer", terms, nowMs });
  const key = createLocalSigningKey();
  const other = createLocalSigningKey();
  const proof = signMandate(mandate, key.privateKeyPem);
  const result = verifyMandateSignature(mandate, proof, other.publicKeyPem);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "signature verification failed");
});
