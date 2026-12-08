import assert from "node:assert/strict"
import test from "node:test"

import { normalizeCollectorProxyUrls } from "../src/lib/collector-proxy-config"

test("collector proxy URLs deduplicate and reject unsupported protocols", () => {
  assert.deepEqual(
    normalizeCollectorProxyUrls([
      " http://proxy-a:8080 ",
      "ftp://proxy-b:21",
      "http://proxy-a:8080",
      "socks5://127.0.0.1:10808",
      "https://user:pass@proxy-c:443",
      "not a url",
    ]),
    ["http://proxy-a:8080", "socks5://127.0.0.1:10808", "https://user:pass@proxy-c:443"],
  )
})

test("collector proxy URLs accept newline-separated admin input", () => {
  assert.deepEqual(
    normalizeCollectorProxyUrls("http://proxy-a:8080\n\nhttps://proxy-b:443"),
    ["http://proxy-a:8080", "https://proxy-b:443"],
  )
  assert.deepEqual(normalizeCollectorProxyUrls(""), [])
})
