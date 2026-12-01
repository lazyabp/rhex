import { prisma } from "@/db/client"
import { apiError, apiSuccess, createUserRouteHandler, readJsonBody } from "@/lib/api-route"
import { isLocaleEnabled } from "@/lib/i18n/server"
import { logRouteWriteSuccess } from "@/lib/route-metadata"
import { isAppLocale } from "@/i18n/routing"

export const POST = createUserRouteHandler(async ({ request, currentUser }) => {
  const body = await readJsonBody(request)
  const localeValue = body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>).locale
    : null

  if (typeof localeValue !== "string" || !isAppLocale(localeValue) || !await isLocaleEnabled(localeValue)) {
    apiError(400, "不支持的语言")
  }

  await prisma.user.update({
    where: { id: currentUser.id },
    data: { preferredLocale: localeValue },
    select: { id: true },
  })

  logRouteWriteSuccess({
    scope: "profile-locale",
    action: "update-preferred-locale",
  }, {
    userId: currentUser.id,
    targetId: String(currentUser.id),
    extra: { locale: localeValue },
  })

  return apiSuccess({ preferredLocale: localeValue }, "语言偏好已更新")
}, {
  errorMessage: "保存语言偏好失败",
  logPrefix: "[api/profile/locale] unexpected error",
  unauthorizedMessage: "请先登录",
  allowStatuses: ["ACTIVE", "MUTED"],
})
