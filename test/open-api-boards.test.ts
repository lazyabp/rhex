import assert from "node:assert/strict"
import test from "node:test"

import { buildOpenApiBoardItems } from "../src/lib/open-api-boards"

type BoardSource = Parameters<typeof buildOpenApiBoardItems>[0][number]

function board(overrides: Partial<BoardSource> = {}): BoardSource {
  return {
    id: "board-1",
    slug: "general",
    name: "综合讨论",
    description: "随便聊聊",
    iconPath: null,
    allowPost: true,
    zone: { id: "zone-1", slug: "main", name: "主分区" },
    _count: { posts: 5 },
    ...overrides,
  }
}

test("open API boards expose slugs, zones, and post requirements", () => {
  const [item] = buildOpenApiBoardItems([board()])

  assert.ok(item)
  assert.equal(item.slug, "general")
  assert.equal(item.name, "综合讨论")
  assert.deepEqual(item.zone, { id: "zone-1", slug: "main", name: "主分区" })
  assert.equal(item.postCount, 5)
  assert.equal(item.canPost, true)
  assert.ok(item.allowedPostTypes.includes("NORMAL"))
})

test("open API boards report why a pool author cannot post", () => {
  const [closed, gated, staffOnly] = buildOpenApiBoardItems([
    board({ slug: "closed", allowPost: false }),
    board({ slug: "gated", minPostLevel: 5 }),
    board({ slug: "staff", allowUserPost: false }),
  ])

  assert.equal(closed?.canPost, false)
  assert.match(closed?.canPostReason ?? "", /关闭发帖/)
  assert.equal(gated?.canPost, false)
  assert.match(gated?.canPostReason ?? "", /Lv\.5/)
  assert.equal(staffOnly?.canPost, false)
  assert.match(staffOnly?.canPostReason ?? "", /管理员和版主/)
})
