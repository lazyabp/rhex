import assert from "node:assert/strict"
import test from "node:test"

import {
  buildIndexNowIdempotencyKey,
  buildIndexNowKeyLocation,
  buildIndexNowRequestPayload,
  buildIndexNowUrls,
  chunkIndexNowUrls,
  classifyIndexNowStatus,
  INDEXNOW_MAX_URLS_PER_REQUEST,
  normalizeIndexNowKey,
  normalizeIndexNowOrigin,
  normalizeIndexNowUrl,
  type IndexNowConfig,
} from "../src/lib/indexnow-core"

test("indexnow key accepts only 8-128 hex characters", () => {
  assert.equal(normalizeIndexNowKey(" b54cece9af78752f2a19b73b67d46565 "), "b54cece9af78752f2a19b73b67d46565")
  assert.equal(normalizeIndexNowKey("abc123"), null)
  assert.equal(normalizeIndexNowKey("not-a-hex-key!"), null)
  assert.equal(normalizeIndexNowKey(null), null)
})

test("indexnow origin normalizes host and rejects unsafe values", () => {
  assert.equal(normalizeIndexNowOrigin("https://example.com/"), "https://example.com")
  assert.equal(normalizeIndexNowOrigin("http://EXAMPLE.com:8080/path"), "http://example.com:8080")
  assert.equal(normalizeIndexNowOrigin("javascript:alert(1)"), null)
  assert.equal(normalizeIndexNowOrigin("https://user:pass@example.com"), null)
  assert.equal(normalizeIndexNowOrigin(""), null)
})

test("indexnow key location defaults to root key file", () => {
  const key = "b54cece9af78752f2a19b73b67d46565"
  assert.equal(
    buildIndexNowKeyLocation("https://example.com/", key, null),
    `https://example.com/${key}.txt`,
  )
  assert.equal(
    buildIndexNowKeyLocation("https://example.com", key, "indexnow/key.txt"),
    "https://example.com/indexnow/key.txt",
  )
})

test("indexnow urls are absolute and stay on configured host", () => {
  assert.deepEqual(buildIndexNowUrls("https://example.com", ["/posts/abc", "/posts/def?b=2&a=1"]), [
    "https://example.com/posts/abc",
    "https://example.com/posts/def?a=1&b=2",
  ])
  assert.equal(buildIndexNowUrls("https://example.com", ["https://evil.com/posts/abc"]), null)
  assert.equal(buildIndexNowUrls("https://example.com", []), null)
  assert.equal(buildIndexNowUrls(null, ["/posts/abc"]), null)
})

test("indexnow url normalization strips fragments and sorts query", () => {
  assert.equal(normalizeIndexNowUrl("https://example.com/posts/abc?b=2&a=1#top"), "https://example.com/posts/abc?a=1&b=2")
  assert.equal(normalizeIndexNowUrl("javascript:alert(1)"), null)
  assert.equal(normalizeIndexNowUrl("   "), null)
})

test("indexnow batching respects request limits", () => {
  const urls = Array.from({ length: 2_500 }, (_, index) => `https://example.com/posts/${index}`)
  const chunks = chunkIndexNowUrls(urls, 1_000)

  assert.deepEqual(chunks.map((chunk) => chunk.length), [1_000, 1_000, 500])
  assert.equal(chunkIndexNowUrls(urls, 0).length, urls.length)
  assert.equal(chunkIndexNowUrls(urls, 99_999)[0]?.length, urls.length)
  assert.equal(INDEXNOW_MAX_URLS_PER_REQUEST, 10_000)
  assert.deepEqual(chunkIndexNowUrls([], 10), [])
})

test("indexnow status classes separate permanent and retryable failures", () => {
  assert.equal(classifyIndexNowStatus(200), "success")
  assert.equal(classifyIndexNowStatus(202), "success")
  assert.equal(classifyIndexNowStatus(400), "permanent")
  assert.equal(classifyIndexNowStatus(403), "permanent")
  assert.equal(classifyIndexNowStatus(422), "permanent")
  assert.equal(classifyIndexNowStatus(429), "retryable")
  assert.equal(classifyIndexNowStatus(500), "retryable")
})

test("indexnow request payload includes host key and url list", () => {
  const config: IndexNowConfig = {
    key: "b54cece9af78752f2a19b73b67d46565",
    keyLocation: "https://example.com/b54cece9af78752f2a19b73b67d46565.txt",
    endpoint: "https://api.indexnow.org/indexnow",
    batchSize: 1_000,
  }

  assert.deepEqual(buildIndexNowRequestPayload(config, ["https://example.com/posts/abc"]), {
    host: "example.com",
    key: config.key,
    keyLocation: config.keyLocation,
    urlList: ["https://example.com/posts/abc"],
  })
})

test("indexnow idempotency keys include post version and reason", () => {
  const base = buildIndexNowIdempotencyKey("post-1", "2026-12-10T00:00:00.000Z", "update")
  const otherReason = buildIndexNowIdempotencyKey("post-1", "2026-12-10T00:00:00.000Z", "delete")
  const otherVersion = buildIndexNowIdempotencyKey("post-1", "2026-12-10T00:00:01.000Z", "update")

  assert.equal(base, "indexnow:update:post-1:2026-12-10T00:00:00.000Z")
  assert.notEqual(base, otherReason)
  assert.notEqual(base, otherVersion)
})
