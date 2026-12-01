import { revalidatePath, revalidateTag } from "next/cache"

import { prisma } from "@/db/client"
import { apiError, apiSuccess, createAdminRouteHandler, readJsonBody } from "@/lib/api-route"
import { getServerSiteSettings } from "@/lib/site-settings"
import { logRouteWriteSuccess } from "@/lib/route-metadata"
import { defaultLocale, isAppLocale } from "@/i18n/routing"

const translatedFields = [
  "siteName",
  "siteSlogan",
  "siteDescription",
  "siteLogoText",
  "siteSeoKeywords",
  "pointName",
  "footerCopyrightText",
  "friendLinkAnnouncement",
] as const

type TranslatedField = (typeof translatedFields)[number]

export const GET = createAdminRouteHandler(async ({ request }) => {
  const locale = new URL(request.url).searchParams.get("locale")
  if (!isAppLocale(locale) || locale === defaultLocale) {
    apiError(400, "请选择有效的目标语言")
  }

  const [siteSetting, settings] = await Promise.all([
    prisma.siteSetting.findFirst({ select: { id: true } }),
    getServerSiteSettings(),
  ])
  if (!siteSetting) {
    apiError(404, "站点配置不存在")
  }
  const translation = await prisma.siteSettingTranslation.findUnique({
    where: {
      siteSettingId_localeCode: {
        siteSettingId: siteSetting.id,
        localeCode: locale,
      },
    },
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
  })

  return apiSuccess({
    source: {
      siteName: settings.siteName,
      siteSlogan: settings.siteSlogan,
      siteDescription: settings.siteDescription,
      siteLogoText: settings.siteLogoText,
      siteSeoKeywords: settings.siteSeoKeywords.join(", "),
      pointName: settings.pointName,
      footerCopyrightText: settings.footerCopyrightText,
      friendLinkAnnouncement: settings.friendLinkAnnouncement,
    },
    translation: Object.fromEntries(translatedFields.map((field) => [
      field,
      field === "siteSeoKeywords"
        ? translation?.siteSeoKeywords ?? ""
        : translation?.[field] ?? "",
    ])),
  }, "success")
}, {
  permission: "admin.siteSettings.manage",
  unauthorizedMessage: "无权管理站点翻译",
})

export const PUT = createAdminRouteHandler(async ({ request, adminUser }) => {
  const body = await readJsonBody(request)
  const record = body && typeof body === "object" && !Array.isArray(body)
    ? body as Record<string, unknown>
    : null
  const locale = record?.locale
  const values = record?.translation
  if (!isAppLocale(locale) || locale === defaultLocale || !values || typeof values !== "object" || Array.isArray(values)) {
    apiError(400, "站点翻译数据格式无效")
  }

  const valueRecord = values as Record<string, unknown>
  const normalized: Record<TranslatedField, string | null> = {} as Record<TranslatedField, string | null>
  for (const field of translatedFields) {
    const value = valueRecord[field]
    if (typeof value !== "string" || value.length > 10000) {
      apiError(400, `站点翻译字段无效：${field}`)
    }
    normalized[field] = value.trim() || null
  }

  const siteSetting = await prisma.siteSetting.findFirst({ select: { id: true } })
  if (!siteSetting) {
    apiError(404, "站点配置不存在")
  }

  await prisma.siteSettingTranslation.upsert({
    where: {
      siteSettingId_localeCode: {
        siteSettingId: siteSetting.id,
        localeCode: locale,
      },
    },
    create: {
      siteSettingId: siteSetting.id,
      localeCode: locale,
      ...normalized,
      updatedById: adminUser.id,
    },
    update: {
      ...normalized,
      updatedById: adminUser.id,
    },
  })

  revalidateTag("i18n-site-setting-translations", { expire: 0 })
  revalidatePath("/", "layout")
  logRouteWriteSuccess({
    scope: "admin-site-setting-translations",
    action: "save-site-setting-translation",
  }, {
    userId: adminUser.id,
    targetId: locale,
  })

  return apiSuccess({ saved: true }, "站点翻译已保存")
}, {
  permission: "admin.siteSettings.manage",
  unauthorizedMessage: "无权管理站点翻译",
  errorMessage: "保存站点翻译失败",
  logPrefix: "[api/admin/site-setting-translations] unexpected error",
})
