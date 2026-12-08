import { apiError, apiSuccess, createAdminRouteHandler, readJsonBody, type JsonObject } from "@/lib/api-route"
import { buildCollectorPreview } from "@/lib/collector/preview"

function readString(body: JsonObject, key: string) {
  return typeof body[key] === "string" ? (body[key] as string).trim() : ""
}

export const POST = createAdminRouteHandler(async ({ request }) => {
  const body = await readJsonBody(request)
  const type = readString(body, "type").toUpperCase()
  if (type !== "TELEGRAM" && type !== "WEBSITE") {
    apiError(400, "采集类型必须为 TELEGRAM 或 WEBSITE")
  }

  const parsedLimit = Number(body.limit ?? 5)
  const limit = Number.isFinite(parsedLimit) ? Math.max(1, Math.min(50, Math.trunc(parsedLimit))) : 5
  const preview = await buildCollectorPreview({ type, url: readString(body, "url"), limit })

  return apiSuccess({ preview }, "测试采集完成")
}, {
  errorMessage: "测试采集失败",
  logPrefix: "[api/admin/collector/sources/test:POST] unexpected error",
  unauthorizedMessage: "无权操作采集中心",
  permission: "admin.operations.manage",
})
