import { createAdminRouteHandler, apiError, apiSuccess, readJsonBody } from "@/lib/api-route"
import {
  createVirtualPublisherAccounts,
  createVirtualPublisherAccountsFromUsernames,
  MAX_PROVIDED_USERNAME_COUNT,
  parseProvidedPublisherUsernames,
} from "@/lib/open-api-publisher-pool"
import { createOpenApiKey, hashOpenApiKey } from "@/lib/open-api-security"
import { mergeOpenApiSensitiveConfig } from "@/lib/site-settings-sensitive-state"
import { getOrCreateSiteSettings } from "@/lib/admin-site-settings-service"
import { getOpenApiSettingsOverview } from "@/lib/open-api-admin"
import { updateSiteSettingsRecord } from "@/db/site-settings-write-queries"

export const GET = createAdminRouteHandler(async () => {
  return apiSuccess(await getOpenApiSettingsOverview())
}, {
  errorMessage: "读取开放 API 设置失败",
  logPrefix: "[api/admin/open-api-settings:GET] unexpected error",
  unauthorizedMessage: "无权访问开放 API 设置",
  permission: "admin.siteSettings.manage",
})

export const POST = createAdminRouteHandler(async ({ request }) => {
  const body = await readJsonBody(request)
  const action = typeof body.action === "string" ? body.action : ""

  if (action === "rotate-key" || action === "revoke-key") {
    const settings = await getOrCreateSiteSettings()
    const existingSensitiveState = settings.sensitiveStateJson
    const nextKey = action === "rotate-key" ? createOpenApiKey() : null
    const sensitiveStateJson = mergeOpenApiSensitiveConfig(existingSensitiveState, {
      apiKeyHash: nextKey ? hashOpenApiKey(nextKey) : null,
    })

    await updateSiteSettingsRecord(settings.id, { sensitiveStateJson })

    return apiSuccess({
      ...(nextKey ? { apiKey: nextKey } : {}),
      ...(await getOpenApiSettingsOverview()),
    }, action === "rotate-key" ? "API 密钥已生成，请立即复制保存" : "API 密钥已撤销")
  }

  if (action === "generate-publishers") {
    const count = typeof body.count === "number" ? body.count : Number(body.count)
    if (!Number.isInteger(count) || count < 1 || count > 100) {
      apiError(400, "每次生成数量必须在 1 到 100 之间")
    }

    const createdCount = await createVirtualPublisherAccounts(count)
    return apiSuccess({
      createdCount,
      ...(await getOpenApiSettingsOverview()),
    }, `已生成 ${createdCount} 个会员账号`)
  }

  if (action === "generate-publishers-from-usernames") {
    const usernames = parseProvidedPublisherUsernames(
      typeof body.usernames === "string"
        ? body.usernames
        : Array.isArray(body.usernames) ? body.usernames : [],
    )
    if (usernames.length < 1) {
      apiError(400, "请至少填写一个会员账号")
    }
    if (usernames.length > MAX_PROVIDED_USERNAME_COUNT) {
      apiError(400, `一次最多导入 ${MAX_PROVIDED_USERNAME_COUNT} 个会员账号`)
    }

    const result = await createVirtualPublisherAccountsFromUsernames(usernames)
    return apiSuccess({
      ...result,
      ...(await getOpenApiSettingsOverview()),
    }, `已按账号创建 ${result.createdCount} 个会员，跳过 ${result.skippedCount} 个账号`)
  }

  apiError(400, "不支持的开放 API 设置操作")
}, {
  errorMessage: "更新开放 API 设置失败",
  logPrefix: "[api/admin/open-api-settings:POST] unexpected error",
  unauthorizedMessage: "无权操作开放 API 设置",
  permission: "admin.siteSettings.manage",
})
