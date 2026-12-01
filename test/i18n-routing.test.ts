import assert from "node:assert/strict"
import test from "node:test"

import { defaultLocale, isAppLocale, localizedPathname, parseLocalePathname } from "../src/i18n/routing"

test("locale path parsing strips only a supported leading locale", () => {
  assert.deepEqual(parseLocalePathname("/en/settings/profile"), {
    locale: "en",
    pathname: "/settings/profile",
  })
  assert.deepEqual(parseLocalePathname("/zh-CN/settings"), {
    locale: "zh-CN",
    pathname: "/settings",
  })
  assert.deepEqual(parseLocalePathname("/fr/settings"), {
    locale: null,
    pathname: "/fr/settings",
  })
})

test("localized paths preserve internal paths and avoid a default-locale prefix", () => {
  assert.equal(localizedPathname("/settings?tab=profile", "en"), "/en/settings?tab=profile")
  assert.equal(localizedPathname("/en/settings", defaultLocale), "/settings")
  assert.equal(localizedPathname("/en/en", defaultLocale), "/en")
  assert.equal(localizedPathname("/", "en"), "/en")
})

test("locale validation rejects unsupported values", () => {
  assert.equal(isAppLocale("en"), true)
  assert.equal(isAppLocale("zh-CN"), true)
  assert.equal(isAppLocale("fr"), false)
  assert.equal(isAppLocale(null), false)
})

test("locale-prefixed member routes normalize before protected-path checks", () => {
  const memberRoute = parseLocalePathname("/en/settings")
  const apiRoute = parseLocalePathname("/en/api/admin/locales")

  assert.equal(memberRoute.pathname, "/settings")
  assert.equal(apiRoute.pathname, "/api/admin/locales")
})
