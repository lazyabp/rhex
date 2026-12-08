import { apiError, apiSuccess, createAdminRouteHandler, readJsonBody, type JsonObject } from "@/lib/api-route"
import { deleteCollectorSource, findCollectorSource, updateCollectorSource } from "@/db/collector-queries"
import { normalizeTelegramUrl } from "@/lib/collector/telegram"

interface RouteContext {
  params: Promise<{ id: string }>
}

function readString(body: JsonObject, key: string) {
  return typeof body[key] === "string" ? (body[key] as string).trim() : ""
}

export const PATCH = createAdminRouteHandler(async ({ request, routeContext }) => {
  const { id } = await (routeContext as RouteContext | undefined)?.params ?? { id: "" }
  if (!id) apiError(400, "缺少采集来源 ID")

  const existing = await findCollectorSource(id)
  if (!existing) apiError(404, "采集来源不存在")

  const body = await readJsonBody(request)
  const patch: Record<string, unknown> = {}

  if (body.name !== undefined) patch.name = readString(body, "name")
  if (body.url !== undefined) {
    const url = existing.type === "TELEGRAM" ? normalizeTelegramUrl(readString(body, "url")) : readString(body, "url")
    if (!url || (existing.type === "WEBSITE" && !/^https?:\/\//i.test(url))) {
      apiError(400, "来源 URL 不合法")
    }
    patch.url = url
  }
  if (body.enabled !== undefined) patch.enabled = body.enabled === true
  if (body.intervalMinutes !== undefined) {
    const value = Number(body.intervalMinutes)
    if (!Number.isFinite(value) || value < 1) apiError(400, "执行间隔必须大于 0")
    patch.intervalMinutes = Math.trunc(value)
  }
  if (body.targetBoardId !== undefined) patch.targetBoardId = readString(body, "targetBoardId") || null
  if (body.publishMode !== undefined) {
    const value = readString(body, "publishMode").toUpperCase()
    if (value && value !== "PENDING" && value !== "PUBLISHED") apiError(400, "发布状态不合法")
    patch.publishMode = value || null
  }
  if (body.mustKeywords !== undefined) patch.mustKeywords = readString(body, "mustKeywords") || null
  if (body.excludeKeywords !== undefined) patch.excludeKeywords = readString(body, "excludeKeywords") || null
  if (body.removeFragments !== undefined) patch.removeFragments = typeof body.removeFragments === "string" ? body.removeFragments : null
  if (body.minContentLength !== undefined) patch.minContentLength = Math.max(1, Math.trunc(Number(body.minContentLength) || 20))
  if (body.maxItemsPerRun !== undefined) patch.maxItemsPerRun = Math.min(200, Math.max(1, Math.trunc(Number(body.maxItemsPerRun) || 30)))
  if (body.filterContactInfo !== undefined) patch.filterContactInfo = body.filterContactInfo === true
  if (body.filterEmojiOnly !== undefined) patch.filterEmojiOnly = body.filterEmojiOnly === true
  if (body.aiMarkdownEnabled !== undefined) patch.aiMarkdownEnabled = body.aiMarkdownEnabled === true

  const source = await updateCollectorSource(id, patch)
  return apiSuccess({ source }, "采集来源已更新")
}, {
  errorMessage: "更新采集来源失败",
  logPrefix: "[api/admin/collector/sources/[id]:PATCH] unexpected error",
  unauthorizedMessage: "无权操作采集中心",
  permission: "admin.operations.manage",
})

export const DELETE = createAdminRouteHandler(async ({ routeContext }) => {
  const { id } = await (routeContext as RouteContext | undefined)?.params ?? { id: "" }
  if (!id) apiError(400, "缺少采集来源 ID")

  await deleteCollectorSource(id)
  return apiSuccess({}, "采集来源已删除")
}, {
  errorMessage: "删除采集来源失败",
  logPrefix: "[api/admin/collector/sources/[id]:DELETE] unexpected error",
  unauthorizedMessage: "无权操作采集中心",
  permission: "admin.operations.manage",
})
