import assert from "node:assert/strict"
import test from "node:test"

import type { CollectorSourceRecord } from "../src/db/collector-queries"
import { parseCollectorAiOutput } from "../src/lib/collector/ai"
import {
  evaluateCollectorRules,
  hashContent,
  matchesMustKeywords,
  parseKeywordList,
} from "../src/lib/collector/rules"
import { parseTelegramHtml, normalizeTelegramUrl } from "../src/lib/collector/telegram"
import { parseFeedXml, parseHtmlDetail } from "../src/lib/collector/website"

function source(overrides: Partial<CollectorSourceRecord> = {}): CollectorSourceRecord {
  return {
    id: "source-1",
    type: "TELEGRAM",
    name: "测试来源",
    url: "https://t.me/test",
    enabled: true,
    intervalMinutes: 60,
    nextRunAt: null,
    lastRunAt: null,
    lastError: null,
    status: "ACTIVE",
    targetBoardId: null,
    publishMode: null,
    mustKeywords: null,
    excludeKeywords: null,
    removeFragments: null,
    minContentLength: 20,
    maxItemsPerRun: 30,
    filterContactInfo: true,
    filterEmojiOnly: true,
    aiMarkdownEnabled: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  }
}

test("keyword rules use any-match semantics and ignore empty lists", () => {
  assert.deepEqual(parseKeywordList("泰国，签证\n美食,,泰国"), ["泰国", "签证", "美食"])
  assert.equal(matchesMustKeywords("泰国旅游攻略", ["泰国", "美食"]), true)
  assert.equal(matchesMustKeywords("旅游攻略", ["泰国", "美食"]), false)
  assert.equal(matchesMustKeywords("旅游攻略", []), true)
})

test("same content with a different title produces the same dedupe hash", () => {
  const base = {
    externalId: "tg:1",
    canonicalUrl: "https://t.me/test/1",
    content: "第一段内容 https://example.com?utm=1 第二段",
  }
  const first = evaluateCollectorRules({ ...base, title: "标题 A" }, source())
  const second = evaluateCollectorRules({ ...base, title: "完全不同的标题 B" }, source())

  assert.equal(first.contentHash, second.contentHash)
  assert.match(hashContent("第一段内容 第二段"), /^[a-f0-9]{64}$/)
})

test("collector rules filter contacts, short content and excluded keywords", () => {
  const item = {
    externalId: "tg:1",
    canonicalUrl: "https://t.me/test/1",
    title: "标题",
    content: "这是一段足够长的生活分享内容，介绍了城市里一家安静的咖啡馆和周末散步的路线。",
  }

  assert.equal(evaluateCollectorRules(item, source()).allowed, true)
  assert.match(evaluateCollectorRules(item, source({ excludeKeywords: "咖啡馆" })).reason, /过滤关键词/)
  assert.match(evaluateCollectorRules(item, source({ minContentLength: 500 })).reason, /少于/)
  assert.match(evaluateCollectorRules({ ...item, content: "联系微信 abc_123456 购买" }, source()).reason, /联系方式/)
  assert.match(evaluateCollectorRules({ ...item, content: "短内容" }, source()).reason, /少于/)
})

test("AI output parser normalizes risk, action and board selection", () => {
  const result = parseCollectorAiOutput(
    '```json\n{"markdown":"## 标题","riskLevel":"high","action":"block","reason":"风险","boardSlug":"general","publishMode":"PENDING"}\n```',
    ["general", "news"],
  )

  assert.ok(result)
  assert.equal(result.markdown, "## 标题")
  assert.equal(result.riskLevel, "HIGH")
  assert.equal(result.action, "BLOCK")
  assert.equal(result.boardSlug, "general")
  assert.equal(result.publishMode, "PENDING")

  assert.equal(parseCollectorAiOutput("not json", ["general"]), null)
})

test("Telegram public page parser extracts message id, text and images", () => {
  assert.equal(normalizeTelegramUrl("https://t.me/test/"), "https://t.me/s/test")
  assert.equal(normalizeTelegramUrl("https://example.com/test"), null)

  const html = [
    '<div class="tgme_widget_message_wrap" data-post="test/123">',
    '<div class="tgme_widget_message_text">今天的城市漫步<br>发现一家不错的书店</div>',
    '<div class="tgme_widget_message_photo_wrap" style="background-image:url(\'https://img.example/1.jpg\')"></div>',
    "</div>",
  ].join("")

  const items = parseTelegramHtml(html, 10)
  assert.equal(items.length, 1)
  assert.equal(items[0]?.externalId, "tg:123")
  assert.equal(items[0]?.canonicalUrl, "https://t.me/test/123")
  assert.match(items[0]?.content ?? "", /城市漫步/)
  assert.deepEqual(items[0]?.imageUrls, ["https://img.example/1.jpg"])
})

test("website parsers handle RSS and article HTML", () => {
  const feed = '<?xml version="1.0"?><rss><channel><item><title>标题</title><link>https://example.com/a</link><description><![CDATA[<p>这是一段正文内容，足够长用于测试。</p>]]></description><guid>guid-1</guid></item></channel></rss>'
  const feedItems = parseFeedXml(feed, "https://example.com/", 10)
  assert.equal(feedItems.length, 1)
  assert.equal(feedItems[0]?.externalId, "guid-1")
  assert.match(feedItems[0]?.content ?? "", /正文内容/)

  const detail = parseHtmlDetail('<html><head><title>站点</title></head><body><article><h1>文章标题</h1><p>正文段落内容。</p><img src="/cover.jpg"></article></body></html>', "https://example.com/post/1")
  assert.equal(detail?.title, "文章标题")
  assert.equal(detail?.canonicalUrl, "https://example.com/post/1")
  assert.deepEqual(detail?.imageUrls, ["https://example.com/cover.jpg"])
})
