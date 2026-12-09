import { parseKeywordList } from "@/lib/shared/keyword-list"
import {
  isRecord,
  readSiteSettingsState,
  writeSiteSettingsState,
} from "@/lib/site-settings-app-state.types"

export type TelegramPostSyncSource = "MEMBER" | "API" | "COLLECTOR"

export interface TelegramPostSyncSettings {
  enabled: boolean
  chatId: string
  mustKeywords: string
  excludeKeywords: string
  allowMember: boolean
  allowApi: boolean
  allowCollector: boolean
}

export const DEFAULT_TELEGRAM_POST_SYNC_SETTINGS: TelegramPostSyncSettings = {
  enabled: false,
  chatId: "",
  mustKeywords: "",
  excludeKeywords: "",
  allowMember: true,
  allowApi: true,
  allowCollector: true,
}

const CHAT_ID_PATTERN = /^-?\d{5,20}$/
const PUBLIC_CHANNEL_PATTERN = /^@?[A-Za-z0-9_]{4,32}$/

function normalizeString(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

function normalizeBoolean(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback
}

export function normalizeTelegramChatId(value: unknown): string {
  const trimmed = normalizeString(value)
  if (!trimmed) {
    return ""
  }

  if (CHAT_ID_PATTERN.test(trimmed)) {
    return trimmed
  }

  const username = trimmed.replace(/^@/, "")
  return PUBLIC_CHANNEL_PATTERN.test(username) ? `@${username}` : ""
}

export function normalizeTelegramPostSyncSettings(value: unknown): TelegramPostSyncSettings {
  const raw = isRecord(value) ? value : {}

  return {
    enabled: normalizeBoolean(raw.enabled, DEFAULT_TELEGRAM_POST_SYNC_SETTINGS.enabled),
    chatId: normalizeTelegramChatId(raw.chatId),
    mustKeywords: normalizeString(raw.mustKeywords).slice(0, 2000),
    excludeKeywords: normalizeString(raw.excludeKeywords).slice(0, 2000),
    allowMember: normalizeBoolean(raw.allowMember, DEFAULT_TELEGRAM_POST_SYNC_SETTINGS.allowMember),
    allowApi: normalizeBoolean(raw.allowApi, DEFAULT_TELEGRAM_POST_SYNC_SETTINGS.allowApi),
    allowCollector: normalizeBoolean(raw.allowCollector, DEFAULT_TELEGRAM_POST_SYNC_SETTINGS.allowCollector),
  }
}

export function resolveTelegramPostSyncSettings(
  appStateJson?: string | null,
): TelegramPostSyncSettings {
  const state = readSiteSettingsState(appStateJson)
  return normalizeTelegramPostSyncSettings(state.telegramPostSync)
}

export function mergeTelegramPostSyncSettings(
  appStateJson: string | null | undefined,
  input: unknown,
): string {
  const state = readSiteSettingsState(appStateJson)

  return writeSiteSettingsState(appStateJson, {
    ...state,
    telegramPostSync: normalizeTelegramPostSyncSettings(input),
  })
}

export function isTelegramPostSyncSourceAllowed(
  settings: TelegramPostSyncSettings,
  source: TelegramPostSyncSource,
) {
  if (source === "API") return settings.allowApi
  if (source === "COLLECTOR") return settings.allowCollector
  return settings.allowMember
}

export function matchesTelegramPostSyncKeywords(
  settings: TelegramPostSyncSettings,
  text: string,
) {
  const normalized = text.toLowerCase()
  const mustKeywords = parseKeywordList(settings.mustKeywords)
  const excludeKeywords = parseKeywordList(settings.excludeKeywords)

  // “必须包含”按任一命中处理；排除词同样按任一命中处理。
  const hasMustMatch = mustKeywords.length === 0 || mustKeywords.some((keyword) => normalized.includes(keyword))
  const hasExcludeMatch = excludeKeywords.some((keyword) => normalized.includes(keyword))

  return hasMustMatch && !hasExcludeMatch
}
