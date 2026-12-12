import assert from "node:assert/strict"
import { mock, test } from "node:test"

import type { CompiledSensitiveWordRule } from "@/lib/content-safety"

mock.module("@/db/content-safety-queries", {
  namedExports: {
    findActiveSensitiveWords: async () => [],
  },
})

function makeRule(overrides: Partial<CompiledSensitiveWordRule>): CompiledSensitiveWordRule {
  return {
    id: "rule-1",
    word: "广告",
    matchType: "CONTAINS",
    actionType: "REJECT",
    status: true,
    matcher: new RegExp("广告", "giu"),
    ...overrides,
  }
}

test("全局正则规则连续扫描同一文本不会因 lastIndex 漏判", async () => {
  const { scanSensitiveText } = await import("@/lib/content-safety")
  const rules = [makeRule({})]

  const first = await scanSensitiveText({ scene: "post.content", text: "广告" }, rules)
  const second = await scanSensitiveText({ scene: "post.content", text: "广告" }, rules)

  assert.equal(first.shouldReject, true)
  assert.equal(second.shouldReject, true)
})

test("替换规则统计命中次数并替换全部匹配片段", async () => {
  const { scanSensitiveText } = await import("@/lib/content-safety")
  const rules = [makeRule({ actionType: "REPLACE" })]

  const result = await scanSensitiveText({ scene: "comment.content", text: "广告和广告" }, rules)

  assert.equal(result.wasReplaced, true)
  assert.equal(result.sanitizedText, "**和**")
  assert.equal(result.shouldReject, false)
  assert.equal(result.hits[0]?.matchCount, 2)
  assert.deepEqual(result.hits[0]?.matchedTexts, ["广告", "广告"])
})

test("正则规则忽略大小写并收集命中的原文", async () => {
  const { scanSensitiveText } = await import("@/lib/content-safety")
  const rules = [makeRule({
    id: "rule-regex",
    word: "[a-z]{3}",
    matchType: "REGEX",
    actionType: "REPLACE",
    matcher: new RegExp("[a-z]{3}", "giu"),
  })]

  const result = await scanSensitiveText({ scene: "post.title", text: "ABC def" }, rules)

  assert.deepEqual(result.hits[0]?.matchedTexts, ["ABC", "def"])
  assert.equal(result.sanitizedText, "** **")
})

test("校验非法正则与空敏感词", async () => {
  const { validateSensitivePattern } = await import("@/lib/content-safety")

  assert.equal(validateSensitivePattern("[a-z]+", "REGEX"), null)
  assert.equal(validateSensitivePattern("广告", "CONTAINS"), null)
  assert.match(validateSensitivePattern("[", "REGEX") ?? "", /正则表达式无效/)
  assert.equal(validateSensitivePattern("   ", "CONTAINS"), "敏感词不能为空")
})
