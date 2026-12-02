import { createHash } from "node:crypto";

export function sha256Hex(input) {
  const data = typeof input === "string" ? input : JSON.stringify(input);
  return createHash("sha256").update(data).digest("hex");
}

// Canonical JSON: stable key order so hashes are reproducible across agents.
// Non-finite numbers are rejected. JSON.stringify turns NaN and Infinity into
// null, which would let a payload swap pass the hash.
export function canonical(value) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non-finite number");
    return JSON.stringify(value);
  }
  if (value === undefined) throw new Error("undefined value");
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
}

export function hashObject(value) {
  return sha256Hex(canonical(value));
}
