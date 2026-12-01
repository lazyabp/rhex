import { revalidateTag } from "next/cache"

import { prisma } from "@/db/client"
import { apiError, apiSuccess, createAdminRouteHandler, readJsonBody } from "@/lib/api-route"
import { logRouteWriteSuccess } from "@/lib/route-metadata"
import { defaultLocale, isAppLocale, supportedLocales } from "@/i18n/routing"
import { getAvailableLocales } from "@/lib/i18n/server"

export const GET = createAdminRouteHandler(async () => (
  apiSuccess({ locales: await getAvailableLocales() }, "success")
), {
  permission: "admin.siteSettings.manage",
  unauthorizedMessage: "无权管理语言设置",
})

export const PUT = createAdminRouteHandler(async ({ request, adminUser }) => {
  const body = await readJsonBody(request)
  const localeItems = body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>).locales
    : null

  if (!Array.isArray(localeItems) || localeItems.length !== supportedLocales.length) {
    apiError(400, "语言配置格式无效")
  }

  const normalizedItems: Array<{ code: (typeof supportedLocales)[number]; displayName: string; enabled: boolean; sortOrder: number }> = []
  const seenCodes = new Set<string>()

  for (const item of localeItems) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      apiError(400, "语言配置格式无效")
    }

    const record = item as Record<string, unknown>
    const { code, displayName, enabled, sortOrder } = record
    if (
      typeof code !== "string"
      || !isAppLocale(code)
      || typeof displayName !== "string"
      || displayName.trim().length < 1
      || displayName.trim().length > 60
      || typeof enabled !== "boolean"
      || typeof sortOrder !== "number"
      || !Number.isInteger(sortOrder)
      || sortOrder < 0
      || sortOrder > 1000
      || seenCodes.has(code)
    ) {
      apiError(400, "语言配置格式无效")
    }

    seenCodes.add(code)
    normalizedItems.push({
      code,
      displayName: displayName.trim(),
      enabled,
      sortOrder,
    })
  }

  if (!normalizedItems.some((item) => item.code === defaultLocale && item.enabled)) {
    apiError(400, "默认语言必须保持启用")
  }

  await prisma.$transaction(normalizedItems.map((item) => prisma.locale.update({
    where: { code: item.code },
    data: {
      displayName: item.displayName,
      enabled: item.enabled,
      sortOrder: item.sortOrder,
    },
  })))

  revalidateTag("i18n-locales", { expire: 0 })
  logRouteWriteSuccess({
    scope: "admin-locales",
    action: "update-locale-settings",
  }, {
    userId: adminUser.id,
    targetId: "supported-locales",
    extra: { enabledLocales: normalizedItems.filter((item) => item.enabled).map((item) => item.code) },
  })

  return apiSuccess({ locales: await getAvailableLocales() }, "语言设置已更新")
}, {
  permission: "admin.siteSettings.manage",
  unauthorizedMessage: "无权管理语言设置",
  errorMessage: "更新语言设置失败",
  logPrefix: "[api/admin/locales] unexpected error",
})
