import { revalidateTag } from "next/cache"

import { prisma } from "@/db/client"
import { apiError, apiSuccess, createAdminRouteHandler, readJsonBody } from "@/lib/api-route"
import { getSourceTextHash, getSourceTranslationCatalog, getTranslationWorklist } from "@/lib/i18n/server"
import { logRouteWriteSuccess } from "@/lib/route-metadata"
import { defaultLocale, isAppLocale } from "@/i18n/routing"

export const GET = createAdminRouteHandler(async ({ request }) => {
  const locale = new URL(request.url).searchParams.get("locale")
  if (!isAppLocale(locale) || locale === defaultLocale) {
    apiError(400, "请选择有效的目标语言")
  }

  return apiSuccess({ entries: await getTranslationWorklist(locale) }, "success")
}, {
  permission: "admin.siteSettings.manage",
  unauthorizedMessage: "无权管理翻译",
})

export const PUT = createAdminRouteHandler(async ({ request, adminUser }) => {
  const body = await readJsonBody(request)
  const record = body && typeof body === "object" && !Array.isArray(body)
    ? body as Record<string, unknown>
    : null
  const locale = record?.locale
  const entries = record?.entries

  if (!isAppLocale(locale) || locale === defaultLocale || !Array.isArray(entries) || entries.length > 500) {
    apiError(400, "翻译数据格式无效")
  }

  const sourceByKey = new Map(
    getSourceTranslationCatalog().map((entry) => [`${entry.namespace}:${entry.key}`, entry.source]),
  )
  const seenKeys = new Set<string>()
  const updates: Array<{
    namespace: string
    key: string
    value: string
    status: "DRAFT" | "REVIEWED"
    sourceHash: string
  }> = []

  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      apiError(400, "翻译条目格式无效")
    }

    const item = entry as Record<string, unknown>
    const { namespace, key, value, status, sourceHash } = item
    if (
      typeof namespace !== "string"
      || typeof key !== "string"
      || typeof value !== "string"
      || value.length > 10000
      || typeof sourceHash !== "string"
      || (status !== "DRAFT" && status !== "REVIEWED")
    ) {
      apiError(400, "翻译条目格式无效")
    }

    const compoundKey = `${namespace}:${key}`
    const source = sourceByKey.get(compoundKey)
    if (!source) {
      apiError(400, `未知翻译 key：${compoundKey}`)
    }
    const currentSourceHash = getSourceTextHash(source)
    if (sourceHash !== currentSourceHash) {
      apiError(409, `源文案已更新，请重新加载后再保存：${compoundKey}`)
    }
    if (seenKeys.has(compoundKey)) {
      apiError(400, `翻译 key 重复：${compoundKey}`)
    }
    seenKeys.add(compoundKey)
    updates.push({
      namespace,
      key,
      value: value.trim(),
      status,
      sourceHash: currentSourceHash,
    })
  }

  await prisma.$transaction(updates.map((item) => (
    item.value
      ? prisma.uiTranslation.upsert({
          where: {
            localeCode_namespace_key: {
              localeCode: locale,
              namespace: item.namespace,
              key: item.key,
            },
          },
          create: {
            localeCode: locale,
            namespace: item.namespace,
            key: item.key,
            value: item.value,
            sourceHash: item.sourceHash,
            status: item.status,
            updatedById: adminUser.id,
          },
          update: {
            value: item.value,
            sourceHash: item.sourceHash,
            status: item.status,
            updatedById: adminUser.id,
          },
        })
      : prisma.uiTranslation.deleteMany({
          where: {
            localeCode: locale,
            namespace: item.namespace,
            key: item.key,
          },
        })
  )))

  revalidateTag("i18n-translations", { expire: 0 })
  logRouteWriteSuccess({
    scope: "admin-translations",
    action: "save-ui-translations",
  }, {
    userId: adminUser.id,
    targetId: locale,
    extra: {
      savedCount: updates.filter((item) => item.value).length,
      deletedCount: updates.filter((item) => !item.value).length,
    },
  })

  return apiSuccess({ entries: await getTranslationWorklist(locale) }, "翻译已保存")
}, {
  permission: "admin.siteSettings.manage",
  unauthorizedMessage: "无权管理翻译",
  errorMessage: "保存翻译失败",
  logPrefix: "[api/admin/translations] unexpected error",
})
