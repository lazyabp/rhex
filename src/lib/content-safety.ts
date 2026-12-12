import { cache } from "react"

import { findActiveSensitiveWords } from "@/db/content-safety-queries"

export type SensitiveMatchType = "EXACT" | "CONTAINS" | "REGEX"
export type SensitiveActionType = "REJECT" | "REPLACE"
export type SensitiveScene =
  | "post.title"
  | "post.content"
  | "post.tags"
  | "comment.content"
  | "profile.nickname"
  | "profile.bio"
  | "profile.introduction"
  | "favoriteCollection.title"
  | "favoriteCollection.description"
  | "boardApplication.name"
  | "boardApplication.description"
  | "boardApplication.reason"
  | "verification.content"
  | "verification.customDescription"
  | "report.reasonDetail"
  | "message.body"
  | "friendLink.name"
  | "selfServeAd.title"
  | "yinyang.question"
  | "yinyang.answer"

export interface SensitiveWordRule {
  id: string
  word: string
  matchType: SensitiveMatchType
  actionType: SensitiveActionType
  status: boolean
}

export interface CompiledSensitiveWordRule extends SensitiveWordRule {
  matcher: RegExp | null
}

export interface SensitiveScanInput {
  scene: SensitiveScene
  text: string
}

export interface SensitiveHit {
  ruleId: string
  word: string
  matchType: SensitiveMatchType
  actionType: SensitiveActionType
  matchedTexts: string[]
  matchCount: number
}

export interface SensitiveScanResult {
  scene: SensitiveScene
  originalText: string
  sanitizedText: string
  hits: SensitiveHit[]
  shouldReject: boolean
  wasReplaced: boolean
}

export class ContentSafetyError extends Error {
  readonly statusCode: number
  readonly code: string

  constructor(message: string, statusCode = 400, code = "CONTENT_SAFETY_REJECTED") {
    super(message)
    this.name = "ContentSafetyError"
    this.statusCode = statusCode
    this.code = code
  }
}

const DEFAULT_REPLACEMENT = "**"
const SENSITIVE_WORD_RULES_CACHE_TTL_MS = 60_000

let cachedSensitiveWordRules: CompiledSensitiveWordRule[] | null = null
let sensitiveWordRulesCacheExpiry = 0
let sensitiveWordRulesCachePromise: Promise<CompiledSensitiveWordRule[]> | null = null

export function normalizeSensitiveMatchType(value: string): SensitiveMatchType {
  if (value === "EXACT" || value === "REGEX") {
    return value
  }
  return "CONTAINS"
}

export function normalizeSensitiveActionType(value: string): SensitiveActionType {
  return value === "REPLACE" ? "REPLACE" : "REJECT"
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function buildMatcher(rule: SensitiveWordRule) {
  if (rule.matchType === "REGEX") {
    try {
      return new RegExp(rule.word, "giu")
    } catch {
      return null
    }
  }

  if (rule.matchType === "EXACT") {
    return new RegExp(`^${escapeRegExp(rule.word)}$`, "iu")
  }

  return new RegExp(escapeRegExp(rule.word), "giu")
}

export function validateSensitivePattern(word: string, matchType: SensitiveMatchType): string | null {
  if (!word.trim()) {
    return "敏感词不能为空"
  }

  if (matchType !== "REGEX") {
    return null
  }

  try {
    new RegExp(word, "giu")
    return null
  } catch (error) {
    const detail = error instanceof Error
      ? error.message.replace(/^Invalid regular expression:.*?: /, "")
      : String(error)
    return `正则表达式无效：${detail}`
  }
}

const MAX_MATCHED_TEXTS = 5

function collectMatchedTexts(matcher: RegExp, text: string) {
  const flags = matcher.flags.includes("g") ? matcher.flags : `${matcher.flags}g`
  const globalMatcher = new RegExp(matcher.source, flags)
  const matchedTexts: string[] = []
  let matchCount = 0

  for (const match of text.matchAll(globalMatcher)) {
    matchCount += 1
    if (matchedTexts.length < MAX_MATCHED_TEXTS) {
      matchedTexts.push(match[0])
    }
  }

  return { matchedTexts, matchCount }
}

function compileSensitiveWordRules(rules: Awaited<ReturnType<typeof findActiveSensitiveWords>>): CompiledSensitiveWordRule[] {
  return rules.map((rule) => {
    const normalizedRule: SensitiveWordRule = {
      id: rule.id,
      word: rule.word,
      matchType: normalizeSensitiveMatchType(rule.matchType),
      actionType: normalizeSensitiveActionType(rule.actionType),
      status: rule.status,
    }

    return {
      ...normalizedRule,
      matcher: buildMatcher(normalizedRule),
    }
  })
}

function setSensitiveWordRulesCache(rules: CompiledSensitiveWordRule[]) {
  cachedSensitiveWordRules = rules
  sensitiveWordRulesCacheExpiry = Date.now() + SENSITIVE_WORD_RULES_CACHE_TTL_MS
}

async function readSensitiveWordRulesFromDB(): Promise<CompiledSensitiveWordRule[]> {
  const rules = await findActiveSensitiveWords()
  return compileSensitiveWordRules(rules)
}

export function invalidateSensitiveWordRulesCache() {
  cachedSensitiveWordRules = null
  sensitiveWordRulesCacheExpiry = 0
  sensitiveWordRulesCachePromise = null
}

async function getMemoryCachedSensitiveWordRules(): Promise<CompiledSensitiveWordRule[]> {
  if (cachedSensitiveWordRules && Date.now() < sensitiveWordRulesCacheExpiry) {
    return cachedSensitiveWordRules
  }

  if (!sensitiveWordRulesCachePromise) {
    sensitiveWordRulesCachePromise = readSensitiveWordRulesFromDB()
      .then((rules) => {
        setSensitiveWordRulesCache(rules)
        return rules
      })
      .finally(() => {
        sensitiveWordRulesCachePromise = null
      })
  }

  return sensitiveWordRulesCachePromise
}

const getCachedSensitiveWordRules = cache(async (): Promise<CompiledSensitiveWordRule[]> => {
  return getMemoryCachedSensitiveWordRules()
})

export async function getSensitiveWordRules(): Promise<CompiledSensitiveWordRule[]> {
  return getCachedSensitiveWordRules()
}

export async function scanSensitiveText(
  input: SensitiveScanInput,
  rules?: CompiledSensitiveWordRule[],
): Promise<SensitiveScanResult> {
  const text = input.text.trim()
  const activeRules = rules ?? await getSensitiveWordRules()
  let sanitizedText = text
  const hits: SensitiveHit[] = []

  for (const rule of activeRules) {
    if (!rule.matcher || !text) {
      continue
    }

    // 带 g 标志的正则会保留 lastIndex，复用缓存规则前必须重置，否则会隔次漏判。
    rule.matcher.lastIndex = 0
    const { matchedTexts, matchCount } = collectMatchedTexts(rule.matcher, text)
    if (matchCount === 0) {
      continue
    }

    hits.push({
      ruleId: rule.id,
      word: rule.word,
      matchType: rule.matchType,
      actionType: rule.actionType,
      matchedTexts,
      matchCount,
    })

    if (rule.actionType === "REPLACE") {
      rule.matcher.lastIndex = 0
      sanitizedText = sanitizedText.replace(rule.matcher, DEFAULT_REPLACEMENT)
    }
  }

  return {
    scene: input.scene,
    originalText: text,
    sanitizedText,
    hits,
    shouldReject: hits.some((item) => item.actionType === "REJECT"),
    wasReplaced: sanitizedText !== text,
  }
}

export async function enforceSensitiveText(
  input: SensitiveScanInput,
  rules?: CompiledSensitiveWordRule[],
) {
  const result = await scanSensitiveText(input, rules)
  if (result.shouldReject) {
    const first = result.hits.find((item) => item.actionType === "REJECT")
    throw new ContentSafetyError(first ? `内容包含敏感词：${first.word}` : "内容包含敏感词")
  }
  return result
}
