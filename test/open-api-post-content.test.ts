import assert from "node:assert/strict"
import test from "node:test"

import {
  countMarkdownRemoteImages,
  localizeMarkdownRemoteImages,
} from "../src/lib/open-api-post-content"

test("remote markdown images are replaced locally and failed images are removed without blocking content", async () => {
  const source = "intro ![good](https://images.example/good.png) ![missing](https://images.example/missing.png) end"
  const localized = await localizeMarkdownRemoteImages(source, async (url) => {
    if (url.pathname.endsWith("missing.png")) {
      throw new Error("download failed")
    }
    return "/uploads/posts/good.webp"
  })

  assert.equal(localized.content, "intro ![good](/uploads/posts/good.webp) missing end")
  assert.equal(localized.localizedCount, 1)
  assert.equal(localized.failedCount, 1)
  assert.equal(countMarkdownRemoteImages(source), 2)
})

test("duplicate image URLs are localized once but replaced at each occurrence", async () => {
  let fetchCount = 0
  const result = await localizeMarkdownRemoteImages(
    "![one](https://images.example/same.png) ![two](https://images.example/same.png)",
    async () => {
      fetchCount += 1
      return "/uploads/posts/same.webp"
    },
  )

  assert.equal(fetchCount, 1)
  assert.equal(result.localizedCount, 2)
  assert.equal(result.content, "![one](/uploads/posts/same.webp) ![two](/uploads/posts/same.webp)")
})

test("malformed remote image references are removed while retaining alt text", async () => {
  const result = await localizeMarkdownRemoteImages("before ![broken](https://) after", async () => {
    throw new Error("invalid URL should not be fetched")
  })

  assert.equal(result.content, "before broken after")
  assert.equal(result.failedCount, 1)
})

test("failed images without alt text leave a readable note in the content", async () => {
  const result = await localizeMarkdownRemoteImages("before ![](https://images.example/missing.png) after", async () => {
    throw new Error("download failed")
  })

  assert.equal(result.content, "before 图片下载失败，已忽略 after")
  assert.equal(result.failedCount, 1)
})
