import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

export function createOpenApiKey() {
  return `rhex_${randomBytes(32).toString("base64url")}`
}

export function hashOpenApiKey(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex")
}

export function verifyOpenApiKey(value: string, expectedHash: string | null | undefined) {
  if (!value || !expectedHash || !/^[a-f0-9]{64}$/i.test(expectedHash)) {
    return false
  }

  const actual = Buffer.from(hashOpenApiKey(value), "hex")
  const expected = Buffer.from(expectedHash, "hex")
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
