import assert from "node:assert/strict"
import test from "node:test"

import {
  parsePostDetailRoute,
  resolvePostCanonicalRedirect,
} from "../src/lib/post-links"

const post = { id: "cm1234567890", slug: "welcome-to-rhex-1785330644517" }

test("post detail route parser only accepts a single encoded segment", () => {
  assert.equal(parsePostDetailRoute("/posts/hello"), "hello")
  assert.equal(parsePostDetailRoute("/posts/%E4%B8%AD%E6%96%87"), "中文")
  assert.equal(parsePostDetailRoute("/posts/hello/extra"), null)
  assert.equal(parsePostDetailRoute("/posts/"), null)
  assert.equal(parsePostDetailRoute("/boards/hello"), null)
  assert.equal(parsePostDetailRoute("/posts/%E0%A4%A"), null)
})

test("slug mode redirects id and short id urls to the full slug", () => {
  assert.equal(
    resolvePostCanonicalRedirect(post.id, "", post, "SLUG"),
    `/posts/${post.slug}`,
  )
  assert.equal(
    resolvePostCanonicalRedirect("1785330644517", "", post, "SLUG"),
    `/posts/${post.slug}`,
  )
})

test("id mode redirects slug urls to the id path", () => {
  assert.equal(
    resolvePostCanonicalRedirect(post.slug, "", post, "ID"),
    `/posts/${post.id}`,
  )
})

test("canonical urls do not redirect", () => {
  assert.equal(resolvePostCanonicalRedirect(post.slug, "", post, "SLUG"), null)
  assert.equal(resolvePostCanonicalRedirect(post.id, "", post, "ID"), null)
})

test("redirect target preserves the original query string", () => {
  assert.equal(
    resolvePostCanonicalRedirect(post.id, "?sort=newest&page=2&view=flat", post, "SLUG"),
    `/posts/${post.slug}?sort=newest&page=2&view=flat`,
  )
})
