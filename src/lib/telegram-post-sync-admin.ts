import "server-only"

import { getOrCreateSiteSettings } from "@/lib/admin-site-settings-service"
import {
  resolveTelegramBotSensitiveConfig,
} from "@/lib/site-settings-sensitive-state"
import {
  resolveTelegramPostSyncSettings,
  type TelegramPostSyncSettings,
} from "@/lib/telegram-post-sync-settings"

export interface TelegramSyncOverview {
  settings: TelegramPostSyncSettings
  botTokenConfigured: boolean
}

type SiteSettingsRecord = Awaited<ReturnType<typeof getOrCreateSiteSettings>>

export function buildTelegramSyncOverview(record: SiteSettingsRecord): TelegramSyncOverview {
  return {
    settings: resolveTelegramPostSyncSettings(record.appStateJson),
    botTokenConfigured: Boolean(resolveTelegramBotSensitiveConfig(record.sensitiveStateJson).botToken),
  }
}

export async function getTelegramSyncOverview() {
  return buildTelegramSyncOverview(await getOrCreateSiteSettings())
}
