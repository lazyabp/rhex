import { createHash } from "node:crypto"

import type { CollectorSourceRecord } from "@/db/collector-queries"

export interface CollectorRawItem {
  externalId: string | null
  canonicalUrl: string | null
  title: string
  content: string
  contentHtml?: string | null
  imageUrls?: string[]
  videoUrls?: string[]
  rawJson?: unknown
}

export interface RuleEvaluation {
  allowed: boolean
  reason: string
  title: string
  content: string
  contentHash: string
}

export function parseKeywordList(value: string | null | undefined): string[] {
  if (!value) return []
  return Array.from(new Set(
    value
      .split(/[,，\n\r]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  ))
}

export function splitRemoveFragments(value: string | null | undefined): string[] {
  if (!value) return []
  return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
}

export function matchesMustKeywords(text: string, keywords: string[]) {
  if (keywords.length === 0) return true
  const normalized = text.toLowerCase()
  return keywords.some((keyword) => normalized.includes(keyword))
}

export function matchesExcludeKeywords(text: string, keywords: string[]) {
  if (keywords.length === 0) return false
  const normalized = text.toLowerCase()
  return keywords.some((keyword) => normalized.includes(keyword))
}

const CONTACT_PATTERNS = [
  /1[3-9]\d{9}/g,
  /[\w.+-]+@[\w-]+\.[\w.-]+/g,
  /(?:微信|wechat|vx|wx|qq|telegram|line)[^0-9a-zA-Z]{0,4}[:：]?\s*[a-zA-Z0-9_-]{5,20}/gi,
  /(?:扫码|二维码|加群|私聊|联系我|联系电话|advertisement|promotion)/gi,
]

export function containsContactInfo(text: string) {
  return CONTACT_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0
    return pattern.test(text)
  })
}

const EMOJI_PATTERN = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{2600}-\u{27BF}\u{FE0F}]/gu
const EMOJI_TEST_PATTERN = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{2600}-\u{27BF}\u{FE0F}]/u

export function isEmojiOnly(text: string) {
  const stripped = text.replace(EMOJI_PATTERN, "").replace(/[\s\p{P}\p{S}]/gu, "")
  return stripped.length === 0 && EMOJI_TEST_PATTERN.test(text)
}

export function removeFragments(text: string, fragments: string[]) {
  let result = text
  for (const fragment of fragments) {
    const escaped = fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    result = result.replace(new RegExp(escaped, "gi"), "")
  }
  return result.replace(/[ \t]{2,}/g, " ").trim()
}

export function normalizeContentForHash(content: string) {
  return content
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\s\p{P}\p{S}]/gu, "")
    .toLowerCase()
}

export function hashContent(content: string) {
  return createHash("sha256").update(normalizeContentForHash(content)).digest("hex")
}

export function evaluateCollectorRules(item: CollectorRawItem, source: CollectorSourceRecord): RuleEvaluation {
  const fragments = splitRemoveFragments(source.removeFragments)
  const title = removeFragments(item.title, fragments)
  let content = removeFragments(item.content, fragments)

  for (const imageUrl of item.imageUrls ?? []) {
    if (fragments.some((fragment) => imageUrl.includes(fragment))) {
      content = content.replace(new RegExp(`!\\[[^\\]]*]\\(${imageUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)`, "g"), "")
    }
  }

  const combined = `${title}\n${content}`
  const mustKeywords = parseKeywordList(source.mustKeywords)
  const excludeKeywords = parseKeywordList(source.excludeKeywords)

  if (!matchesMustKeywords(combined, mustKeywords)) {
    return { allowed: false, reason: "未命中必须包含关键词", title, content, contentHash: hashContent(content) }
  }
  if (matchesExcludeKeywords(combined, excludeKeywords)) {
    return { allowed: false, reason: "命中过滤关键词", title, content, contentHash: hashContent(content) }
  }
  if (source.filterContactInfo && containsContactInfo(content)) {
    return { allowed: false, reason: "包含联系方式或广告格式", title, content, contentHash: hashContent(content) }
  }
  if (source.filterEmojiOnly && isEmojiOnly(content)) {
    return { allowed: false, reason: "正文为纯表情内容", title, content, contentHash: hashContent(content) }
  }
  if (content.length < Math.max(1, source.minContentLength)) {
    return { allowed: false, reason: `正文少于 ${source.minContentLength} 字`, title, content, contentHash: hashContent(content) }
  }

  return { allowed: true, reason: "", title, content, contentHash: hashContent(content) }
}
