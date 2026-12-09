import { apiError, apiSuccess, createAdminRouteHandler, readJsonBody } from "@/lib/api-route"
import { getOrCreateSiteSettings } from "@/lib/admin-site-settings-service"
import { canAdminTierWithEffectivePermissions } from "@/lib/admin-navigation"
import { buildTelegramSyncOverview } from "@/lib/telegram-post-sync-admin"
import { resolveAdminPermissionState } from "@/lib/admin-permission-overrides"
import { updateSiteSettingsRecord } from "@/db/site-settings-write-queries"
import type { AdminPermissionKey } from "@/lib/admin-permission-policy"
import {
  mergeTelegramBotSensitiveConfig,
  resolveTelegramBotSensitiveConfig,
} from "@/lib/site-settings-sensitive-state"
import {
  mergeTelegramPostSyncSettings,
  normalizeTelegramPostSyncSettings,
  resolveTelegramPostSyncSettings,
} from "@/lib/telegram-post-sync-settings"
import {
  sendTelegramTestMessage,
  verifyTelegramBotToken,
} from "@/lib/telegram-post-sync"

const TELEGRAM_SYNC_PERMISSIONS = [
  "admin.siteSettings.manage",
  "admin.operations.manage",
] satisfies AdminPermissionKey[]

async function ensureTelegramSyncAccess(adminUser: Parameters<typeof resolveAdminPermissionState>[0]) {
  const permissionState = await resolveAdminPermissionState(adminUser)
  const effectivePermissions = new Set(permissionState.effectivePermissions)
  const allowed = TELEGRAM_SYNC_PERMISSIONS.some((permission) =>
    canAdminTierWithEffectivePermissions(permissionState.tier, permission, effectivePermissions),
  )

  if (!allowed) {
    apiError(403, "无权配置 TG Bot 同步")
  }
}

function resolveDraftToken(
  record: Awaited<ReturnType<typeof getOrCreateSiteSettings>>,
  body: Record<string, unknown>,
) {
  if (body.clearBotToken === true) {
    return null
  }
  if (typeof body.botToken === "string" && body.botToken.trim()) {
    return body.botToken.trim()
  }
  return resolveTelegramBotSensitiveConfig(record.sensitiveStateJson).botToken
}

export const GET = createAdminRouteHandler(async ({ adminUser }) => {
  await ensureTelegramSyncAccess(adminUser)
  const record = await getOrCreateSiteSettings()
  return apiSuccess(buildTelegramSyncOverview(record))
}, {
  errorMessage: "读取 TG Bot 同步配置失败",
  logPrefix: "[api/admin/telegram-sync:GET] unexpected error",
  unauthorizedMessage: "无权访问",
})

export const POST = createAdminRouteHandler(async ({ request, adminUser }) => {
  await ensureTelegramSyncAccess(adminUser)
  const body = await readJsonBody(request)
  const action = typeof body.action === "string" ? body.action : "save"
  const record = await getOrCreateSiteSettings()
  const existingSettings = resolveTelegramPostSyncSettings(record.appStateJson)
  const draftSettings = body.telegramSync === undefined
    ? existingSettings
    : normalizeTelegramPostSyncSettings(body.telegramSync)

  if (action === "save") {
    const rawChatId = body.telegramSync && typeof body.telegramSync === "object" && !Array.isArray(body.telegramSync)
      ? (body.telegramSync as Record<string, unknown>).chatId
      : undefined

    if (typeof rawChatId === "string" && rawChatId.trim() && !draftSettings.chatId) {
      apiError(400, "Chat ID 不合法，请使用 @频道名 或 -100 开头的数字 ID")
    }
    if (draftSettings.enabled && !draftSettings.chatId) {
      apiError(400, "启用同步前请填写目标频道或群组 Chat ID")
    }

    const appStateJson = mergeTelegramPostSyncSettings(record.appStateJson, draftSettings)
    const sensitiveStateJson = mergeTelegramBotSensitiveConfig(
      record.sensitiveStateJson,
      body.clearBotToken === true
        ? ""
        : typeof body.botToken === "string" && body.botToken.trim()
          ? body.botToken
          : undefined,
    )

    const updated = await updateSiteSettingsRecord(record.id, {
      appStateJson,
      sensitiveStateJson,
    })

    return apiSuccess(buildTelegramSyncOverview(updated), "TG Bot 同步配置已保存")
  }

  if (action === "test-connection") {
    const botToken = resolveDraftToken(record, body)
    await verifyTelegramBotToken(botToken)
    return apiSuccess(buildTelegramSyncOverview(record), "TG Bot Token 有效")
  }

  if (action === "send-test") {
    const botToken = resolveDraftToken(record, body)
    if (!draftSettings.chatId) {
      apiError(400, "请先填写目标频道或群组 Chat ID")
    }
    await sendTelegramTestMessage({
      botToken,
      chatId: draftSettings.chatId,
      text: typeof body.message === "string" && body.message.trim()
        ? body.message.trim()
        : undefined,
    })
    return apiSuccess(buildTelegramSyncOverview(record), "测试消息已发送")
  }

  apiError(400, "不支持的操作")
}, {
  errorMessage: "TG Bot 同步操作失败",
  logPrefix: "[api/admin/telegram-sync:POST] unexpected error",
  unauthorizedMessage: "无权操作",
})
