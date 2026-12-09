import assert from "node:assert/strict"
import test from "node:test"

import { buildTelegramPostMessage } from "../src/lib/telegram-post-sync-message"
import {
  mergeTelegramBotSensitiveConfig,
  resolveTelegramBotSensitiveConfig,
} from "../src/lib/site-settings-sensitive-state"
import {
  DEFAULT_TELEGRAM_POST_SYNC_SETTINGS,
  isTelegramPostSyncSourceAllowed,
  matchesTelegramPostSyncKeywords,
  mergeTelegramPostSyncSettings,
  normalizeTelegramChatId,
  resolveTelegramPostSyncSettings,
} from "../src/lib/telegram-post-sync-settings"

test("telegram sync settings default to disabled and preserve unrelated app state", () => {
  assert.deepEqual(resolveTelegramPostSyncSettings(null), DEFAULT_TELEGRAM_POST_SYNC_SETTINGS)

  const merged = mergeTelegramPostSyncSettings(JSON.stringify({
    __siteSettings: { theme: "dark" },
    otherAppState: true,
  }), {
    enabled: true,
    chatId: "@channel",
    mustKeywords: "招聘, 房产",
    allowApi: false,
  })
  const parsed = JSON.parse(merged) as {
    otherAppState?: boolean
    __siteSettings?: { theme?: string; telegramPostSync?: unknown }
  }

  assert.equal(parsed.otherAppState, true)
  assert.equal(parsed.__siteSettings?.theme, "dark")
  assert.deepEqual(resolveTelegramPostSyncSettings(merged), {
    enabled: true,
    chatId: "@channel",
    mustKeywords: "招聘, 房产",
    excludeKeywords: "",
    allowMember: true,
    allowApi: false,
    allowCollector: true,
  })
})

test("telegram chat id accepts channels and numeric group ids only", () => {
  assert.equal(normalizeTelegramChatId(" @support_channel "), "@support_channel")
  assert.equal(normalizeTelegramChatId("-1001234567890"), "-1001234567890")
  assert.equal(normalizeTelegramChatId("https://t.me/channel"), "")
  assert.equal(normalizeTelegramChatId("javascript:alert(1)"), "")
})

test("telegram sync source switches are independent", () => {
  const settings = {
    ...DEFAULT_TELEGRAM_POST_SYNC_SETTINGS,
    allowMember: true,
    allowApi: false,
    allowCollector: true,
  }

  assert.equal(isTelegramPostSyncSourceAllowed(settings, "MEMBER"), true)
  assert.equal(isTelegramPostSyncSourceAllowed(settings, "API"), false)
  assert.equal(isTelegramPostSyncSourceAllowed(settings, "COLLECTOR"), true)
})

test("telegram must keywords match any term and exclude keywords win", () => {
  const settings = {
    ...DEFAULT_TELEGRAM_POST_SYNC_SETTINGS,
    mustKeywords: "招聘, 房产",
    excludeKeywords: "广告",
  }

  assert.equal(matchesTelegramPostSyncKeywords(settings, "今日招聘信息"), true)
  assert.equal(matchesTelegramPostSyncKeywords(settings, "同城房产"), true)
  assert.equal(matchesTelegramPostSyncKeywords(settings, "房产广告"), false)
  assert.equal(matchesTelegramPostSyncKeywords(settings, "生活随笔"), false)
})

test("telegram bot token stays in sensitive state and can be kept or cleared", () => {
  const withToken = mergeTelegramBotSensitiveConfig(
    JSON.stringify({ __siteSettings: { theme: "dark" } }),
    "123456789:abcdefghijklmnopqrstuvwxyzABCDEFGHI",
  )
  const parsed = JSON.parse(withToken) as {
    __siteSettings?: { theme?: string }
    __siteSensitiveSettings?: { telegramBotConfig?: { botToken?: unknown } }
  }

  assert.equal(parsed.__siteSettings?.theme, "dark")
  assert.equal(resolveTelegramBotSensitiveConfig(withToken).botToken, "123456789:abcdefghijklmnopqrstuvwxyzABCDEFGHI")

  const kept = mergeTelegramBotSensitiveConfig(withToken, undefined)
  assert.equal(resolveTelegramBotSensitiveConfig(kept).botToken, "123456789:abcdefghijklmnopqrstuvwxyzABCDEFGHI")

  const cleared = mergeTelegramBotSensitiveConfig(withToken, "")
  assert.equal(resolveTelegramBotSensitiveConfig(cleared).botToken, null)
})

test("telegram post message respects cover caption limit and includes author and link", () => {
  const longContent = "正文内容".repeat(1000)
  const withCover = buildTelegramPostMessage({
    title: "测试标题",
    content: longContent,
    authorName: "张三",
    postUrl: "https://example.com/posts/abc",
    coverUrl: "https://example.com/cover.jpg",
  })
  const withoutCover = buildTelegramPostMessage({
    title: "测试标题",
    content: longContent,
    authorName: "张三",
    postUrl: "https://example.com/posts/abc",
  })

  assert.ok(withCover.text.length <= 1024)
  assert.ok(withoutCover.text.length <= 4096)
  assert.match(withCover.text, /标题：测试标题/)
  assert.match(withCover.text, /作者：张三/)
  assert.ok(withCover.text.includes("https://example.com/posts/abc"))
  assert.ok(withoutCover.text.includes("https://example.com/posts/abc"))
})
