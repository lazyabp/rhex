import assert from "node:assert/strict"
import test from "node:test"

import {
  mergeOpenApiSensitiveConfig,
  resolveOpenApiSensitiveConfig,
} from "../src/lib/site-settings-sensitive-state"
import {
  createOpenApiKey,
  hashOpenApiKey,
  verifyOpenApiKey,
} from "../src/lib/open-api-security"

test("open API keys are random, hashed, and compared without storing the raw value", () => {
  const key = createOpenApiKey()
  const hash = hashOpenApiKey(key)

  assert.match(key, /^rhex_[A-Za-z0-9_-]{43}$/)
  assert.match(hash, /^[a-f0-9]{64}$/)
  assert.equal(verifyOpenApiKey(key, hash), true)
  assert.equal(verifyOpenApiKey(`${key}wrong`, hash), false)
  assert.equal(verifyOpenApiKey(key, null), false)
})

test("open API key hash updates preserve other sensitive settings", () => {
  const existing = JSON.stringify({
    __siteSensitiveSettings: {
      uploadStorageConfig: { accessKeyId: "existing-upload-id" },
    },
  })
  const saved = mergeOpenApiSensitiveConfig(existing, { apiKeyHash: "a".repeat(64) })

  assert.deepEqual(resolveOpenApiSensitiveConfig(saved), { apiKeyHash: "a".repeat(64) })
  assert.equal(JSON.parse(saved).__siteSensitiveSettings.uploadStorageConfig.accessKeyId, "existing-upload-id")
})
