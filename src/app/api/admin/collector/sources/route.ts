import { apiError, apiSuccess, createAdminRouteHandler, readJsonBody, type JsonObject } from "@/lib/api-route"
import { createCollectorSource, listCollectorSources } from "@/db/collector-queries"
import { normalizeTelegramUrl } from "@/lib/collector/telegram"

function readString(body: JsonObject, key: string) {
  return typeof body[key] === "string" ? (body[key] as string).trim() : ""
}

function readNumber(body: JsonObject, key: string, fallback: number) {
  const parsed = Number(body[key] ?? fallback)
  return Number.isFinite(parsed) ? Math.max(1, Math.trunc(parsed)) : fallback
}

export const GET = createAdminRouteHandler(async () => {
  return apiSuccess({ sources: await listCollectorSources() })
}, {
  errorMessage: "读取采集来源失败",
  logPrefix: "[api/admin/collector/sources:GET] unexpected error",
  unauthorizedMessage: "无权访问采集中心",
  permission: "admin.operations.manage",
})

export const POST = createAdminRouteHandler(async ({ request }) => {
  const body = await readJsonBody(request)
  const type = readString(body, "type").toUpperCase()
  const name = readString(body, "name")
  const rawUrl = readString(body, "url")

  if (type !== "TELEGRAM" && type !== "WEBSITE") {
    apiError(400, "采集类型必须为 TELEGRAM 或 WEBSITE")
  }
  if (!name) {
    apiError(400, "请填写来源名称")
  }

  const url = type === "TELEGRAM" ? normalizeTelegramUrl(rawUrl) : rawUrl
  if (!url || (type === "WEBSITE" && !/^https?:\/\//i.test(url))) {
    apiError(400, "来源 URL 不合法")
  }

  const publishMode = readString(body, "publishMode").toUpperCase()
  if (publishMode && publishMode !== "PENDING" && publishMode !== "PUBLISHED") {
    apiError(400, "发布状态只能是 PENDING、PUBLISHED 或留空")
  }

  const source = await createCollectorSource({
    type,
    name,
    url,
    intervalMinutes: readNumber(body, "intervalMinutes", 60),
    targetBoardId: readString(body, "targetBoardId") || null,
    publishMode: publishMode || null,
    mustKeywords: readString(body, "mustKeywords") || null,
    excludeKeywords: readString(body, "excludeKeywords") || null,
    removeFragments: typeof body.removeFragments === "string" ? body.removeFragments : null,
    minContentLength: readNumber(body, "minContentLength", 20),
    maxItemsPerRun: Math.min(200, readNumber(body, "maxItemsPerRun", 30)),
    filterContactInfo: body.filterContactInfo !== false,
    filterEmojiOnly: body.filterEmojiOnly !== false,
    aiMarkdownEnabled: body.aiMarkdownEnabled !== false,
  })

  return apiSuccess({ source }, "采集来源已创建")
}, {
  errorMessage: "创建采集来源失败",
  logPrefix: "[api/admin/collector/sources:POST] unexpected error",
  unauthorizedMessage: "无权操作采集中心",
  permission: "admin.operations.manage",
})
