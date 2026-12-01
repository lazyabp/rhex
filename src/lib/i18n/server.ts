import "server-only"

import { createHash } from "node:crypto"
import { unstable_cache } from "next/cache"

import { prisma } from "@/db/client"
import { hasDatabaseUrl } from "@/lib/db-status"
import en from "@/i18n/messages/en"
import zhCN from "@/i18n/messages/zh-CN"
import { defaultLocale, supportedLocales, type AppLocale } from "@/i18n/routing"

interface MessageObject {
  [key: string]: string | MessageObject
}
type LocaleSummary = {
  code: AppLocale
  displayName: string
  enabled: boolean
  isDefault: boolean
  sortOrder: number
}

const sourceMessages = zhCN as MessageObject
const messagesByLocale: Record<AppLocale, MessageObject> = {
  "zh-CN": sourceMessages,
  en: en as MessageObject,
}

const readLocaleRows = unstable_cache(
  () => prisma.locale.findMany({
    where: { code: { in: [...supportedLocales] } },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: {
      code: true,
      displayName: true,
      enabled: true,
      isDefault: true,
      sortOrder: true,
    },
  }),
  ["i18n-locales"],
  { tags: ["i18n-locales"], revalidate: 300 },
)

const readTranslationRows = unstable_cache(
  (localeCode: string) => prisma.uiTranslation.findMany({
    where: { localeCode },
    select: {
      namespace: true,
      key: true,
      value: true,
      sourceHash: true,
      status: true,
    },
  }),
  ["i18n-translations"],
  { tags: ["i18n-translations"], revalidate: 300 },
)

const readSiteSettingTranslation = unstable_cache(
  async (localeCode: string) => {
    const siteSetting = await prisma.siteSetting.findFirst({
      select: {
        translations: {
          where: { localeCode },
          take: 1,
          select: {
            siteName: true,
            siteSlogan: true,
            siteDescription: true,
            siteLogoText: true,
            siteSeoKeywords: true,
            pointName: true,
            footerCopyrightText: true,
            friendLinkAnnouncement: true,
          },
        },
      },
    })
    return siteSetting?.translations[0] ?? null
  },
  ["i18n-site-setting-translations"],
  { tags: ["i18n-site-setting-translations"], revalidate: 300 },
)

export function getSourceTextHash(value: string) {
  return createHash("sha256").update(value).digest("hex")
}

function getNestedMessage(messages: MessageObject, key: string): string | null {
  let current: string | MessageObject = messages

  for (const segment of key.split(".")) {
    if (typeof current === "string" || !(segment in current)) {
      return null
    }
    current = current[segment]
  }

  return typeof current === "string" ? current : null
}

function setNestedMessage(messages: MessageObject, key: string, value: string) {
  const segments = key.split(".")
  let current = messages

  for (const segment of segments.slice(0, -1)) {
    const child = current[segment]
    if (!child || typeof child === "string") {
      current[segment] = {}
    }
    current = current[segment] as MessageObject
  }

  current[segments[segments.length - 1]] = value
}

function mergeMessages(source: MessageObject, localized: MessageObject): MessageObject {
  const merged = structuredClone(source)

  for (const [key, localizedValue] of Object.entries(localized)) {
    const sourceValue = merged[key]
    merged[key] = localizedValue && typeof localizedValue !== "string"
      && sourceValue && typeof sourceValue !== "string"
      ? mergeMessages(sourceValue, localizedValue)
      : localizedValue
  }

  return merged
}

function flattenNamespace(namespace: string, messages: MessageObject) {
  const entries: Array<{ key: string; source: string }> = []

  function visit(value: string | MessageObject, prefix: string) {
    for (const [key, nestedValue] of Object.entries(value)) {
      const fullKey = prefix ? `${prefix}.${key}` : key
      if (typeof nestedValue === "string") {
        entries.push({ key: fullKey, source: nestedValue })
      } else {
        visit(nestedValue, fullKey)
      }
    }
  }

  visit(messages, "")
  return entries.map((entry) => ({ namespace, ...entry }))
}

export function getSourceTranslationCatalog() {
  return Object.entries(sourceMessages).flatMap(([namespace, value]) => (
    typeof value === "string" ? [] : flattenNamespace(namespace, value)
  ))
}

export async function getAvailableLocales(): Promise<LocaleSummary[]> {
  if (!hasDatabaseUrl()) {
    return [
      { code: "zh-CN", displayName: "简体中文", enabled: true, isDefault: true, sortOrder: 0 },
      { code: "en", displayName: "English", enabled: true, isDefault: false, sortOrder: 1 },
    ]
  }

  const rows = await readLocaleRows()
  return supportedLocales.map((code) => {
    const row = rows.find((item) => item.code === code)
    return row
      ? { ...row, code }
      : {
          code,
          displayName: code === "en" ? "English" : "简体中文",
          enabled: false,
          isDefault: code === defaultLocale,
          sortOrder: supportedLocales.indexOf(code),
        }
  })
}

export async function isLocaleEnabled(locale: string): Promise<boolean> {
  if (!supportedLocales.some((supportedLocale) => supportedLocale === locale)) {
    return false
  }

  const availableLocales = await getAvailableLocales()
  return availableLocales.some((item) => item.code === locale && item.enabled)
}

export async function getLocaleMessages(locale: AppLocale): Promise<MessageObject> {
  const messages = locale === defaultLocale
    ? structuredClone(sourceMessages)
    : mergeMessages(sourceMessages, messagesByLocale[locale])
  if (locale === defaultLocale || !hasDatabaseUrl()) {
    return messages
  }

  const sourceCatalog = new Map(
    getSourceTranslationCatalog().map((entry) => [`${entry.namespace}:${entry.key}`, entry.source]),
  )
  const translations = await readTranslationRows(locale)

  for (const translation of translations) {
    if (translation.status !== "REVIEWED") {
      continue
    }

    const source = sourceCatalog.get(`${translation.namespace}:${translation.key}`)
    if (!source || getSourceTextHash(source) !== translation.sourceHash) {
      continue
    }

    const namespace = messages[translation.namespace]
    if (namespace && typeof namespace !== "string") {
      setNestedMessage(namespace, translation.key, translation.value)
    }
  }

  return messages
}

export async function getTranslationWorklist(locale: AppLocale) {
  const existingRows = hasDatabaseUrl() ? await readTranslationRows(locale) : []
  const existingByKey = new Map(existingRows.map((row) => [`${row.namespace}:${row.key}`, row]))

  return getSourceTranslationCatalog().map((entry) => {
    const existing = existingByKey.get(`${entry.namespace}:${entry.key}`)
    const currentSourceHash = getSourceTextHash(entry.source)
    const bundledTranslation = getNestedMessage(messagesByLocale[locale], `${entry.namespace}.${entry.key}`)
    const translation = existing?.value ?? bundledTranslation ?? ""
    return {
      ...entry,
      sourceHash: currentSourceHash,
      translation,
      status: !existing
        ? bundledTranslation
          ? "REVIEWED" as const
          : "MISSING" as const
        : existing.sourceHash !== currentSourceHash
          ? "NEEDS_REVIEW" as const
          : existing.status,
    }
  })
}

export async function getLocalizedSiteSettingOverrides(locale: AppLocale) {
  if (locale === defaultLocale || !hasDatabaseUrl()) {
    return {}
  }

  const translation = await readSiteSettingTranslation(locale)
  if (!translation) {
    return {}
  }

  const keywords = translation.siteSeoKeywords
    ?.split(/[\n,]/)
    .map((keyword) => keyword.trim())
    .filter(Boolean)

  return {
    ...(translation.siteName ? { siteName: translation.siteName } : {}),
    ...(translation.siteSlogan ? { siteSlogan: translation.siteSlogan } : {}),
    ...(translation.siteDescription ? { siteDescription: translation.siteDescription } : {}),
    ...(translation.siteLogoText ? { siteLogoText: translation.siteLogoText } : {}),
    ...(keywords?.length ? { siteSeoKeywords: keywords } : {}),
    ...(translation.pointName ? { pointName: translation.pointName } : {}),
    ...(translation.footerCopyrightText ? { footerCopyrightText: translation.footerCopyrightText } : {}),
    ...(translation.friendLinkAnnouncement ? { friendLinkAnnouncement: translation.friendLinkAnnouncement } : {}),
  }
}
