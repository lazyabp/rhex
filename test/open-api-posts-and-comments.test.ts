import assert from "node:assert/strict"
import test from "node:test"

import { readPaginationParam } from "../src/app/api/open/v1/posts/route"
import {
  MAX_OPEN_API_COMMENTS_PER_REQUEST,
  normalizeOpenApiCommentInputs,
} from "../src/lib/open-api-comments"
import { pickDistinctRandomPublishers } from "../src/lib/open-api-publisher-pool"

test("open API pagination uses bounded defaults", () => {
  assert.equal(readPaginationParam(null, 1, 1, 1_000_000, "page"), 1)
  assert.equal(readPaginationParam("   ", 20, 1, 50, "pageSize"), 20)
  assert.equal(readPaginationParam("3", 20, 1, 50, "page"), 3)
  assert.equal(readPaginationParam("50", 1, 1, 50, "pageSize"), 50)

  assert.throws(() => readPaginationParam("0", 1, 1, 50, "page"), /page 必须是 1 到 50/)
  assert.throws(() => readPaginationParam("51", 1, 1, 50, "pageSize"), /pageSize 必须是 1 到 50/)
  assert.throws(() => readPaginationParam("1.5", 1, 1, 50, "page"), /page 必须是 1 到 50/)
})

test("open API accepts a single comment or a normalized batch", () => {
  assert.deepEqual(normalizeOpenApiCommentInputs({ content: " 单条评论 " }), [
    { content: " 单条评论 " },
  ])

  const inputs = normalizeOpenApiCommentInputs({
    comments: [
      "批量评论",
      {
        content: "楼中回复",
        parentId: "12",
        replyToCommentId: " comment-1 ",
        replyToUserName: " Alice ",
        privateRecipientUserId: 7,
        useAnonymousIdentity: true,
        commentView: "flat",
      },
    ],
  })

  assert.deepEqual(inputs, [
    { content: "批量评论" },
    {
      content: "楼中回复",
      parentId: 12,
      replyToCommentId: "comment-1",
      replyToUserName: "Alice",
      privateRecipientUserId: 7,
      useAnonymousIdentity: true,
      commentView: "flat",
    },
  ])
})

test("open API rejects invalid comment batches", () => {
  assert.throws(() => normalizeOpenApiCommentInputs({}), /缺少评论内容/)
  assert.throws(() => normalizeOpenApiCommentInputs({ comments: [] }), /comments 必须是非空数组/)
  assert.throws(
    () => normalizeOpenApiCommentInputs({ comments: Array.from({ length: MAX_OPEN_API_COMMENTS_PER_REQUEST + 1 }, () => "x") }),
    /单次最多提交 50 条评论/,
  )
  assert.throws(
    () => normalizeOpenApiCommentInputs({ comments: [{ content: "x", parentId: 0 }] }),
    /parentId 必须是正整数/,
  )
})

test("distinct publisher picker never selects the same member twice", () => {
  const candidates = Array.from({ length: 10 }, (_, index) => ({ id: index + 1 }))
  const original = [...candidates]

  const picked = pickDistinctRandomPublishers(candidates, 4)
  assert.equal(picked.length, 4)
  assert.equal(new Set(picked.map((item) => item.id)).size, 4)
  assert.ok(picked.every((item) => candidates.some((candidate) => candidate.id === item.id)))
  assert.deepEqual(candidates, original)

  assert.equal(pickDistinctRandomPublishers(candidates, 15).length, 10)
  assert.deepEqual(pickDistinctRandomPublishers(candidates, 0), [])
})
