import assert from "node:assert/strict"
import test from "node:test"

import {
  DEFAULT_TELEGRAM_CONTACT,
  mergeTelegramContact,
  normalizeTelegramContactUrl,
  resolveTelegramContact,
} from "../src/lib/site-header-app-links"

test("telegram contact defaults stay hidden and safe", () => {
  assert.deepEqual(resolveTelegramContact(null), DEFAULT_TELEGRAM_CONTACT)
  assert.deepEqual(resolveTelegramContact("not json"), DEFAULT_TELEGRAM_CONTACT)
  assert.deepEqual(resolveTelegramContact(JSON.stringify({ unrelated: true })), DEFAULT_TELEGRAM_CONTACT)
})

test("telegram contact accepts links, usernames, and native TG schemes", () => {
  assert.equal(normalizeTelegramContactUrl("https://t.me/channel"), "https://t.me/channel")
  assert.equal(normalizeTelegramContactUrl("https://telegram.me/user"), "https://telegram.me/user")
  assert.equal(normalizeTelegramContactUrl("tg://resolve?domain=channel"), "tg://resolve?domain=channel")
  assert.equal(normalizeTelegramContactUrl("@channel"), "https://t.me/channel")
  assert.equal(normalizeTelegramContactUrl("channel"), "https://t.me/channel")
})

test("telegram contact rejects unsafe or unrelated URLs", () => {
  assert.equal(normalizeTelegramContactUrl("javascript:alert(1)"), "")
  assert.equal(normalizeTelegramContactUrl("data:text/html,hi"), "")
  assert.equal(normalizeTelegramContactUrl("https://example.com"), "")
  assert.equal(normalizeTelegramContactUrl("   "), "")
})

test("telegram contact merge round-trips without dropping other app state", () => {
  const appStateJson = JSON.stringify({
    __siteSettings: {
      topHeaderAppLinks: [{ id: "a", name: "首页", href: "/" }],
      telegramContact: { enabled: false, label: "旧", url: "javascript:alert(1)" },
    },
    otherAppState: true,
  })

  const merged = mergeTelegramContact(appStateJson, {
    enabled: true,
    label: " 官方TG ",
    url: " @support_channel ",
  })
  const parsed = JSON.parse(merged) as {
    otherAppState?: boolean
    __siteSettings?: { topHeaderAppLinks?: unknown }
  }
  const contact = resolveTelegramContact(merged)

  assert.equal(parsed.otherAppState, true)
  assert.deepEqual(parsed.__siteSettings?.topHeaderAppLinks, [{ id: "a", name: "首页", href: "/" }])
  assert.deepEqual(contact, {
    enabled: true,
    label: "官方TG",
    url: "https://t.me/support_channel",
  })

  const invalid = resolveTelegramContact(mergeTelegramContact(null, {
    enabled: true,
    label: "TG",
    url: "https://example.com",
  }))
  assert.equal(invalid.enabled, false)
  assert.equal(invalid.url, "")
})
