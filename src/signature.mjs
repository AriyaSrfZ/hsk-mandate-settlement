import { createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { hashObject } from "./hash.mjs";

// Local signature proof for the mandate hash. This is not a wallet signature
// and not HSP evidence; it proves the mandate bytes were signed by a key and
// that later tampering breaks verification.
export function createLocalSigningKey() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
}

export function signMandate(mandate, privateKeyPem) {
  if (!mandate?.mandateHash) throw new Error("mandateHash missing");
  const signature = sign(null, Buffer.from(mandate.mandateHash, "utf8"), privateKeyPem);
  return {
    algorithm: "ed25519-local-proof",
    mandateHash: mandate.mandateHash,
    signature: signature.toString("base64url"),
  };
}

export function verifyMandateSignature(mandate, proof, publicKeyPem) {
  if (!mandate?.mandateHash || !proof?.signature || !publicKeyPem) {
    return { ok: false, reason: "signature proof missing" };
  }
  const { mandateHash, ...rest } = mandate;
  if (mandateHash !== hashObject(rest)) {
    return { ok: false, reason: "mandate hash mismatch" };
  }
  if (proof.mandateHash !== mandate.mandateHash) {
    return { ok: false, reason: "signature mandate hash mismatch" };
  }
  const ok = verify(
    null,
    Buffer.from(mandate.mandateHash, "utf8"),
    createPublicKey(publicKeyPem),
    Buffer.from(proof.signature, "base64url"),
  );
  return ok ? { ok: true } : { ok: false, reason: "signature verification failed" };
}
